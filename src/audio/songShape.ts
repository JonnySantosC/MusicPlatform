// On iPhone and iPad a song plays straight from the player, so that it goes on
// with the screen locked, and nothing can listen to it there. A copy is read
// and measured instead, and the background follows that along with the song.
import { shapeGently, type Shape } from "./pulse";

/** Longer files (long mixes, podcasts) would take too much memory to read. */
export const LONGEST_SECONDS = 15 * 60;
const MOST_BYTES = 25 * 1024 * 1024;

type Offline = typeof OfflineAudioContext;

async function decode(bytes: ArrayBuffer): Promise<AudioBuffer> {
  const Context: Offline =
    window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: Offline }).webkitOfflineAudioContext;
  // A low rate is plenty for loudness and bass, and takes half the memory.
  const context = new Context(1, 1, 22050);
  return context.decodeAudioData(bytes);
}

async function read(url: string, signal: AbortSignal): Promise<Shape | null> {
  const res = await fetch(url, { signal });
  if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MOST_BYTES) {
    await res.body?.cancel().catch(() => {});
    return null;
  }
  const bytes = await res.arrayBuffer();
  if (bytes.byteLength > MOST_BYTES) return null;
  const audio = await decode(bytes);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i));
  return shapeGently(channels, audio.sampleRate, signal);
}

/** Null when the song cannot be read; the player is left alone either way. */
export async function readShape(url: string, signal: AbortSignal): Promise<Shape | null> {
  try {
    return await read(url, signal);
  } catch {
    return null;
  }
}
