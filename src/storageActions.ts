// Freeing space and starting afresh, from Settings and the Downloaded page.
import { emptyLibrary, usePlayerStore } from "./store/player";
import { cancelDownloadMany, downloadedByOthers, forgetQueued, removeOffline } from "./offline";
import { keepsPhoneCopies, loadPhoneList, phoneSize } from "./phoneStore";
import { LIBRARY_KEY, readRegistry, scoped } from "./profiles";
import { askReset } from "./reset";
import { saveCopyNow } from "./deviceCopy";
import { pushToast } from "./utils/toast";
import { trn } from "./i18n";

export interface Downloads {
  ids: string[];
  bytes: number;
}

/** This user's downloads, and the room they take. */
export async function myDownloads(): Promise<Downloads> {
  const mine = new Set(Object.keys(usePlayerStore.getState().offlineTracks));
  // A device with its own copies counts only those.
  if (keepsPhoneCopies()) {
    await loadPhoneList();
    return { ids: [...mine], bytes: [...mine].reduce((sum, id) => sum + phoneSize(id), 0) };
  }
  const sizes = new Map<string, number>();
  try {
    const res = await fetch("/api/offline/list");
    const data = await res.json();
    if (res.ok && Array.isArray(data?.files)) {
      for (const file of data.files) sizes.set(file.id, file.size);
    }
  } catch {
    // Not reachable: what the library knows of is still listed.
  }
  // With one user every file on the device is theirs, known to the list or not.
  if (readRegistry().list.length === 1) for (const id of sizes.keys()) mine.add(id);
  const ids = [...mine];
  return { ids, bytes: ids.reduce((sum, id) => sum + (sizes.get(id) ?? 0), 0) };
}

/** Removes every download of this user. Says how many could not be removed. */
export async function deleteAllDownloads(): Promise<{ removed: number; failed: number }> {
  cancelDownloadMany();
  forgetQueued();
  // Left on, the automatic settings would fetch it all again straight away.
  usePlayerStore.setState((s) => ({
    autoOfflineLikes: false,
    smartDownloads: false,
    autoEpisodes: [],
    autoSaved: [],
    playlists: s.playlists.map((p) => (p.keep ? { ...p, keep: false } : p)),
  }));
  const { ids } = await myDownloads();
  // Every other user's library is read once, not once for each file.
  const others = downloadedByOthers();
  let failed = 0;
  for (const id of ids) if (!(await removeOffline(id, others))) failed += 1;
  return { removed: ids.length - failed, failed };
}

/** The same, saying how it went. */
export async function deleteAllAndSay() {
  const { removed, failed } = await deleteAllDownloads();
  if (failed) pushToast(trn(failed, "{n} download could not be removed.", "{n} downloads could not be removed."), "warn");
  else pushToast(trn(removed, "Removed {n} download", "Removed {n} downloads"), "success");
}

/**
 * The server's temporary copies of songs and this browser's copy of the app's
 * files. Downloads are not touched. `bytes` is null where only the computer
 * itself may clear its files (a phone visiting it).
 */
export async function clearTemporaryFiles(): Promise<{ bytes: number | null }> {
  const res = await fetch("/api/stream/cleanup");
  if (!res.ok && res.status !== 403) throw new Error(String(res.status));
  const bytes = res.ok ? Number((await res.json().catch(() => null))?.bytes ?? 0) : null;
  // The server answers, so the files can be fetched again.
  // Where the app opens without the computer, its files and songs are not temporary.
  const keep = (key: string) => keepsPhoneCopies() && key.startsWith("monkey-");
  if (window.caches) await Promise.all((await caches.keys()).filter((key) => !keep(key)).map((key) => caches.delete(key)));
  return { bytes };
}

/** What was listened to, so Home and the suggestions begin again. */
const forgotten = () => ({
  tracks: [],
  currentIndex: 0,
  playHistory: [],
  playCounts: {},
  recentlyPlayed: [],
  recentPlaces: [],
  recentSearches: [],
});

async function reload() {
  window.MonkeyAndroid?.stopSpeaking?.();
  window.MonkeyAndroid?.updateNowPlaying(
    JSON.stringify({ title: "Monkey Music", artist: "", cover: "", playing: false, position: 0, duration: 0 })
  );
  await saveCopyNow();
  window.location.reload();
}

/** Likes, playlists, downloads and settings stay. */
export async function resetRecommendations() {
  askReset(window.localStorage, {
    libraryKey: scoped(LIBRARY_KEY),
    fields: forgotten(),
    replace: false,
    drop: [scoped("monkey-discover-weekly"), scoped("monkey-music-resume")],
  });
  await reload();
}

/** Everything of this user's goes; their name, PIN and language stay. */
export async function startOver() {
  await deleteAllDownloads();
  askReset(window.localStorage, {
    libraryKey: scoped(LIBRARY_KEY),
    fields: { ...emptyLibrary(), ...forgotten(), offlineTracks: {}, notKept: [], hiddenCards: [] },
    replace: true,
    drop: [
      "monkey-discover-weekly", "monkey-music-resume", "monkey-podcast-progress", "monkey-folders-shut",
      "monkey-blend-name", "monkey-blend-id", "monkey-blend-lists", "monkey-quiz-best", "monkey-books", "monkey-books-kept",
    ].map((key) => scoped(key)).concat("monkey-chapters"),
  });
  await reload();
}
