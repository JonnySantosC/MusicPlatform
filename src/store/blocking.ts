// Songs and artists the listener does not want to hear.
import type { Track } from "./player";

export interface BlockedSong {
  title: string;
  artist: string;
  /** Time the song comes back (a snooze), or null to keep it away. */
  until: number | null;
}

export interface BlockList {
  blockedSongs?: Record<string, BlockedSong>;
  blockedArtists?: string[];
}

/** YouTube names auto-made artist channels "Somebody - Topic". */
export const artistName = (raw: string) => raw.replace(/\s*-\s*topic$/i, "").trim();
export const artistKey = (raw: string) => artistName(raw).toLowerCase();

// A block list is replaced, never changed, so its names are worked out once.
const namesOf = new WeakMap<string[], Set<string>>();

function blockedKeys(artists: string[]): Set<string> {
  let keys = namesOf.get(artists);
  if (!keys) namesOf.set(artists, (keys = new Set(artists.map(artistKey))));
  return keys;
}

export function isBlocked(
  track: Pick<Track, "id" | "artist">,
  list: BlockList,
  now = Date.now()
) {
  const song = list.blockedSongs?.[track.id];
  if (song && (song.until === null || song.until > now)) return true;
  if (!list.blockedArtists?.length) return false;
  return blockedKeys(list.blockedArtists).has(artistKey(track.artist));
}
