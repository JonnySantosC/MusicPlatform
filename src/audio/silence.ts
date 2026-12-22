// Many songs from YouTube end in a stretch of nothing. This spots it so the
// next one can start.

/** Loudness below which there is nothing to hear (about -50 dB). */
export const QUIET = 0.003;
/** Silent seconds before moving on. */
const PATIENCE = 1.5;
/** Only the last part of a song is checked, so quiet passages are left alone. */
const TAIL = 20;

export interface Ending {
  /** Where in the song the silence began. */
  since: number | null;
  skip: boolean;
}

export function watchEnding(since: number | null, rms: number, position: number, duration: number): Ending {
  const left = duration - position;
  // Short clips and the very last moment are not worth cutting.
  if (!(duration > 45) || left > TAIL || left < 2 || !(rms < QUIET)) return { since: null, skip: false };
  const start = since === null || position < since ? position : since;
  return { since: start, skip: position - start >= PATIENCE };
}

export function loudness(samples: Float32Array) {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += samples[i] * samples[i];
  return Math.sqrt(sum / Math.max(1, samples.length));
}
