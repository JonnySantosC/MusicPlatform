// How the visualizer moves, kept apart from the drawing so it can be tested.
export interface Audio {
  level: number;
  bass: number;
  onset: number;
}

export interface Motion {
  time: number;
  /** Like time, but the music does not hurry it: for movement that must stay even. */
  clock: number;
  /** The loudness taken slowly, for changes that glide rather than flash. */
  mood: number;
  level: number;
  bass: number;
  beat: number;
  full: number;
}

export const startMotion = (full: boolean): Motion => ({
  time: 0, clock: 0, mood: 0, level: 0, bass: 0, beat: 0, full: full ? 1 : 0,
});

/** Rises quickly with the music and falls back gently. */
const follow = (value: number, target: number, dt: number, attack: number, release: number) =>
  value + (target - value) * (1 - Math.exp(-dt / (target > value ? attack : release)));

export function step(
  m: Motion,
  audio: Audio,
  { dt, full, playing, react, calm, strength: chosen = 1 }: { dt: number; full: boolean; playing: boolean; react: boolean; calm: boolean; strength?: number }
): Motion {
  // The quiet background reacts less than the full screen view.
  const strength = answering(m, playing, react, chosen);
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const level = follow(m.level, clamp(audio.level) * strength, dt, 0.06, 0.4);
  const bass = follow(m.bass, clamp(audio.bass) * strength, dt, 0.04, 0.3);
  const beat = follow(m.beat, clamp(audio.onset) * strength, dt, 0.015, 0.25);
  const mood = follow(m.mood, clamp(audio.level) * strength, dt, 0.45, 1.1);
  // About a second to move between the two looks.
  const blended = m.full + ((full ? 1 : 0) - m.full) * (1 - Math.exp(-dt / 0.38));

  const pace = (calm ? 0.2 : 1) * (playing ? 1 : 0.45) * (0.65 + 0.55 * blended) * (0.55 + 0.45 * chosen);
  return {
    time: m.time + dt * pace * (0.8 + level * 0.9),
    clock: m.clock + dt * pace,
    mood: calm ? mood * 0.3 : mood,
    level: calm ? level * 0.3 : level,
    bass: calm ? 0 : bass,
    beat: calm ? 0 : beat,
    full: Math.abs(blended - (full ? 1 : 0)) < 0.002 ? (full ? 1 : 0) : blended,
  };
}

/**
 * The sixteen slices of the sound, smoothed in place. Some phones give only the
 * overall loudness; the slices are then made from it, so the scenes still dance.
 */
export function followBands(
  bands: Float32Array,
  spectrum: readonly number[],
  motion: Pick<Motion, "time" | "level" | "bass" | "beat">,
  { dt, strength }: { dt: number; strength: number }
): void {
  const heard = spectrum.some((v) => v > 0.001);
  for (let i = 0; i < bands.length; i++) {
    let target = heard ? (spectrum[i] ?? 0) * strength : 0;
    if (!heard) {
      const sway = 0.6 + 0.4 * Math.sin(motion.time * (2.1 + (i % 5) * 0.63) + i * 1.9);
      // The levels given here are already scaled by how strongly to react.
      target = (motion.level * 0.8 + (i < 5 ? motion.bass * 0.4 : motion.beat * 0.3)) * sway;
    }
    bands[i] = follow(bands[i], Math.max(0, Math.min(1, target)), dt, 0.04, 0.22);
  }
}

/** How strongly the picture answers the music: none when paused or switched off. */
export const answering = (motion: Pick<Motion, "full">, playing: boolean, react: boolean, chosen: number) =>
  react && playing ? (0.45 + 0.55 * motion.full) * chosen : 0;

/** Watches how fast frames arrive on this device. */
export interface Pace {
  quality: number;
  waited: number;
  total: number;
  frames: number;
}

export const startPace = (): Pace => ({ quality: 1, waited: 0, total: 0, frames: 0 });

const LOWEST = 0.4;

/**
 * Judged every two seconds. A device that cannot keep up draws fewer pixels;
 * one that still crawls should use the classic background instead. The limits
 * leave room for battery savers that halve the frame rate.
 */
export function judge(pace: Pace, gap: number, interval: number): { pace: Pace; giveUp: boolean } {
  // Starting up is always uneven.
  if (pace.waited < 2000) return { pace: { ...pace, waited: pace.waited + gap }, giveUp: false };
  const total = pace.total + Math.min(gap, 500);
  const frames = pace.frames + 1;
  if (total < 2000) return { pace: { ...pace, total, frames }, giveUp: false };
  const average = total / frames;
  const next = { ...pace, total: 0, frames: 0 };
  if (average > 250 || (pace.quality <= LOWEST && average > 80)) return { pace: next, giveUp: true };
  if (average > Math.max(interval * 1.7, 45)) next.quality = Math.max(LOWEST, pace.quality * 0.7);
  return { pace: next, giveUp: false };
}
