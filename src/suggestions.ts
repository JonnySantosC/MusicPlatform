// Songs that would fit a playlist, and artists like one you are looking at.
import type { Track } from "./store/player";
import { artistKey, artistName, isBlocked, type BlockList } from "./store/blocking";

/** Songs shown at a time under a playlist. */
export const SHOWN = 6;

/**
 * Whose music to ask for: the artists a playlist has most of, two at a time,
 * moving on to the next two each round.
 */
export function seedArtists(tracks: Track[], round: number): string[] {
  const count = new Map<string, { name: string; songs: number }>();
  for (const track of tracks) {
    // Stations and episodes are not music to find more of.
    if (track.source === "radio" || track.source === "podcast") continue;
    const key = artistKey(track.artist);
    if (!key || key === "unknown artist") continue;
    const entry = count.get(key) ?? { name: artistName(track.artist), songs: 0 };
    entry.songs += 1;
    count.set(key, entry);
  }
  const names = [...count.values()].sort((a, b) => b.songs - a.songs).map((a) => a.name);
  if (names.length <= 2) return names;
  return [names[(round * 2) % names.length], names[(round * 2 + 1) % names.length]];
}

/** Other artists among the songs found, each once, with a picture. */
export function similarArtists(found: Track[], artist: string, block: BlockList, limit = 8) {
  const own = artistKey(artist);
  const seen = new Map<string, { name: string; cover: string }>();
  for (const track of found) {
    const key = artistKey(track.artist);
    // "Them, Someone Else" is still them.
    if (!key || key === "unknown artist" || key.includes(own) || seen.has(key)) continue;
    if (isBlocked(track, block)) continue;
    seen.set(key, { name: artistName(track.artist), cover: track.coverUrl });
    if (seen.size === limit) break;
  }
  return [...seen.values()];
}
