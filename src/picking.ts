// Small decisions with no side effects, kept apart so they can be tested.
import type { Track } from "./store/player";
import { artistKey } from "./store/blocking";
import { uniqueById } from "./store/sanitize";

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
  return uniqueById(mixed).slice(0, size);
}

/** The next time the clock shows HH:MM. */
export function nextAt(time: string, now: number) {
  const [hours, minutes] = time.split(":").map(Number);
  const at = new Date(now);
  at.setHours(hours, minutes, 0, 0);
  if (at.getTime() <= now) at.setDate(at.getDate() + 1);
  return at.getTime();
}
