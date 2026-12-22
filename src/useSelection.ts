import { useState } from "react";

/** Ticked songs. Null while not choosing. */
export function useSelection() {
  const [ticked, setTicked] = useState<Set<string> | null>(null);
  return {
    selecting: ticked !== null,
    has: (id: string) => Boolean(ticked?.has(id)),
    start: () => setTicked(new Set()),
    stop: () => setTicked(null),
    toggle: (id: string) =>
      setTicked((now) => {
        const next = new Set(now ?? []);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    /** Ticks or unticks these, leaving the others (such as filtered out ones) alone. */
    setMany: (ids: string[], on: boolean) =>
      setTicked((now) => {
        const next = new Set(now ?? []);
        for (const id of ids) {
          if (on) next.add(id);
          else next.delete(id);
        }
        return next;
      }),
  };
}
