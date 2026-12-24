// Your own start and stop times for a song (Apple Music's "Start / Stop Time"):
// a long intro, talking before the music, or an outro that goes on and on.

export interface Trim {
  start?: number;
  end?: number;
}

/** The shortest a song may be cut down to, in seconds. */
export const SHORTEST = 2;

/** "1:05", "65" or "1:02:03" as seconds. Empty is null; anything else undefined. */
export function parseTime(text: string): number | null | undefined {
  const clean = text.trim();
  if (!clean) return null;
  if (!/^(\d{1,2}:){0,2}\d{1,5}$/.test(clean)) return undefined;
  const parts = clean.split(":").map(Number);
  if (parts.slice(1).some((n) => n >= 60)) return undefined;
  return parts.reduce((total, n) => total * 60 + n, 0);
}

/** What is left of the two times once nothing impossible is in them. */
export function cleanTrim(start: number | null | undefined, end: number | null | undefined): Trim | null {
  const from = typeof start === "number" && Number.isFinite(start) && start >= 1 ? Math.min(36_000, Math.floor(start)) : undefined;
  const to = typeof end === "number" && Number.isFinite(end) && end > (from ?? 0) + SHORTEST ? Math.min(36_000, Math.floor(end)) : undefined;
  if (from === undefined && to === undefined) return null;
  return { ...(from !== undefined && { start: from }), ...(to !== undefined && { end: to }) };
}

/**
 * Where the song should jump to from "time", or null to carry on. The start is
 * only skipped to from the very beginning, and the end only as it is reached, so
 * that going to those parts on purpose still works.
 */
export function trimJump(trim: Trim | undefined, time: number, duration: number): number | null {
  if (!trim || !(duration > 0)) return null;
  const { start, end } = trim;
  if (start && start < duration - SHORTEST && time < 2 && time < start - 0.5) return start;
  if (end && end < duration - 1 && time >= end && time < end + 1.5) return duration;
  return null;
}
