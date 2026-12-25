// "Blend": two people swap a short code and get one mix made from both tastes.
// Nothing is uploaded anywhere: the code itself holds a few song and artist names.
import type { Track } from "./store/player";
import { knownTracks, tasteLibrary, topArtists, youtubeTrack, type LibrarySource } from "./store/library";
import { artistKey, artistName } from "./store/blocking";
import { tr } from "./i18n";

export interface Taste {
  /** Tells two people with the same name apart. Older codes have none. */
  id?: string;
  name: string;
  artists: string[];
  songs: { id: string; title: string; artist: string }[];
}

const PREFIX = "MONKEY-BLEND:";
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
/** Longer than any real code: stops a huge paste from being worked through. */
export const MAX_CODE = 20000;
const MAX_ARTISTS = 15;
const MAX_SONGS = 30;

/** What you listen to most: liked songs first, then the most played. */
export function myTaste(all: LibrarySource, name: string): Taste {
  const lib = tasteLibrary(all);
  const known = knownTracks(all);
  // Newest likes first, as they are stored.
  const likedIds = new Set(lib.favorites);
  const liked = lib.favoriteTracks.filter((t) => likedIds.has(t.id));
  const played = Object.entries(lib.playCounts)
    .sort((a, b) => b[1].count - a[1].count)
    .flatMap(([id]) => known.get(id) ?? []);
  const songs = new Map<string, Taste["songs"][number]>();
  for (const t of [...liked, ...played]) {
    if (songs.size >= MAX_SONGS) break;
    // Files on this device would mean nothing on the other one.
    if ((t.source && t.source !== "youtube") || !VIDEO_ID.test(t.id)) continue;
    songs.set(t.id, { id: t.id, title: t.title.slice(0, 100), artist: artistName(t.artist).slice(0, 60) });
  }
  return { name: name.trim().slice(0, 30), artists: topArtists(lib, MAX_ARTISTS), songs: [...songs.values()] };
}

export function tasteCode(taste: Taste): string {
  const data = { v: 1, k: taste.id, n: taste.name, a: taste.artists, s: taste.songs.map((s) => [s.id, s.title, s.artist]) };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const base64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  return PREFIX + base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** Reads a code out of a message. It comes from outside, so every part is checked. */
export function readTasteCode(message: string): Taste | null {
  const found = /MONKEY-BLEND:([A-Za-z0-9_-]+)/.exec(message.slice(0, MAX_CODE));
  if (!found) return null;
  try {
    const raw = atob(found[1].replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (data?.v !== 1 || !Array.isArray(data.a) || !Array.isArray(data.s)) return null;
    const artists = data.a.map((a: unknown) => text(a, 60)).filter(Boolean).slice(0, MAX_ARTISTS);
    const songs = data.s.slice(0, MAX_SONGS).flatMap((s: unknown) => {
      if (!Array.isArray(s) || !VIDEO_ID.test(String(s[0])) || !text(s[1], 100)) return [];
      return [{ id: String(s[0]), title: text(s[1], 100), artist: text(s[2], 60) || "Unknown Artist" }];
    });
    if (!artists.length && !songs.length) return null;
    const id = typeof data.k === "string" && /^[a-z0-9]{8,32}$/.test(data.k) ? data.k : undefined;
    return { ...(id && { id }), name: text(data.n, 30) || "a friend", artists, songs };
  } catch {
    return null;
  }
}

/** Who a blend playlist belongs to, or null when there is no telling. */
export const blendPerson = (other: Taste) => other.id ?? (other.name === "a friend" ? null : `name:${other.name}`);

/**
 * Which playlist a blend goes into: the one made for this person last time, or
 * a new one under a title no other playlist has.
 */
export function blendTarget(
  playlists: { id: string; name: string }[],
  made: Record<string, string>,
  other: Taste
): { id: string | null; title: string } {
  const person = blendPerson(other);
  const last = person ? playlists.find((p) => p.id === made[person]) : undefined;
  if (last) return { id: last.id, title: last.name };
  // A code without a name is read as "a friend", which has a word in each language.
  const name = other.name === "a friend" ? tr("a friend") : other.name;
  const base = tr("Blend with {name}", { name });
  const taken = new Set(playlists.map((p) => p.name));
  let title = base;
  for (let n = 2; taken.has(title); n++) title = `${base} (${n})`;
  return { id: null, title };
}

export function sharedArtists(mine: Taste, theirs: Taste): string[] {
  const own = new Set(mine.artists.map(artistKey));
  return theirs.artists.filter((a) => own.has(artistKey(a)));
}

/** 0 to 100: how many of the smaller list's artists you both have. */
export function tasteMatch(mine: Taste, theirs: Taste): number {
  const smaller = Math.min(mine.artists.length, theirs.artists.length);
  return smaller ? Math.round((100 * sharedArtists(mine, theirs).length) / smaller) : 0;
}

/** Songs you both have, then turns: theirs, yours, something neither has. */
export function blendMix(mine: Taste, theirs: Taste, fresh: Track[], size = 40): Track[] {
  const key = (t: { title: string; artist: string }) => `${t.title}|${artistKey(t.artist)}`.toLowerCase();
  const own = new Set(mine.songs.flatMap((s) => [s.id, key(s)]));
  const track = (s: Taste["songs"][number]) => youtubeTrack(s.id, s.title, s.artist);
  const both = theirs.songs.filter((s) => own.has(s.id) || own.has(key(s))).slice(0, 8).map(track);

  const turns = [theirs.songs.map(track), mine.songs.map(track), fresh];
  const used = new Set<string>();
  const out: Track[] = [];
  const add = (t: Track | undefined) => {
    if (!t || used.has(t.id) || used.has(key(t)) || out.length >= size) return false;
    used.add(t.id).add(key(t));
    out.push(t);
    return true;
  };
  both.forEach(add);
  const at = turns.map(() => 0);
  let added = true;
  while (added && out.length < size) {
    added = false;
    turns.forEach((list, i) => {
      // Skip past songs already in, so one turn is not lost on them.
      while (at[i] < list.length) {
        if (add(list[at[i]++])) {
          added = true;
          break;
        }
      }
    });
  }
  return out;
}
