// Small decisions with no side effects, kept apart so they can be tested.
import { uniqueSongs } from "./sameSong";
import type { Track } from "./store/player";
import { artistKey } from "./store/blocking";
import { uniqueById } from "./store/sanitize";
import { tr } from "./i18n";

export interface SongName {
  title: string;
  artist: string;
  artwork?: string;
  duration?: number;
}

const plain = (text: string) =>
  text.toLowerCase().replace(/[([].*?[)\]]/g, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Picks the result that is most likely the song itself, not a cover or a mix. */
export function bestMatch(results: Track[], wanted: SongName): Track | null {
  const title = plain(wanted.title);
  const artist = artistKey(wanted.artist.split(/[,&]| feat/i)[0]);
  const score = (t: Track) => {
    let points = 0;
    const found = plain(t.title);
    if (found.includes(title)) points += 4;
    if (artistKey(t.artist).includes(artist) || found.includes(plain(artist))) points += 3;
    if (wanted.duration && t.duration) points += Math.abs(t.duration - wanted.duration) <= 12 ? 3 : 0;
    if (/\b(live|cover|karaoke|remix|sped up|slowed|reaction)\b/i.test(t.title) && !/\b(live|remix)\b/i.test(wanted.title)) points -= 4;
    if (t.duration && t.duration > 900) points -= 6;
    return points;
  };
  // Ties keep YouTube's own order.
  return results.map((t, i) => ({ t, i, s: score(t) })).sort((a, b) => b.s - a.s || a.i - b.i)[0]?.t ?? null;
}

/** A song's own name and artist, from the way uploads are usually labelled. */
export function songName(track: { title: string; artist: string; duration?: number }): SongName {
  let artist = track.artist.replace(/\s*-\s*Topic$|VEVO$|\s+Official$/i, "").trim();
  let title = track.title
    .replace(/[([][^)\]]*(official|video|audio|lyric|visuali[sz]er|remaster|\bhd\b|\b4k\b)[^)\]]*[)\]]/gi, "")
    .trim();
  const dash = /^(.+?)\s+[-–—]\s+(.+)$/.exec(title);
  if (dash) [, artist, title] = dash;
  return { title, artist, duration: track.duration };
}

/** The same song under another upload, or null when nothing is surely it. */
export function anotherCopy(results: Track[], lost: Track): Track | null {
  const wanted = songName(lost);
  const title = plain(wanted.title);
  const artist = artistKey(wanted.artist.split(/[,&]| feat/i)[0]);
  if (!title) return null;
  const same = results.filter((t) => {
    if (t.id === lost.id || !plain(t.title).includes(title)) return false;
    const byArtist = Boolean(artist) && (artistKey(t.artist).includes(artist) || plain(t.title).includes(plain(wanted.artist)));
    const asLong = Boolean(wanted.duration && t.duration) && Math.abs(t.duration! - wanted.duration!) <= 8;
    return byArtist || asLong;
  });
  return bestMatch(same, wanted);
}

/** The date of this week's Monday. */
export function weekOf(now: number) {
  const day = new Date(now);
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7));
  return `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
}

/** Keeps only songs that are new to you, taking turns between the sources. */
export function freshPicks(lists: Track[][], heard: Set<string>, size = 30) {
  const title = (t: Track) => `${t.title}|${t.artist}`.toLowerCase();
  const mixed: Track[] = [];
  for (let i = 0; lists.some((l) => i < l.length); i++) {
    for (const list of lists) {
      const t = list[i];
      if (t && !heard.has(t.id) && !heard.has(title(t)) && (!t.duration || (t.duration > 60 && t.duration < 720))) {
        mixed.push(t);
      }
    }
  }
  return uniqueSongs(mixed).slice(0, size);
}

/** The next time the clock shows HH:MM. */
export function nextAt(time: string, now: number) {
  const [hours, minutes] = time.split(":").map(Number);
  const at = new Date(now);
  at.setHours(hours, minutes, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}

export type FlowTune = "familiar" | "balanced" | "discover";
export const FLOW_TUNES = [
  ["familiar", tr("Familiar")],
  ["balanced", tr("Balanced")],
  ["discover", tr("Discover")],
] as const;

/**
 * Puts My Flow together. `liked` and `played` are songs you know, `fresh` are
 * radio results; all already in the order they should be taken.
 */
export function flowMix(tune: FlowTune, liked: Track[], played: Track[], fresh: Track[]): Track[] {
  const own = uniqueById([...liked, ...played]);
  if (tune === "discover") {
    const heard = new Set(own.map((t) => t.id));
    const unheard = fresh.filter((t) => !heard.has(t.id));
    return uniqueById(unheard.length ? unheard : fresh);
  }
  const mix: Track[] = [];
  if (tune === "familiar") {
    // One new song after every four you know.
    const rest = fresh.filter((t) => !own.some((o) => o.id === t.id));
    own.slice(0, 32).forEach((t, i) => {
      mix.push(t);
      if (i % 4 === 3 && rest.length) mix.push(rest.shift()!);
    });
    return mix.length ? mix : uniqueById(fresh);
  }
  // Alternate something you know with something new.
  for (let i = 0; i < Math.max(liked.length, fresh.length); i++) {
    if (liked[i]) mix.push(liked[i]);
    if (fresh[i]) mix.push(fresh[i]);
  }
  return uniqueById(mix);
}
