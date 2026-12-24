import type { AudioEnvelope } from "./audioEnvelope";

type Listener = (value: AudioEnvelope) => void;

const listeners = new Set<Listener>();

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
  current = {
    level: clamp(level),
    bass: clamp(bass),
    onset: clamp(onset),
    spectrum: spectrum
      ? spectrum.map((v) => clamp(v))
      : current.spectrum,
  };
  listeners.forEach((fn) => fn(current));
};

export const getAudioLevel = () => current;

/** Is anything on screen drawing to the music? */
export const audioWanted = () => listeners.size > 0;

export const subscribeAudioLevel = (fn: Listener) => {
  listeners.add(fn);
  fn(current);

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
