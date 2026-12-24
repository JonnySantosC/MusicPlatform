import type { AudioEnvelope } from "./audioEnvelope";

type Listener = (value: AudioEnvelope) => void;

const listeners = new Set<Listener>();
const wakers = new Set<() => void>();

let current: AudioEnvelope & { spectrum: number[] } = {
  level: 0,
  bass: 0,
  onset: 0,
  spectrum: new Array(16).fill(0),
};

const clamp = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

export const publishAudioLevel = (
  level: number,
  bass = 0,
  onset = 0,
  spectrum?: number[]
) => {
  // Filled in place: this runs every frame.
  current.level = clamp(level);
  current.bass = clamp(bass);
  current.onset = clamp(onset);
  if (spectrum) for (let i = 0; i < spectrum.length; i++) current.spectrum[i] = clamp(spectrum[i]);
  listeners.forEach((fn) => fn(current));
};

export const getAudioLevel = () => current;

/** Is anything on screen drawing to the music? */
export const audioWanted = () => listeners.size > 0;

/** Told when something starts drawing to the music after nothing was. */
export const onAudioWanted = (fn: () => void) => {
  wakers.add(fn);
  return () => void wakers.delete(fn);
};

export const subscribeAudioLevel = (fn: Listener) => {
  const first = listeners.size === 0;
  listeners.add(fn);
  fn(current);
  if (first) wakers.forEach((wake) => wake());

  return () => {
    if (!listeners.delete(fn) || listeners.size) return;
    current = {
      level: 0,
      bass: 0,
      onset: 0,
      spectrum: new Array(16).fill(0),
    };
  };
};
