// Several people on one device, each with their own library, settings and
// downloads. The one signed in stays signed in until someone switches. A user
// may set a PIN, which is asked before switching to them: it stops taps landing
// in their music, but it is not real security (nothing is encrypted).

const REGISTRY = "monkey-profiles";
/** The first user. What was saved before there were users belongs to them. */
export const MAIN = "main";
export const MAX_PROFILES = 6;
export const MAX_PROFILE_NAME = 24;
export const PROFILE_COLORS = ["#8b5cf6", "#ec4899", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444"];

export const LIBRARY_KEY = "monkey-music-store-v10";
const KEYS_KEY = "monkey-music-keys";
/** Everything saved per person, under its name for the first user. */
const PERSONAL = [
  LIBRARY_KEY, "monkey-music-store", `${LIBRARY_KEY}-unreadable-backup`, "monkey-music-resume",
  "monkey-podcast-progress", "monkey-discover-weekly", "monkey-folders-shut", "monkey-blend-name",
  "monkey-blend-id", "monkey-blend-lists", "monkey-quiz-best", "monkey-books", "monkey-books-kept", "monkey-language",
  "monkey-alarm-list", "monkey-sort", "monkey-pending-downloads",
];

export interface Profile {
  id: string;
  name: string;
  color: string;
  /** Set when a PIN is asked; a mark of the PIN, not the PIN. */
  lock?: string;
}

export interface Registry {
  current: string;
  list: Profile[];
}

/** What kind of device this is, in words. */
export function deviceName(agent: string): string {
  if (/iPad/.test(agent)) return "iPad";
  if (/iPhone|iPod/.test(agent)) return "iPhone";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Android phone" : "Android tablet";
  if (/Windows/.test(agent)) return "Windows computer";
  if (/Mac OS X/.test(agent)) return "Mac";
  if (/Linux|CrOS/.test(agent)) return "Linux computer";
  return "device";
}

const first = (): Profile => ({ id: MAIN, name: "User 1", color: PROFILE_COLORS[0] });

export function cleanRegistry(saved: unknown): Registry {
  const data = (saved ?? {}) as Partial<Registry>;
  const seen = new Set<string>();
  const list = (Array.isArray(data.list) ? data.list : [])
    .filter((p): p is Profile => {
      if (!p || typeof p.id !== "string" || !/^[a-z0-9]{1,24}$/.test(p.id) || seen.has(p.id)) return false;
      seen.add(p.id);
      return typeof p.name === "string";
    })
    .slice(0, MAX_PROFILES)
    .map((p) => ({
      id: p.id,
      name: p.name.trim().slice(0, MAX_PROFILE_NAME) || "User",
      color: PROFILE_COLORS.includes(p.color) ? p.color : PROFILE_COLORS[0],
      ...(typeof p.lock === "string" && /^[0-9a-z]{1,16}$/.test(p.lock) && { lock: p.lock }),
    }));
  if (!list.length) list.push(first());
  const current = list.some((p) => p.id === data.current) ? data.current! : list[0].id;
  return { current, list };
}

export function readRegistry(): Registry {
  try {
    return cleanRegistry(JSON.parse(window.localStorage.getItem(REGISTRY) ?? "null"));
  } catch {
    return cleanRegistry(null);
  }
}

function writeRegistry(registry: Registry) {
  window.localStorage.setItem(REGISTRY, JSON.stringify(registry));
}

/** Who this window is signed in as. Changing it reloads the app. */
export const profileId = readRegistry().current;

/** A saved item's name for one user. */
export const scoped = (key: string, id: string = profileId) => (id === MAIN ? key : `${key}@${id}`);

/** False once this window's user has been removed from another window. */
export const stillHere = () => readRegistry().list.some((p) => p.id === profileId);

export function addProfile(name: string): Profile | null {
  const registry = readRegistry();
  const clean = name.trim().slice(0, MAX_PROFILE_NAME);
  if (!clean || registry.list.length >= MAX_PROFILES) return null;
  const profile = {
    id: `u${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`,
    name: clean,
    color: PROFILE_COLORS.find((c) => !registry.list.some((p) => p.color === c)) ?? PROFILE_COLORS[0],
  };
  writeRegistry({ ...registry, list: [...registry.list, profile] });
  return profile;
}

export function renameProfile(id: string, name: string) {
  const clean = name.trim().slice(0, MAX_PROFILE_NAME);
  if (!clean) return;
  const registry = readRegistry();
  writeRegistry({ ...registry, list: registry.list.map((p) => (p.id === id ? { ...p, name: clean } : p)) });
}

export const PIN_LENGTH = 4;
export const isPin = (text: string) => new RegExp(`^[0-9]{${PIN_LENGTH}}$`).test(text);

// Phones reach the computer over plain HTTP, where the browser offers no
// hashing; a simple mark does for a lock that only guards against slips.
function mark(id: string, pin: string): string {
  let h = 2166136261;
  const text = `${id}:${pin}`;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

/** Sets or, with null, removes a user's PIN. */
export function setPin(id: string, pin: string | null) {
  if (pin !== null && !isPin(pin)) return;
  const registry = readRegistry();
  writeRegistry({
    ...registry,
    list: registry.list.map((p) => {
      if (p.id !== id) return p;
      const open = { id: p.id, name: p.name, color: p.color };
      return pin === null ? open : { ...open, lock: mark(id, pin) };
    }),
  });
}

export const opens = (profile: Profile, pin: string) => !profile.lock || profile.lock === mark(profile.id, pin);

/** Removes someone else and everything of theirs. You cannot remove yourself. */
export function removeProfile(id: string) {
  const registry = readRegistry();
  if (id === profileId || !registry.list.some((p) => p.id === id)) return;
  writeRegistry({ ...registry, list: registry.list.filter((p) => p.id !== id) });
  const storage = window.localStorage;
  if (id === MAIN) {
    PERSONAL.forEach((key) => storage.removeItem(key));
    // The other keys serve the whole device; the scrobbling account is theirs.
    try {
      const keys = JSON.parse(storage.getItem(KEYS_KEY) ?? "{}");
      delete keys.listenbrainz;
      storage.setItem(KEYS_KEY, JSON.stringify(keys));
    } catch {
      // nothing readable there to remove
    }
  } else {
    Object.keys(storage)
      .filter((key) => key.endsWith(`@${id}`))
      .forEach((key) => storage.removeItem(key));
  }
}

export function switchProfile(id: string) {
  const registry = readRegistry();
  if (id === profileId || !registry.list.some((p) => p.id === id)) return;
  writeRegistry({ ...registry, current: id });
  // The phone's notification must not go on naming the last person's song.
  window.MonkeyAndroid?.stopSpeaking?.();
  window.MonkeyAndroid?.updateNowPlaying(
    JSON.stringify({ title: "Monkey Music", artist: "", cover: "", playing: false, position: 0, duration: 0 })
  );
  window.location.reload();
}
