// "Samples": short clips of songs you do not have yet, one after another.
import type { Track } from "./store/player";
import { topArtists, type LibrarySource } from "./store/library";
import { isBlocked, artistKey, type BlockList } from "./store/blocking";
import { shuffled } from "./utils/list";

export const SAMPLE_SECONDS = 30;

/** What to ask the radio for: music like your artists, a few at a time. */
export function sampleSeeds(lib: LibrarySource, pick: <T>(list: T[]) => T[] = shuffled): string[] {
  const artists = pick(topArtists(lib, 12)).slice(0, 3);
  return artists.length ? artists.map((artist) => `songs like ${artist}`) : ["popular music mix", "new music this week"];
}

const sameSong = (track: Track) => `${artistKey(track.artist)}|${track.title.trim().toLowerCase()}`;

/** Only songs that are new to you, not blocked, and each of them once. */
export function newToYou(found: Track[], mine: Iterable<Track>, block: BlockList, shown: Track[] = []): Track[] {
  const have = new Set<string>();
  const remember = (track: Track) => have.add(track.id).add(sameSong(track));
  for (const track of mine) remember(track);
  for (const track of shown) remember(track);
  return found.filter((track) => {
    if (have.has(track.id) || have.has(sameSong(track)) || isBlocked(track, block)) return false;
    remember(track);
    return true;
  });
}
