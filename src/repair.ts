// A song that would not play: did the download merely take too long, or has
// YouTube withdrawn that upload? If so, find the same song uploaded elsewhere.
import { songAddress, type Track } from "./store/player";
import { anotherCopy, songName } from "./picking";
import { fetchWithin } from "./utils/apiFetch";

export type Outcome = { kind: "works" } | { kind: "replaced"; track: Track } | { kind: "failed" };

export async function repairSong(track: Track): Promise<Outcome> {
  try {
    // Waits for the download to finish, if one is still going.
    const probe = await fetchWithin(75_000, songAddress(track.audioUrl), { headers: { Range: "bytes=0-1" } });
    if (probe.ok) return { kind: "works" };
    if (probe.status !== 410) return { kind: "failed" };
    const { artist, title } = songName(track);
    const res = await fetchWithin(45_000, `/api/search?q=${encodeURIComponent(`${artist} ${title}`)}`);
    const data = await res.json();
    const found = res.ok && Array.isArray(data?.results) ? anotherCopy(data.results, track) : null;
    return found ? { kind: "replaced", track: found } : { kind: "failed" };
  } catch {
    return { kind: "failed" };
  }
}
