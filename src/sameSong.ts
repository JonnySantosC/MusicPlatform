// Tells a song's many uploads from different songs: "Not You Too", "Not You Too
// (Audio)", "[CLEAN] Drake - Not You Too" and "Not You Too 8D Audio - Drake" are
// one song, and a mix should hold it once.
import type { Track } from "./store/player";
import { artistName } from "./store/blocking";

type Song = Pick<Track, "title" | "artist">;

const plain = (text: string) =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Words uploaders tack on after a song's name. */
const TAIL =
  /[\s,.·~-]*\b(official|music video|video|audio|lyrics?|visuali[sz]er|remaster(ed)?( \d{4})?|hd|hq|4k|8d|clean|explicit|slowed|reverb(ed)?|sped ?up|nightcore|bass ?boost(ed)?|version|\d{3} ?hz|with lyrics)\s*$/i;

function withoutTail(segment: string) {
  let text = segment.trim();
  for (let next = text.replace(TAIL, "").trim(); next && next !== text; next = text.replace(TAIL, "").trim()) text = next;
  return text;
}

interface Print {
  /** The parts of the title, such as "drake" and "not you too". */
  parts: string[];
  /** Who it is filed under. */
  artists: string[];
  /** Everything the title says, brackets included. */
  whole: string;
}

export function print(song: Song): Print {
  const bare = song.title.replace(/\([^)]*\)|\[[^\]]*\]|\{[^}]*\}/g, " ").trim() || song.title;
  const parts = bare
    .replace(/\b(ft|feat|featuring)\b\.?[^-–—|]*/gi, " ")
    .split(/\s+[-–—:]\s+|\s*\|\s*/)
    .map((segment) => plain(withoutTail(segment)))
    .filter(Boolean);
  const artists = artistName(song.artist)
    .split(/,|&| x | feat\.? | ft\.? /i)
    .map(plain)
    .filter((name) => name && name !== "unknown artist");
  return { parts: parts.length ? parts : [plain(song.title)], artists, whole: ` ${plain(song.title)} ` };
}

export function samePrint(a: Print, b: Print): boolean {
  // A part that is only a singer's name is not the song.
  const names = new Set([...a.artists, ...b.artists]);
  const title = (p: Print) => {
    const left = p.parts.filter((part) => !names.has(part));
    return left.length ? left : p.parts;
  };
  const [one, two] = [title(a), title(b)];
  const [short, long] = one.length <= two.length ? [one, two] : [two, one];
  if (!short.every((part) => long.includes(part))) return false;
  // The same name by different people is a different song.
  const mentions = (p: Print, other: Print) => other.artists.some((name) => p.whole.includes(` ${name} `));
  return (
    !a.artists.length ||
    !b.artists.length ||
    a.artists.some((name) => b.artists.includes(name)) ||
    mentions(a, b) ||
    mentions(b, a) ||
    short.length > 1
  );
}

export const sameSong = (a: Song, b: Song) => samePrint(print(a), print(b));

/** One from each list in turn. */
export const takingTurns = <T>(lists: T[][]): T[] => {
  const out: T[] = [];
  for (let i = 0; lists.some((list) => i < list.length); i++) {
    for (const list of lists) if (i < list.length) out.push(list[i]);
  }
  return out;
};

/** Each song once, the first upload found, and none that `already` holds. */
export function uniqueSongs<T extends Track>(found: T[], already: Iterable<Track> = []): T[] {
  // Filed by their parts: two uploads of one song always share one, so a whole
  // library need not be compared song by song.
  const seen = new Map<string, Print[]>();
  const ids = new Set<string>();
  const keep = (song: Print) => {
    for (const part of song.parts) {
      const filed = seen.get(part);
      if (filed) filed.push(song);
      else seen.set(part, [song]);
    }
  };
  for (const track of already) {
    ids.add(track.id);
    keep(print(track));
  }
  return found.filter((track) => {
    if (ids.has(track.id)) return false;
    ids.add(track.id);
    const mine = print(track);
    if (mine.parts.some((part) => seen.get(part)?.some((other) => samePrint(mine, other)))) return false;
    keep(mine);
    return true;
  });
}

/** Not a song anyone asked to hear: a bare beat, or an hour of many. */
const NOT_A_SONG = /\btype beat\b|\bfull album\b|\b(megamix|compilation)\b|\b\d+ hours?\b/i;

/** What a mix can be made of. Left as it was if nothing would remain. */
export function forMix<T extends Track>(found: T[]): T[] {
  const songs = uniqueSongs(found);
  const single = songs.filter((t) => !NOT_A_SONG.test(t.title) && (!t.duration || t.duration <= 720));
  return single.length ? single : songs;
}
