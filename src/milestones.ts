// Listening milestones, counted from what this device has saved.
import { artistKey } from "./store/blocking";
import { tr } from "./i18n";

export interface Milestone {
  id: "plays" | "artists" | "hours" | "streak";
  label: string;
  value: number;
  /** The highest step passed, and the one being worked towards. */
  reached: number | null;
  next: number | null;
}

const STEPS = {
  plays: [25, 100, 250, 500, 1000, 2500, 5000, 10000],
  artists: [10, 25, 50, 100, 250, 500],
  hours: [1, 10, 24, 50, 100, 250, 500, 1000],
  streak: [3, 7, 14, 30, 100, 365],
} as const;

/** The most days in a row with something played. */
export function longestStreak(times: number[]): number {
  // Noon of each local day, so that a clock change does not break a run.
  const days = new Set(times.map((at) => new Date(at).setHours(12, 0, 0, 0)));
  let best = 0;
  let run = 0;
  let before = 0;
  for (const day of [...days].sort((a, b) => a - b)) {
    run = before && Math.round((day - before) / 86_400_000) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    before = day;
  }
  return best;
}

export function milestones(
  playCounts: Record<string, { count: number; artist: string }>,
  playTimes: number[],
  minutes: number
): Milestone[] {
  const counted = Object.values(playCounts);
  const values = {
    plays: counted.reduce((sum, song) => sum + song.count, 0),
    artists: new Set(counted.map((song) => artistKey(song.artist)).filter((a) => a && a !== "unknown artist")).size,
    hours: Math.floor(minutes / 60),
    streak: longestStreak(playTimes),
  };
  const labels = { plays: tr("Songs played"), artists: tr("Artists heard"), hours: tr("Hours listened"), streak: tr("Days in a row") };
  return (Object.keys(STEPS) as Milestone["id"][]).map((id) => {
    const value = values[id];
    const passed = STEPS[id].filter((step) => value >= step);
    return { id, label: labels[id], value, reached: passed.at(-1) ?? null, next: STEPS[id][passed.length] ?? null };
  });
}
