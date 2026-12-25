// "Daily Drive": the latest episodes of the shows you follow, with your songs
// in between.
import { loadProgress, type Episode, type Show } from "./discover";
import { newest, SHOWS_ASKED } from "./newEpisodes";
import { usePlayerStore, type Track } from "./store/player";
import { knownTracks, tasteLibrary } from "./store/library";
import { isBlocked } from "./store/blocking";
import { isChapter } from "./offline";
import { shuffled } from "./utils/list";
import { fetchWithin } from "./utils/apiFetch";

const MOST_NEWS = 3;
const SONGS_BETWEEN = 3;

export interface Feed {
  show: Show;
  episodes: Episode[];
}

/** The followed shows with their episodes; one that cannot be reached is left out. */
export async function fetchFeeds(ids: string[], signal?: AbortSignal): Promise<Feed[]> {
  const all = await Promise.all(
    ids.map(async (id) => {
      try {
        const res = await fetchWithin(30_000, `/api/discover/podcast?id=${encodeURIComponent(id)}`, { signal });
        const data: (Show & { episodes: Episode[] }) | null = res.ok ? await res.json() : null;
        // An answer with no list of episodes is not a show.
        if (!data || !Array.isArray(data.episodes)) return null;
        const { id: show, title, author, artwork } = data;
        return { show: { id: show, title, author, artwork }, episodes: data.episodes };
      } catch {
        return null;
      }
    })
  );
  return all.filter((f): f is Feed => f !== null);
}

/** An episode, a few songs, the next episode, and so on. */
export function weave(news: Track[], songs: Track[]): Track[] {
  const out: Track[] = [];
  let at = 0;
  for (const episode of news.slice(0, MOST_NEWS)) {
    out.push(episode, ...songs.slice(at, at + SONGS_BETWEEN));
    at += SONGS_BETWEEN;
  }
  return out;
}

/** Songs you like and play most, for the gaps. */
export function driveSongs(state: ReturnType<typeof usePlayerStore.getState>): Track[] {
  const taste = tasteLibrary(state);
  const known = knownTracks(taste);
  const often = Object.entries(taste.playCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 40)
    .map(([id]) => id);
  return shuffled([...new Set([...taste.favorites, ...often])])
    .flatMap((id) => known.get(id) ?? [])
    .filter((t) => (!t.source || t.source === "youtube" || t.source === "local") && !isChapter(t) && !isBlocked(t, state));
}

/** Builds it and starts playing. False when no show has anything new. */
export async function buildDrive(now = Date.now()): Promise<Track[] | null> {
  const state = usePlayerStore.getState();
  const feeds = await fetchFeeds(state.followedShows.slice(-SHOWS_ASKED).map((s) => s.id));
  const seen = new Set<string>();
  // One episode a show, newest first.
  const news = newest(feeds, loadProgress(), now)
    .map((e) => e.track)
    .filter((t) => !seen.has(t.artist) && seen.add(t.artist));
  return news.length ? weave(news, driveSongs(state)) : null;
}
