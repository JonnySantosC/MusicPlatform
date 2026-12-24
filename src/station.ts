// Asks for songs to make a mix of. Apart from radio.ts so the audio engine can
// carry on a queue without the two needing each other.
import { fetchWithin } from "./utils/apiFetch";
import type { Track } from "./store/player";
import { artistName } from "./store/blocking";
import { forMix, takingTurns, uniqueSongs } from "./sameSong";
import { tr } from "./i18n";

async function station(seed: string): Promise<Track[]> {
  const res = await fetchWithin(45_000, `/api/radio?seed=${encodeURIComponent(seed)}`);
  const data = await res.json().catch(() => null);
  if (!res.ok || !Array.isArray(data?.results)) throw new Error(data?.error || tr("radio failed"));
  return data.results;
}

/** Songs for a mix, each of them once however many uploads of it were found. */
export async function fetchRadio(seed: string): Promise<Track[]> {
  return forMix(await station(seed));
}

/**
 * A station to carry on from one song. Searching its name alone mostly finds
 * that song again, so songs like its singer's take turns with what turns up.
 */
export async function fetchSongRadio(song: Pick<Track, "title" | "artist">, queued: Track[] = []): Promise<Track[]> {
  const artist = artistName(song.artist);
  const answers = await Promise.allSettled([station(`${song.title} ${song.artist}`), station(`songs like ${artist || song.title}`)]);
  const lists = answers.flatMap((a) => (a.status === "fulfilled" ? [a.value] : []));
  if (!lists.length) throw new Error(tr("radio failed"));
  return uniqueSongs(forMix(takingTurns(lists)), queued);
}
