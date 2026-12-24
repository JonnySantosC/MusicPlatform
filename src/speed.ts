// Speed. Music has one; each podcast and audiobook remembers its own, so
// hurrying through a show never hurries the next song.
import type { Track } from "./store/player";

/** What a speed is remembered under, or null for music. */
export const speedKey = (track: Pick<Track, "source" | "artist"> | undefined): string | null =>
  track?.source === "podcast" ? track.artist.slice(0, 200) : null;

/** The speed for what is current now. */
export function rateOf(state: {
  tracks: Track[];
  currentIndex: number;
  playbackRate: number;
  showSpeeds: Record<string, number>;
}): number {
  const key = speedKey(state.tracks[state.currentIndex]);
  return key === null ? state.playbackRate : (state.showSpeeds[key] ?? 1);
}

/** Whether the pitch is to be kept at this speed: not for "slowed" or "sped up" music. */
export function keepsPitch(state: { tracks: Track[]; currentIndex: number; pitchFollows: boolean }): boolean {
  return !state.pitchFollows || speedKey(state.tracks[state.currentIndex]) !== null;
}
