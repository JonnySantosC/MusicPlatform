// Lyrics are timed by the line. The words of the line being sung are lit one
// after another, each given a share of the line's time by its length.
import type { LyricLine } from "./lyrics";

/** Seconds the singing of a line takes: up to the next one, but never drawn
 *  out over a long wait after a short line. */
export function sungFor(lines: LyricLine[], at: number): number {
  const line = lines[at];
  const letters = line.text.replace(/\s+/g, "").length;
  const most = 1.5 + letters * 0.18;
  const next = lines.slice(at + 1).find((l) => l.time !== null && l.time > (line.time ?? 0));
  return next ? Math.min((next.time as number) - (line.time as number), most) : most;
}

/** How many of the words are lit, "after" seconds into a line taking "length". */
export function wordsLit(words: string[], after: number, length: number): number {
  const total = words.reduce((sum, word) => sum + word.length, 0);
  // All of them are lit a little before the next line takes over.
  const through = after / (length * 0.9);
  let before = 0;
  let lit = 0;
  for (const word of words) {
    if (before / total > through) break;
    before += word.length;
    lit++;
  }
  return lit;
}
