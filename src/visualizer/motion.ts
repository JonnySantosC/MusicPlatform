// How the visualizer moves, kept apart from the drawing so it can be tested.
export interface Audio {
  level: number;
  bass: number;
  onset: number;
}

export interface Motion {
  time: number;
  flow: number;
  spin: number;
  level: number;
  bass: number;
  beat: number;
  full: number;
}

export const startMotion = (full: boolean): Motion => ({
  time: 0, flow: 0, spin: 0, level: 0, bass: 0, beat: 0, full: full ? 1 : 0,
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
  const strength = react && playing ? (0.45 + 0.55 * m.full) * chosen : 0;
  const clamp = (v: number) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0);
  const level = follow(m.level, clamp(audio.level) * strength, dt, 0.06, 0.4);
  const bass = follow(m.bass, clamp(audio.bass) * strength, dt, 0.04, 0.3);
  const beat = follow(m.beat, clamp(audio.onset) * strength, dt, 0.015, 0.25);
  // About a second to move between the two looks.
  const blended = m.full + ((full ? 1 : 0) - m.full) * (1 - Math.exp(-dt / 0.38));

  const pace = (calm ? 0.2 : 1) * (playing ? 1 : 0.45) * (0.65 + 0.55 * blended) * (0.55 + 0.45 * chosen);
  return {
    time: m.time + dt * pace * (0.8 + level * 0.9),
    flow: m.flow + dt * pace * (0.07 + level * 0.2 + bass * 0.12),
    spin: m.spin + dt * pace * (0.05 + level * 0.14 + beat * 0.25),
    level: calm ? level * 0.3 : level,
    bass: calm ? 0 : bass,
    beat: calm ? 0 : beat,
    full: Math.abs(blended - (full ? 1 : 0)) < 0.002 ? (full ? 1 : 0) : blended,
  };
}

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
