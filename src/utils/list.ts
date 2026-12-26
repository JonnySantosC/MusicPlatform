import { tr } from "../i18n";
export function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** "1 hr 12 min", or "" when no lengths are known. */
export function totalTime(tracks: { duration?: number }[]) {
  const minutes = Math.round(tracks.reduce((sum, t) => sum + (t.duration ?? 0), 0) / 60);
  if (!minutes) return "";
  return minutes < 60 ? tr("{n} min", { n: minutes }) : tr("{h} hr {m} min", { h: Math.floor(minutes / 60), m: minutes % 60 });
}

export type SongSort = "custom" | "title" | "artist" | "duration" | "plays" | "recent";

/** What "Most played" and "Recently played" go by: a number for each song. */
export function songScores(
  sort: SongSort,
  playCounts: Record<string, { count: number }>,
  history: { id: string; at: number }[]
): Map<string, number> {
  const scores = new Map<string, number>();
  if (sort === "plays") for (const [id, p] of Object.entries(playCounts)) scores.set(id, p.count);
  if (sort === "recent") for (const { id, at } of history) scores.set(id, Math.max(at, scores.get(id) ?? 0));
  return scores;
}

// Letters as a person files them: "é" beside "e", and "Track 2" before "Track 10".
const alphabet = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Names in alphabetical order. */
export const byName = (a: string, b: string) => alphabet.compare(a, b);

/** The list turned round when asked. The one given is left as it was. */
export const turned = <T>(list: T[], reverse: boolean) => (reverse ? [...list].reverse() : list);

/** The songs matching what was typed, in the chosen order. */
export function arrange<T extends { id?: string; title: string; artist: string; duration?: number }>(
  songs: T[],
  query: string,
  sort: SongSort,
  scores?: ReadonlyMap<string, number>
) {
  const q = query.trim().toLowerCase();
  const found = q ? songs.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q)) : songs;
  if (sort === "custom") return found;
  const score = (t: T) => scores?.get(t.id ?? "") ?? 0;
  // Highest first; songs with the same number keep their own order.
  if (sort === "plays" || sort === "recent") return [...found].sort((a, b) => score(b) - score(a));
  return [...found].sort((a, b) =>
    sort === "duration" ? (a.duration ?? 0) - (b.duration ?? 0) : a[sort].localeCompare(b[sort])
  );
}

/** Folders in name order, then the playlists in no folder, each list as it was. */
export function groupByFolder<T extends { folder?: string }>(playlists: T[]): { folder: string | null; lists: T[] }[] {
  const folders = new Map<string, T[]>();
  const loose: T[] = [];
  for (const playlist of playlists) {
    if (!playlist.folder) loose.push(playlist);
    else folders.set(playlist.folder, [...(folders.get(playlist.folder) ?? []), playlist]);
  }
  const grouped = [...folders].sort(([a], [b]) => a.localeCompare(b)).map(([folder, lists]) => ({ folder: folder as string | null, lists }));
  return loose.length ? [...grouped, { folder: null, lists: loose }] : grouped;
}

/** Returns removed entries to their old places, keeping everything there now. */
export function putBack<T extends { id: string }>(now: T[], before: T[]): T[] {
  const have = new Set(now.map((item) => item.id));
  const out = [...now];
  before.forEach((item, index) => {
    if (!have.has(item.id)) out.splice(Math.min(index, out.length), 0, item);
  });
  return out;
}

/** The old order again; whatever has been added since stays, at the end. */
export function inOrderOf<T extends { id: string }>(now: T[], before: T[]): T[] {
  const place = new Map(before.map((item, index) => [item.id, index]));
  const known = now.filter((item) => place.has(item.id)).sort((a, b) => place.get(a.id)! - place.get(b.id)!);
  return [...known, ...now.filter((item) => !place.has(item.id))];
}

// Words in brackets that describe the upload, not the recording...
const UPLOAD_NOTE = /\b(official|lyrics?|audio|video|visuali[sz]er|hd|hq|4k|remaster(ed)?)\b/i;
// ...unless they also say it is another take on the song.
const OTHER_CUT = /\b(live|remix|acoustic|instrumental|karaoke|cover|version|edit|mix|unplugged|demo)\b/i;
const bare = (text: string) => text.replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

function songKey({ title, artist }: { title: string; artist: string }) {
  const who = artist.toLowerCase().replace(/\s*-\s*topic$|vevo$/g, "").trim();
  let what = title.toLowerCase().replace(/[([{][^)\]}]*[)\]}]/g, (note) =>
    UPLOAD_NOTE.test(note) && !OTHER_CUT.test(note) ? " " : note
  );
  if (who && what.startsWith(`${who} - `)) what = what.slice(who.length + 3);
  return bare(what) ? `${bare(who)}|${bare(what)}` : "";
}

/**
 * The later copies of songs already in the list: the same name and artist and,
 * where both are known, within a few seconds of the same length.
 */
export function extraCopies<T extends { title: string; artist: string; duration?: number }>(songs: T[]): T[] {
  const kept = new Map<string, number[]>();
  return songs.filter((song) => {
    const key = songKey(song);
    if (!key) return false;
    const length = song.duration ?? 0;
    const lengths = kept.get(key);
    if (lengths?.some((other) => !other || !length || Math.abs(other - length) <= 10)) return true;
    kept.set(key, [...(lengths ?? []), length]);
    return false;
  });
}

/** How many rows of a long list are drawn at first, and added each time after. */
export const ROWS = 100;
