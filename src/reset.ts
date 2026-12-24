// "Reset recommendations" and "Start over". The wish is written down and carried
// out as the app loads again, so nothing still running can save the old things
// back. This runs before anything reads what is saved: it imports nothing.

const ASKED = "monkey-reset";

export interface Reset {
  /** Where the user's library is saved. */
  libraryKey: string;
  /** What the library's fields become. Empty values, not missing ones, so that
      another open window takes them over too. */
  fields: Record<string, unknown>;
  /** True to replace the whole library with the fields. */
  replace: boolean;
  /** Other saved things to remove. */
  drop: string[];
}

export function askReset(storage: Storage, reset: Reset) {
  storage.setItem(ASKED, JSON.stringify(reset));
}

/** Only ever this app's own items. */
const ours = (key: unknown): key is string => typeof key === "string" && key.startsWith("monkey-");

export function applyPendingReset(storage: Storage): boolean {
  const asked = storage.getItem(ASKED);
  if (!asked) return false;
  storage.removeItem(ASKED);
  try {
    const { libraryKey, fields, replace, drop } = JSON.parse(asked) as Reset;
    if (!ours(libraryKey)) return false;
    const before = replace ? {} : (JSON.parse(storage.getItem(libraryKey) ?? "{}") as object);
    storage.setItem(libraryKey, JSON.stringify({ ...before, ...fields }));
    drop.filter(ours).forEach((key) => storage.removeItem(key));
    return true;
  } catch {
    // A damaged wish or library: nothing is changed.
    return false;
  }
}
