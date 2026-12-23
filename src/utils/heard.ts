// When each song last came up, so shuffle can keep away from the recent ones.
import { shuffled } from "./list";

export type Heard = { id: string; at: number };

/** Songs that came up since the app opened, heard long enough to count or not. */
const session = new Map<string, number>();
let latest = 0;

export function markHeard(id: string) {
  latest = Math.max(Date.now(), latest + 1);
  session.set(id, latest);
}

/** When a song was last heard, or 0. */
export function lastHeard(history: Heard[] = []) {
  const at = new Map<string, number>();
  for (const h of history) at.set(h.id, Math.max(h.at, at.get(h.id) ?? 0));
  return (id: string) => Math.max(at.get(id) ?? 0, session.get(id) ?? 0);
}

/**
 * The ones whose turn it is: everything not heard yet or, once all have been,
 * the third heard longest ago.
 */
export function rested<T>(pool: T[], when: (item: T) => number): T[] {
  const fresh = pool.filter((item) => !when(item));
  if (fresh.length) return fresh;
  const oldest = [...pool].sort((a, b) => when(a) - when(b));
  return oldest.slice(0, Math.max(1, Math.ceil(oldest.length / 3)));
}

/** A shuffle that leaves what you have just been hearing until the end. */
export function freshShuffle<T extends { id: string }>(list: T[], when: (id: string) => number): T[] {
  const mixed = shuffled(list);
  const recent = new Set(
    mixed
      .filter((item) => when(item.id))
      .sort((a, b) => when(b.id) - when(a.id))
      .slice(0, Math.floor(mixed.length / 3))
      .map((item) => item.id)
  );
  return [...mixed.filter((item) => !recent.has(item.id)), ...mixed.filter((item) => recent.has(item.id))];
}
