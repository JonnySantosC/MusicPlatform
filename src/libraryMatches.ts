// Finding your own songs, artists and playlists from a few letters.
import type { Playlist, Track } from "./store/player";
import { artistKey, artistName } from "./store/blocking";

/** Without accents or capitals, so "beyonce" finds "Beyoncé". */
const loose = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

export function libraryMatches(known: Track[], playlists: Playlist[], query: string) {
  const q = loose(query.trim());
  if (q.length < 2) return null;
  const has = (text: string) => loose(text).includes(q);
  const songs = known
    .filter((t) => t.source !== "radio" && has(`${t.title} ${t.artist}`))
    // Names that start with what was typed come first.
    .sort((a, b) => Number(loose(b.title).startsWith(q)) - Number(loose(a.title).startsWith(q)))
    .slice(0, 4);
  const artists = new Map<string, string>();
  for (const t of known) {
    if (t.source !== "radio" && t.source !== "podcast" && has(artistName(t.artist))) artists.set(artistKey(t.artist), artistName(t.artist));
  }
  const lists = playlists.filter((p) => has(p.name)).slice(0, 3);
  const names = [...artists.values()].slice(0, 3);
  return songs.length || names.length || lists.length ? { songs, artists: names, playlists: lists } : null;
}
