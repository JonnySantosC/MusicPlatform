// A second copy of the users and their libraries, kept on this device by Monkey Music's
// own program. If the browser's data is cleared, or Monkey Music is opened in another
// browser on the same computer, they come back from it.
//
// This runs before the app is loaded, so it must not import anything that reads
// what is saved.

const ADDRESS = "/api/device/save";
const EVERY = 20_000;

/** What belongs in the copy: everything of Monkey Music's except keys and damaged saves. */
export const inCopy = (key: string) =>
  key.startsWith("monkey-") &&
  !key.startsWith("monkey-music-keys") &&
  !key.includes("unreadable") &&
  // A reset still waiting: restored later, it would wipe what was just brought back.
  key !== "monkey-reset";

/** True once something of a user's is saved here. */
const hasUsers = (keys: string[]) => keys.some((k) => k === "monkey-profiles" || k.startsWith("monkey-music-store"));

let kept = false;
/** Whether this device holds a second copy (not when visiting another computer's Monkey Music). */
export const isCopyKept = () => kept;

/** Everything to copy, or null while there is nothing worth keeping. */
export function snapshot(storage: Storage): string | null {
  const keys = Object.keys(storage).filter(inCopy).sort();
  if (!hasUsers(keys)) return null;
  return JSON.stringify({ items: Object.fromEntries(keys.map((k) => [k, storage.getItem(k)])) });
}

/** Puts a copy back. Only ever into a place where nothing of a user's is saved. */
export function restore(storage: Storage, copy: unknown): boolean {
  if (hasUsers(Object.keys(storage))) return false;
  const items = (copy as { items?: Record<string, unknown> } | null)?.items;
  if (!items || typeof items !== "object") return false;
  let put = false;
  for (const [key, value] of Object.entries(items)) {
    if (!inCopy(key) || typeof value !== "string") continue;
    try {
      storage.setItem(key, value);
      put = true;
    } catch {
      // no room: keep what fits
    }
  }
  return put;
}

/** What the copy last took in: each key with its saved text. */
let sent = new Map<string, string | null>();

/** Comparing the texts costs far less than packing them all up again. */
function changed(storage: Storage): Map<string, string | null> | null {
  const now = new Map(Object.keys(storage).filter(inCopy).map((k) => [k, storage.getItem(k)]));
  return now.size === sent.size && [...now].every(([k, v]) => sent.get(k) === v) ? null : now;
}

async function send() {
  const seen = changed(window.localStorage);
  const now = seen && snapshot(window.localStorage);
  if (!seen || !now) return;
  try {
    const res = await fetch(ADDRESS, { method: "POST", headers: { "Content-Type": "application/json" }, body: now });
    if (res.ok) {
      sent = seen;
      kept = true;
    }
  } catch {
    // Monkey Music's program is not running: try again later
  }
}

/** Copies now, before the page goes away. */
export const saveCopyNow = () => (kept ? send() : Promise.resolve());

function keepCopy() {
  window.setTimeout(() => void send(), 3000);
  window.setInterval(() => void send(), EVERY);
  // Phones close apps without warning: save on the way out too.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void send();
  });
  // Ask the browser not to clear Monkey Music's data when space runs low. Firefox would
  // stop to ask about it, so it is left alone there.
  if (!navigator.userAgent.includes("Firefox")) void navigator.storage?.persist?.().catch(() => {});
}

async function join(fresh: boolean) {
  try {
    const res = await fetch(ADDRESS, { signal: AbortSignal.timeout(4000), cache: "no-store" });
    // Refused: this is someone visiting another computer's Monkey Music. Keep no copy.
    if (!res.ok) return;
    if (fresh) restore(window.localStorage, await res.json());
    else void res.body?.cancel();
    kept = true;
  } catch {
    // Not reachable. With nothing saved here, writing now could replace a good copy.
    if (fresh) return;
  }
  keepCopy();
}

/** Call once, before the app loads. Waits only when there may be users to bring back. */
export async function startDeviceCopy(): Promise<void> {
  const fresh = !hasUsers(Object.keys(window.localStorage));
  const joined = join(fresh);
  if (fresh) await joined;
}
