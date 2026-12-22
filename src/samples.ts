// "Samples": short clips of songs you do not have yet, one after another.
import type { Track } from "./store/player";
import { topArtists, type LibrarySource } from "./store/library";
import { isBlocked, artistKey, type BlockList } from "./store/blocking";
import { shuffled } from "./utils/list";

export const SAMPLE_SECONDS = 30;

/**
 * What to ask for: radio mixes of music like your artists, and a plain search
 * for one of them (deeper each time), since mixes alone soon repeat.
 */
export function sampleQueries(lib: LibrarySource, round: number, pick: <T>(list: T[]) => T[] = shuffled) {
  const artists = pick(topArtists(lib, 12)).slice(0, 3);
  const radio = artists.length ? artists.map((artist) => `songs like ${artist}`) : ["popular music mix", "new music this week"];
  const about = artists[0] ?? "popular songs";
  return { radio, search: `/api/search?q=${encodeURIComponent(about)}&limit=${Math.min(100, 20 * (round + 1))}` };
}

/** A song, not an hour-long compilation or a few seconds of something. */
const songLength = (track: Track) => !track.duration || (track.duration >= 60 && track.duration <= 720);

const sameSong = (track: Track) => `${artistKey(track.artist)}|${track.title.trim().toLowerCase()}`;

/** Only songs that are new to you, not blocked, and each of them once. */
export function newToYou(found: Track[], mine: Iterable<Track>, block: BlockList, shown: Track[] = []): Track[] {
  const have = new Set<string>();
  const remember = (track: Track) => have.add(track.id).add(sameSong(track));
  for (const track of mine) remember(track);
  for (const track of shown) remember(track);
  return found.filter((track) => {
    if (!songLength(track) || have.has(track.id) || have.has(sameSong(track)) || isBlocked(track, block)) return false;
    remember(track);
    return true;
  });
}
