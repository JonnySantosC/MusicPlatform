// Adding up what is queued.
import type { Track } from "./store/player";

/** Seconds of music in a list, less what was already played of its first song. */
export function queueLength(tracks: Pick<Track, "duration">[], played = 0) {
  let seconds = 0;
  let unknown = 0;
  tracks.forEach((track, i) => {
    const long = track.duration ?? 0;
    if (long > 0) seconds += i === 0 ? Math.max(0, long - played) : long;
    else unknown++;
  });
  return { seconds, unknown };
}

/** "48 min" or "2 h 5 min". */
export function spanText(seconds: number) {
  const minutes = Math.max(1, Math.round(seconds / 60));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}
