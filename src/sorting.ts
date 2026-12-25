// How each list is sorted, remembered for each user of this device.
import { useCallback, useSyncExternalStore } from "react";
import { scoped } from "./profiles";
import { byName, turned } from "./utils/list";

export interface Sorting {
  by: string;
  reverse: boolean;
}

const KEY = scoped("monkey-sort");
const listeners = new Set<() => void>();
let saved: Record<string, Sorting> | null = null;

function all(): Record<string, Sorting> {
  if (saved) return saved;
  saved = {};
  try {
    const read = JSON.parse(window.localStorage.getItem(KEY) ?? "{}");
    for (const [list, value] of Object.entries(read ?? {})) {
      const { by, reverse } = (value ?? {}) as Partial<Sorting>;
      if (typeof by === "string") saved[list] = { by, reverse: reverse === true };
    }
  } catch {
    // unreadable: every list starts in its own order
  }
  return saved;
}

function set(list: string, next: Sorting) {
  saved = { ...all(), [list]: next };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // no room: still sorted until the app is closed
  }
  listeners.forEach((listener) => listener());
}

function watch(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * The order chosen for a list, one of `choices`; the first is the list's own.
 * Returns the order, whether it is turned round, and how to change each.
 */
export function useSorting<T extends string>(list: string, choices: readonly T[]) {
  const chosen = useSyncExternalStore(watch, () => all()[list]);
  const by = choices.find((choice) => choice === chosen?.by) ?? choices[0];
  const reverse = chosen?.reverse ?? false;
  const setBy = useCallback((next: T) => set(list, { by: next, reverse: false }), [list]);
  const flip = useCallback(() => set(list, { by, reverse: !reverse }), [list, by, reverse]);
  return { by, reverse, setBy, flip };
}

export const PLAYLIST_SORTS = ["custom", "name", "songs"] as const;

/** Playlists in the chosen order: as made, by name, or the fullest first. */
export function arrangePlaylists<T extends { name: string; tracks: unknown[] }>(
  playlists: T[],
  by: (typeof PLAYLIST_SORTS)[number],
  reverse: boolean
): T[] {
  if (by === "custom") return turned(playlists, reverse);
  const sorted = [...playlists].sort((a, b) =>
    by === "songs" ? b.tracks.length - a.tracks.length || byName(a.name, b.name) : byName(a.name, b.name)
  );
  return turned(sorted, reverse);
}
