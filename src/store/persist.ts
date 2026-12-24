// Saving the library on this device, and keeping two open windows in step.
import type { PlayerState, Track, usePlayerStore } from "./player";
import { merge, same } from "./merge";
import { sanitizePersisted } from "./sanitize";
import { LIBRARY_KEY, scoped, stillHere } from "../profiles";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

type Store = typeof usePlayerStore;

const PERSIST_KEY = scoped(LIBRARY_KEY);
const CORRUPT_KEY = scoped(`${LIBRARY_KEY}-unreadable-backup`);

const PERSIST_KEYS: (keyof PlayerState)[] = [
  "bookmarks", "localTracks", "songTrims",
  "tracks", "currentIndex", "volume", "enableBeat", "fluidSensitivity",
  "normalizeAudio", "crossfadeSeconds", "autoplayRadio", "shuffle",
  "smartShuffle", "repeat", "favorites", "favoriteTracks", "playlists",
  "playCounts", "playHistory", "recentlyPlayed", "eqBands", "eqPreset",
  "localFolder", "offlineOnly", "showSpectrum", "showLyrics",
  "iosLiquidGlass", "glassClarity", "compactMode", "sidebarCollapsed", "showTimeLeft",
  "playbackRate", "pitchFollows", "reverbMix", "stereoPan", "preloadNext", "skipSilence", "sleepFadeSeconds",
  "offlineTracks", "autoOfflineLikes", "customEqPresets", "lyricOffsets", "lyricVersions", "showSpeeds",
  "blockedSongs", "blockedArtists", "pins", "recentSearches", "monoAudio", "followedShows", "followedArtists", "savedAlbums", "recentPlaces", "hiddenCards", "backgroundStyle",
  "visualScene", "visualColor", "visualIntensity", "visualLyrics", "flowTune",
  "tasteSkips", "smartDownloads", "notKept", "dataSaver", "skipTalking", "songForVideos", "iosEffects", "lockLyrics",
];

// The browser and the installed app can be open together. Each keeps its own
// queue and playback; likes, playlists, history and settings are shared.
const PER_WINDOW_KEYS: (keyof PlayerState)[] = [
  "tracks", "currentIndex", "volume", "shuffle", "repeat", "playbackRate", "pitchFollows",
];

/**
 * What another window saved that this one does not have yet. `base` is what was
 * last saved here: anything changed on both sides since then is combined.
 */
export function changesFromOtherWindow(
  raw: string,
  current: PlayerState,
  base: Partial<PlayerState> = current
): Partial<PlayerState> | null {
  let saved: Partial<PlayerState>;
  try {
    saved = sanitizePersisted(JSON.parse(raw));
  } catch {
    return null;
  }
  const patch: Record<string, unknown> = {};
  for (const key of PERSIST_KEYS) {
    if (PER_WINDOW_KEYS.includes(key) || saved[key] === undefined) continue;
    const value = merge(base[key], current[key], saved[key]);
    if (!same(value, current[key])) patch[key] = value;
  }
  return Object.keys(patch).length ? (patch as Partial<PlayerState>) : null;
}

export function pickPersistent(state: PlayerState) {
  const out: Record<string, unknown> = {};
  for (const k of PERSIST_KEYS) out[k as string] = state[k];
  return out as Partial<PlayerState>;
}

export function loadInitialPersisted(): Partial<PlayerState> {
  if (typeof window === "undefined") return {};
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(PERSIST_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean = sanitizePersisted(parsed?.state ?? parsed) as Partial<PlayerState>;

    // Older saves kept scanned music only in the queue.
    clean.localTracks ??= (clean.tracks ?? []).filter((t) => t.source === "local");

    // Older saves stored only liked ids: rebuild the Track objects.
    if (!clean.favoriteTracks?.length && clean.favorites?.length) {
      const map = new Map<string, Track>();
      [...(clean.tracks ?? []), ...(clean.playlists ?? []).flatMap((p) => p.tracks)].forEach(
        (t) => map.set(t.id, t)
      );
      clean.favoriteTracks = clean.favorites
        .map((id) => map.get(id))
        .filter((t): t is Track => Boolean(t));
    }
    return clean;
  } catch {
    // Keep a copy instead of silently overwriting it with an empty library.
    try {
      if (raw) window.localStorage.setItem(CORRUPT_KEY, raw);
    } catch {
      // storage full or blocked
    }
    return {};
  }
}

export function keepSaved(store: Store) {
  if (typeof window === "undefined") return;
  let saveTimer: number | null = null;
  let latestState = store.getState();
  let lastRefs = pickPersistent(latestState);
  /** What this window and the disk last agreed on. */
  let base = lastRefs;
  let warnedFull = false;
  let applyingOtherWindow = false;
  /** The text this window last wrote: finding it again means nobody else has. */
  let lastWritten: string | null = null;

  const takeFromDisk = (raw: string) => {
    const patch = changesFromOtherWindow(raw, store.getState(), base);
    if (!patch) return;
    applyingOtherWindow = true;
    store.setState(patch);
    applyingOtherWindow = false;
    latestState = store.getState();
  };

  const writeNow = () => {
    saveTimer = null;
    // Removed from another window: writing would bring their things back.
    if (!stillHere()) return;
    try {
      // The other window may have saved since we last looked: keep its changes.
      const disk = window.localStorage.getItem(PERSIST_KEY);
      if (disk && disk !== lastWritten) takeFromDisk(disk);
      const snapshot = pickPersistent(latestState);
      lastWritten = writeSaved(snapshot);
      base = snapshot;
      warnedFull = false;
    } catch {
      if (warnedFull) return;
      warnedFull = true;
      pushToast(tr("Storage is full, so changes are not being saved. Export a backup in Library."), "warn");
    }
  };

  store.subscribe((state) => {
    latestState = state;
    const curRefs = pickPersistent(state);
    // Already on disk: writing it again would bounce between the windows.
    if (applyingOtherWindow) {
      lastRefs = curRefs;
      return;
    }
    let changed = false;
    for (const k of PERSIST_KEYS) {
      if (curRefs[k] !== lastRefs[k]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    lastRefs = curRefs;
    if (saveTimer === null) {
      saveTimer = window.setTimeout(writeNow, 350);
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== PERSIST_KEY || !event.newValue) return;
    takeFromDisk(event.newValue);
    try {
      const onDisk = sanitizePersisted(JSON.parse(event.newValue)) as Partial<PlayerState>;
      base = { ...base, ...onDisk };
    } catch {
      // a damaged save: the next write replaces it
    }
  });

  window.addEventListener("beforeunload", writeNow);
  // iPhones do not send "beforeunload" when the app is closed.
  window.addEventListener("pagehide", writeNow);
  // Phones close apps without warning: save as soon as Monkey Music is put away.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || saveTimer === null) return;
    window.clearTimeout(saveTimer);
    writeNow();
  });
}

/**
 * Saves, making room if the storage is full, and returns what was written.
 * Throws if it still cannot.
 */
function writeSaved(snapshot: Partial<PlayerState>) {
  try {
    const text = JSON.stringify(snapshot);
    window.localStorage.setItem(PERSIST_KEY, text);
    return text;
  } catch {
    // A set-aside damaged copy first, then the oldest listening history.
    window.localStorage.removeItem(CORRUPT_KEY);
    const trimmed = { ...snapshot, playHistory: snapshot.playHistory?.slice(0, 500) };
    const text = JSON.stringify(trimmed);
    window.localStorage.setItem(PERSIST_KEY, text);
    return text;
  }
}
