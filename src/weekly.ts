// "Discover Weekly": thirty songs you have not heard, from artists close to
// the ones you play. Rebuilt every Monday and kept until then.
import { usePlayerStore, type Track } from "./store/player";
import { knownTracks, topArtists } from "./store/library";
import { isBlocked } from "./store/blocking";
import { freshPicks, weekOf } from "./picking";
import { shuffled } from "./utils/list";
import { fetchRadio } from "./radio";
import { scoped } from "./profiles";

const KEY = scoped("monkey-discover-weekly");

export function savedWeekly(now = Date.now()): Track[] | null {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return saved?.week === weekOf(now) && Array.isArray(saved.tracks) ? saved.tracks : null;
  } catch {
    return null;
  }
}

export async function buildWeekly(now = Date.now()): Promise<Track[]> {
  const saved = savedWeekly(now);
  if (saved) return saved;
  const state = usePlayerStore.getState();
  const artists = shuffled(topArtists(state, 8)).slice(0, 5);
  if (!artists.length) return [];
  const results = await Promise.allSettled(artists.map((a) => fetchRadio(`songs like ${a}`)));
  const lists = results.map((r) => (r.status === "fulfilled" ? r.value.filter((t) => !isBlocked(t, state)) : []));
  const heard = new Set<string>();
  for (const t of knownTracks(state).values()) {
    heard.add(t.id);
    heard.add(`${t.title}|${t.artist}`.toLowerCase());
  }
  const tracks = freshPicks(lists, heard);
  // A short list usually means the connection failed: try again next time.
  if (tracks.length >= 5) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ week: weekOf(now), tracks }));
    } catch {
      // Storage is full: the mix still plays, it is just made again next time.
    }
  }
  return tracks;
}
