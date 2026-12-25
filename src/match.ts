// Turns a song known only by name (from a chart, an album or an imported
// list) into one Monkey Music can play, using a YouTube search.
import { usePlayerStore, type Track } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { bestMatch, type SongName } from "./picking";

export type { SongName };
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";
import { fetchWithin } from "./utils/apiFetch";
import { stillWanted } from "./stillWanted";

export async function matchSong(song: SongName): Promise<Track | null> {
  // A search that never answers must not stop the rest of the list.
  const res = await fetchWithin(60_000, `/api/search?q=${encodeURIComponent(`${song.artist} ${song.title}`)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error || tr("Search failed."));
  const found = bestMatch(data.results ?? [], song);
  if (!found) return null;
  return {
    ...found,
    title: song.title,
    artist: song.artist,
    duration: found.duration || song.duration,
    coverUrl: song.artwork || found.coverUrl,
  };
}

/** Matches a list a few at a time, keeping its order. */
export async function matchSongs(songs: SongName[], onProgress?: (done: number) => void): Promise<Track[]> {
  const out: (Track | null)[] = new Array(songs.length).fill(null);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < songs.length) {
      const i = next++;
      out[i] = await matchSong(songs[i]).catch(() => null);
      onProgress?.(++done);
    }
  };
  await Promise.all([worker(), worker()]);
  return out.filter((t): t is Track => t !== null);
}

let playing = 0;

/**
 * Plays a list from `start`: the first song as soon as it is found, the rest
 * join the queue as they turn up.
 */
export async function playSongs(songs: SongName[], start = 0) {
  void audioEngine.unlock();
  const job = ++playing;
  const wanted = stillWanted();
  const order = [...songs.slice(start), ...songs.slice(0, start)];
  let first: Track | null = null;
  let at = 0;
  try {
    while (!first && at < Math.min(order.length, 5)) first = await matchSong(order[at++]);
  } catch (err) {
    pushToast(err instanceof Error ? err.message : tr("Search failed."), "warn");
    return;
  }
  if (job !== playing || !wanted()) return;
  if (!first) {
    pushToast(tr("Could not find that song."), "warn");
    return;
  }
  usePlayerStore.getState().replaceQueueAndPlay([first], 0);
  for (let i = at; i < order.length; i += 2) {
    const found = await matchSongs(order.slice(i, i + 2));
    const store = usePlayerStore.getState();
    // Stop if something else was started meanwhile.
    if (job !== playing || !store.tracks.some((t) => t.id === first!.id)) return;
    found.forEach((t) => store.addToQueue(t));
  }
}
