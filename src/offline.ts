// Saving songs for offline listening, including "auto-download my liked songs".
import { usePlayerStore, type Playlist, type Track } from "./store/player";
import { useUiStore } from "./store/ui";
import { pushToast } from "./utils/toast";
import { knownTracks, youtubeTrack } from "./store/library";
import { LIBRARY_KEY, profileId, readRegistry, scoped } from "./profiles";
import { onMobileData } from "./dataSaver";
import { mostPlayed } from "./smartDownloads";
import { isBlocked } from "./store/blocking";
import { keepLyrics } from "./lyrics";
import { songAudioOf } from "./songAudio";
import { tr, trn } from "./i18n";

export const isChapter = (track: { id: string }) => track.id.startsWith("book-");

// One song's words at a time, behind the downloading.
let words: Promise<void> = Promise.resolve();

export async function downloadOffline(track: Track): Promise<boolean> {
  try {
    const chapter = isChapter(track);
    const res = await fetch(
      chapter
        ? track.audioUrl.replace("/book/play?", "/book/save?")
        : // Playing the song in place of its video, that is what is saved.
          `/api/offline/download/${track.id}${songAudioOf(track) ? `?audio=${songAudioOf(track)}` : ""}`
    );
    if (!res.ok) return false;
    // The book's picture is kept with each chapter. Should keeping it have
    // failed, the address it had is better than one with no picture behind it.
    const picture = chapter && (await fetch(`/api/cover/${track.id}`).then((r) => r.ok, () => false));
    usePlayerStore.getState().markDownloaded({
      ...track,
      ...(picture && { coverUrl: `/api/cover/${track.id}` }),
      cached: true,
    });
    if (!chapter) words = words.then(() => keepLyrics(track));
    return true;
  } catch {
    return false;
  }
}

/** What another user of this device has downloaded: the files are shared. */
export function downloadedByOthers(except: string = profileId): Set<string> {
  const ids = new Set<string>();
  for (const { id } of readRegistry().list) {
    if (id === except) continue;
    try {
      const saved = JSON.parse(window.localStorage.getItem(scoped(LIBRARY_KEY, id)) ?? "null");
      Object.keys(saved?.offlineTracks ?? {}).forEach((song) => ids.add(song));
    } catch {
      // a damaged save claims nothing
    }
  }
  return ids;
}

/**
 * Before a second user is added: every file on disk is written down as the
 * first one's, so that each list afterwards can show only its own.
 */
export async function adoptDownloads() {
  try {
    const res = await fetch("/api/offline/list");
    const data = await res.json();
    if (!res.ok || !Array.isArray(data?.files)) return;
    const state = usePlayerStore.getState();
    const known = knownTracks(state);
    for (const { id } of data.files) {
      if (!state.offlineTracks[id]) state.markDownloaded({ ...(known.get(id) ?? youtubeTrack(id)), cached: true });
    }
  } catch {
    // Unreadable now: they stay on disk and show while there is one user.
  }
}

export async function removeOffline(id: string): Promise<boolean> {
  try {
    // Someone else here still has it: only take it off your own list.
    if (downloadedByOthers().has(id)) {
      usePlayerStore.getState().unmarkDownloaded(id);
      return true;
    }
    const res = await fetch(`/api/offline/delete/${id}`);
    if (!res.ok) return false;
    usePlayerStore.getState().unmarkDownloaded(id);
    return true;
  } catch {
    return false;
  }
}

async function alreadyDownloaded(ids: string[]): Promise<Set<string>> {
  const done = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const res = await fetch(`/api/cached/batch?ids=${ids.slice(i, i + 100).join(",")}`);
    if (!res.ok) throw new Error(tr("cache check failed"));
    const data: { results: Record<string, boolean> } = await res.json();
    for (const [id, cached] of Object.entries(data.results)) if (cached) done.add(id);
  }
  return done;
}

/** How often to look again, in case the phone has moved onto Wi-Fi. */
const RETRY_EVERY = 5 * 60 * 1000;

/** The songs the automatic settings and kept playlists want on the device. */
function wanted(): Track[] {
  const state = usePlayerStore.getState();
  const list = new Map<string, Track>();
  const notKept = new Set(state.notKept);
  if (state.autoOfflineLikes) {
    for (const t of state.favoriteTracks) {
      if (t.source === "youtube" && state.favorites.includes(t.id)) list.set(t.id, t);
    }
  }
  if (state.smartDownloads) {
    const skip = (t: Track) => notKept.has(t.id) || isBlocked(t, state);
    for (const t of mostPlayed(state.playCounts, knownTracks(state), skip)) list.set(t.id, t);
  }
  for (const playlist of state.playlists) {
    if (!playlist.keep) continue;
    for (const t of playlist.tracks) {
      // One removed from Downloads by hand stays removed.
      if (t.source === "youtube" && !notKept.has(t.id) && !isBlocked(t, state)) list.set(t.id, t);
    }
  }
  return [...list.values()];
}

const keptCount = (playlists: Playlist[]) => playlists.filter((p) => p.keep).length;

const automatic = () => {
  const { autoOfflineLikes, smartDownloads, playlists } = usePlayerStore.getState();
  return autoOfflineLikes || smartDownloads || keptCount(playlists) > 0;
};

/**
 * While one of the settings is on, or a playlist is kept, download what is not
 * saved yet, one at a time and never on mobile data. It never deletes anything.
 */
export function startAutoOffline(): () => void {
  let running = false;
  let again = false;
  let stopped = false;
  const failed = new Set<string>();
  const may = () =>
    !stopped && automatic() && navigator.onLine && !onMobileData() && !usePlayerStore.getState().offlineOnly;

  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        if (!may()) break;
        const want = wanted().filter((t) => !failed.has(t.id) && !usePlayerStore.getState().offlineTracks[t.id]);
        if (!want.length) continue;
        const onDisk = await alreadyDownloaded(want.map((t) => t.id));
        // Keep the title and artist of files that were saved earlier, so the
        // Downloaded list can still name them after they are unliked.
        for (const track of want) {
          if (onDisk.has(track.id)) usePlayerStore.getState().markDownloaded({ ...track, cached: true });
        }
        let saved = 0;
        for (const track of want.filter((t) => !onDisk.has(t.id))) {
          if (!may()) break;
          if (!wanted().some((t) => t.id === track.id)) continue;
          if (await downloadOffline(track)) saved += 1;
          else failed.add(track.id);
        }
        if (saved) pushToast(trn(saved, "Saved {n} song for offline", "Saved {n} songs for offline"), "success");
      } while (again && !stopped);
    } catch {
      // The server is not reachable; the next change or reconnect retries.
    } finally {
      running = false;
    }
  };

  const unsubscribe = usePlayerStore.subscribe((state, prev) => {
    const switchedOn =
      (state.autoOfflineLikes && !prev.autoOfflineLikes) ||
      (state.smartDownloads && !prev.smartDownloads) ||
      keptCount(state.playlists) > keptCount(prev.playlists);
    if (switchedOn) failed.clear();
    if (
      switchedOn ||
      (state.autoOfflineLikes && state.favorites !== prev.favorites) ||
      (state.smartDownloads && state.playCounts !== prev.playCounts) ||
      (state.playlists !== prev.playlists && keptCount(state.playlists) > 0)
    ) {
      void run();
    }
  });
  const onOnline = () => {
    failed.clear();
    void run();
  };
  window.addEventListener("online", onOnline);
  const link = (navigator as Navigator & { connection?: EventTarget }).connection;
  link?.addEventListener("change", onOnline);
  const initial = window.setTimeout(run, 2000);
  const retry = window.setInterval(run, RETRY_EVERY);

  return () => {
    stopped = true;
    unsubscribe();
    window.removeEventListener("online", onOnline);
    link?.removeEventListener("change", onOnline);
    window.clearTimeout(initial);
    window.clearInterval(retry);
  };
}

let activeJob = 0;

/** Stops after the songs that are downloading now. */
export function cancelDownloadMany() {
  activeJob = 0;
  useUiStore.getState().setDownloadJob(null);
}

/** Download a whole list, with progress shown under `key`. */
export async function downloadMany(key: string, tracks: Track[]) {
  if (useUiStore.getState().downloadJob) {
    pushToast(tr("Another download is still running."), "warn");
    return;
  }
  const saved = usePlayerStore.getState().offlineTracks;
  const todo = tracks.filter((t) => (t.source === "youtube" || isChapter(t)) && !saved[t.id]);
  if (!todo.length) {
    pushToast(tr("Everything here is already downloaded."), "success");
    return;
  }
  const job = (activeJob = Date.now());
  let failed = 0;
  let done = 0;
  let next = 0;
  const show = () => useUiStore.getState().setDownloadJob({ key, done, total: todo.length, failed });
  show();
  // A few side by side: most of the wait for each is not the download itself.
  // A phone fetches fewer, so playing something never waits behind them.
  const atOnce = Math.min(window.MonkeyAndroid ? 2 : 3, todo.length);
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (next < todo.length && activeJob === job) {
        const ok = await downloadOffline(todo[next++]);
        if (activeJob !== job) return; // cancelled
        if (!ok) failed += 1;
        done += 1;
        show();
      }
    })
  );
  if (activeJob !== job) return;
  activeJob = 0;
  useUiStore.getState().setDownloadJob(null);
  const ok = todo.length - failed;
  const saidSo = isChapter(todo[0])
    ? trn(ok, "Downloaded {n} chapter", "Downloaded {n} chapters")
    : trn(ok, "Downloaded {n} song", "Downloaded {n} songs");
  pushToast(
    failed ? tr("{done}, {failed} failed.", { done: saidSo, failed }) : saidSo,
    failed ? "warn" : "success"
  );
}
