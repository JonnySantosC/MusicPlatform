// Two windows (the browser and the installed app) share one saved library.
// When both have changed it, their changes are combined instead of one copy
// replacing the other. `base` is what both started from.

/** Equal in content; the order of an object's keys does not matter. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) => same(x[key], y[key]));
}

/** What makes a list entry the same entry, or null for lists like EQ bands. */
function identity(item: unknown): string | null {
  if (typeof item === "string") return item;
  if (typeof item !== "object" || !item) return null;
  const { id, at, name, type } = item as Record<string, unknown>;
  if (typeof at === "number") return `${at}:${id}`; // one play of a song
  if (typeof id === "string") return `${type ?? ""}:${id}`;
  return typeof name === "string" ? name : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function mergeLists(base: unknown[], ours: unknown[], theirs: unknown[]): unknown[] | null {
  const index = (list: unknown[]) => {
    const map = new Map<string, unknown>();
    for (const item of list) {
      const key = identity(item);
      if (key === null) return null;
      map.set(key, item);
    }
    return map;
  };
  const before = index(base);
  const mine = index(ours);
  const other = index(theirs);
  if (!before || !mine || !other) return null;

  const out: [string, unknown][] = [];
  for (const [key, item] of mine) {
    const theirItem = other.get(key);
    if (theirItem !== undefined) out.push([key, merge(before.get(key), item, theirItem)]);
    // Removed over there, and not changed here since.
    else if (!before.has(key) || !same(before.get(key), item)) out.push([key, item]);
  }
  // Added over there: put each where it sat among its neighbours.
  const keys = [...other.keys()];
  for (let i = keys.length - 1; i >= 0; i--) {
    const key = keys[i];
    if (mine.has(key) || before.has(key)) continue;
    const next = keys.slice(i + 1).find((k) => out.some(([have]) => have === k));
    const at = next === undefined ? out.length : out.findIndex(([have]) => have === next);
    out.splice(at, 0, [key, other.get(key)]);
  }
  return out.map(([, item]) => item);
}

export function merge(base: unknown, ours: unknown, theirs: unknown): unknown {
  if (same(ours, theirs)) return ours;
  if (same(ours, base)) return theirs;
  if (same(theirs, base)) return ours;
  if (Array.isArray(ours) && Array.isArray(theirs)) {
    return mergeLists(Array.isArray(base) ? base : [], ours, theirs) ?? ours;
  }
  if (isRecord(ours) && isRecord(theirs)) {
    const was = isRecord(base) ? base : {};
    const out: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
      const value = merge(was[key], ours[key], theirs[key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  return ours; // both changed one value: keep what this window shows
}

/**
 * Play counts are numbers that only go up: plays in both windows since they last
 * agreed are added together, where merge() alone would keep one window's.
 */
export function mergeCounts(base: unknown, ours: unknown, theirs: unknown): unknown {
  const out = merge(base, ours, theirs);
  if (!isRecord(out) || !isRecord(ours) || !isRecord(theirs)) return out;
  const count = (of: unknown) => (isRecord(of) && typeof of.count === "number" ? of.count : 0);
  let added: Record<string, unknown> | null = null;
  for (const [id, mine] of Object.entries(ours)) {
    const before = count(isRecord(base) ? base[id] : null);
    const other = count(theirs[id]);
    if (!out[id] || count(mine) <= before || other <= before) continue;
    added ??= { ...out };
    added[id] = { ...(out[id] as object), count: count(mine) + other - before };
  }
  return added ?? out;
}
