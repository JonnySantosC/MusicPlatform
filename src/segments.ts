// Jumping over the parts of a music video that are not music.
import { fetchWithin } from "./utils/apiFetch";

export interface Segments {
  /** Length of the video the parts were marked on. */
  duration: number;
  parts: [number, number][];
}

const known = new Map<string, Segments>();
const asked = new Set<string>();
/** When a video's parts could not be fetched. */
const failed = new Map<string, number>();
/** The oldest goes: a tab left open for weeks must not keep every video. */
const trimmed = (list: Map<string, unknown>) => {
  if (list.size > MOST) list.delete(list.keys().next().value!);
};
const RETRY_AFTER = 5 * 60 * 1000;
const MOST = 300;

/** Asks once for a video's parts. They are used as soon as they arrive. */
export function loadSegments(id: string) {
  // Called several times a second while a song plays.
  if (known.has(id) || asked.has(id) || !/^[A-Za-z0-9_-]{11}$/.test(id)) return;
  if (Date.now() - (failed.get(id) ?? -RETRY_AFTER) < RETRY_AFTER) return;
  asked.add(id);
  // One that never answers would otherwise never be asked again.
  fetchWithin(30_000, `/api/segments/${id}`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("segments"))))
    .then((data) => {
      known.set(id, { duration: Number(data.duration) || 0, parts: data.parts ?? [] });
      failed.delete(id);
      trimmed(known);
    })
    // Not reachable: left a while before asking again.
    .catch(() => {
      failed.set(id, Date.now());
      trimmed(failed);
    })
    .finally(() => asked.delete(id));
}

export const segmentsOf = (id: string) => known.get(id);

/**
 * Where to jump to from "time", or null to carry on. Only just after a part
 * begins, so that seeking into one on purpose still works. A part at the very
 * start is allowed longer, as the answer may arrive after the song began.
 */
export function jumpFrom(segments: Segments | undefined, time: number, duration: number): number | null {
  if (!segments || !(duration > 0)) return null;
  // Marked on another upload of a different length: the times would be wrong.
  if (segments.duration && Math.abs(segments.duration - duration) > 3) return null;
  for (const [start, end] of segments.parts) {
    const until = start < 1 ? 10 : start + 2;
    if (time >= start && time < Math.min(until, end - 0.8)) {
      return end >= duration - 2 ? duration : end;
    }
  }
  return null;
}
