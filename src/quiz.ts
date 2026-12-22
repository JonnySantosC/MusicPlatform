// "Guess the Song": a few seconds of one of your own songs and four names.
import type { Track } from "./store/player";
import { shuffled } from "./utils/list";

export const CHOICES = 4;
export const CLIP_SECONDS = 10;

/** One song per title, and only songs that have a beginning and an end. */
export function quizPool(songs: Track[]): Track[] {
  const byTitle = new Map<string, Track>();
  for (const song of songs) {
    if (song.source === "radio" || song.source === "podcast") continue;
    byTitle.set(song.title.trim().toLowerCase(), song);
  }
  return [...byTitle.values()];
}

/** A song not asked yet (all again once through) and three other names. */
export function quizRound(pool: Track[], asked: Set<string>): { answer: Track; choices: Track[] } | null {
  if (pool.length < CHOICES) return null;
  const fresh = pool.filter((song) => !asked.has(song.id));
  const answer = shuffled(fresh.length ? fresh : pool)[0];
  const others = shuffled(pool.filter((song) => song.id !== answer.id)).slice(0, CHOICES - 1);
  return { answer, choices: shuffled([answer, ...others]) };
}

/** Where the clip starts: away from the intro and the ending. */
export const clipStart = (length: number, random = Math.random()) =>
  Number.isFinite(length) && length > CLIP_SECONDS * 3 ? Math.floor(length * (0.2 + random * 0.4)) : 0;
