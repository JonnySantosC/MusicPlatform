// Finding your own songs, artists and playlists from a few letters.
import type { Playlist, Track } from "./store/player";
import { artistKey, artistName } from "./store/blocking";

/** Without accents or capitals, so "beyonce" finds "Beyoncé". */
export const loose = (text: string) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** Each song's text is made ready once, not again for every letter typed. */
const ready = new WeakMap<Track, { all: string; title: string; artist: string }>();
function readyFor(t: Track) {
  let text = ready.get(t);
  if (!text) ready.set(t, (text = { all: loose(`${t.title} ${t.artist}`), title: loose(t.title), artist: loose(artistName(t.artist)) }));
  return text;
}

export function libraryMatches(known: Track[], playlists: Playlist[], query: string) {
  const q = loose(query.trim());
  if (q.length < 2) return null;
  const has = (text: string) => loose(text).includes(q);
  const songs = known
    .filter((t) => t.source !== "radio" && readyFor(t).all.includes(q))
    // Names that start with what was typed come first.
    .sort((a, b) => Number(readyFor(b).title.startsWith(q)) - Number(readyFor(a).title.startsWith(q)))
    .slice(0, 4);
  const artists = new Map<string, string>();
  for (const t of known) {
    if (t.source !== "radio" && t.source !== "podcast" && readyFor(t).artist.includes(q)) artists.set(artistKey(t.artist), artistName(t.artist));
  }
  const lists = playlists.filter((p) => has(p.name)).slice(0, 3);
  const names = [...artists.values()].slice(0, 3);
  return songs.length || names.length || lists.length ? { songs, artists: names, playlists: lists } : null;
}
