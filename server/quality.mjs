// Describes how good a file sounds, and picks the best one on offer.

const AUDIO = /\.(mp3|ogg|flac|m4a|opus|wav|aac)$/i;

/**
 * The file to play from an Internet Archive item. With lossless, only FLAC
 * counts, and 24-bit is preferred. Returns null when there is nothing suitable.
 */
export function pickArchiveFile(files, lossless) {
  const audio = files.filter((f) => AUDIO.test(String(f?.name || "")));
  if (!lossless) return audio[0] ?? null;
  const flac = audio.filter((f) => /\.flac$/i.test(f.name));
  return flac.find((f) => /24.?bit/i.test(f.format || "")) ?? flac[0] ?? null;
}

export function archiveQuality(file) {
  if (!/\.flac$/i.test(file.name)) return undefined;
  return /24.?bit/i.test(file.format || "") ? "FLAC 24-bit" : "FLAC";
}

/** A label such as "FLAC 24/96" for lossless files, from music-metadata. */
export function localQuality(format) {
  if (!format?.lossless) return undefined;
  const name = String(format.codec || format.container || "Lossless")
    .split("/")[0]
    .replace(/^PCM.*/i, "WAV")
    .toUpperCase();
  const bits = format.bitsPerSample;
  const khz = format.sampleRate ? Math.round(format.sampleRate / 100) / 10 : null;
  if (bits && khz) return `${name} ${bits}/${khz}`;
  return name;
}
