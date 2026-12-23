// The latest episodes of the podcasts you follow, newest first.
import { episodeTrack, type Episode, type Show } from "./discover";
import type { Track } from "./store/player";

export interface NewEpisode {
  track: Track;
  date: string;
  /** Seconds heard so far, 0 for untouched. */
  at: number;
}

const DAYS = 30;
/** So one daily show does not fill the list. */
const PER_SHOW = 3;
const MOST = 12;
/** How many followed shows are asked: the ones followed last. */
export const SHOWS_ASKED = 15;

export function newest(
  feeds: { show: Show; episodes: Episode[] }[],
  progress: Record<string, number>,
  now: number
): NewEpisode[] {
  const since = now - DAYS * 86_400_000;
  return feeds
    .flatMap(({ show, episodes }) =>
      episodes
        .filter((e) => e.date && Date.parse(e.date) >= since)
        .map((e) => ({ track: episodeTrack(show, e), date: e.date!, at: 0 }))
        .map((e) => ({ ...e, at: progress[e.track.id] ?? 0 }))
        // Finished ones are not news.
        .filter((e) => e.at >= 0)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, PER_SHOW)
    )
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, MOST);
}
