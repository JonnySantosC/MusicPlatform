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
import { chaptersAddress, loadChapters } from "./chapters";
import { songAudioOf } from "./songAudio";
import { tr, trn } from "./i18n";
import { dropFromPhone, keepOnPhone, keepsPhoneCopies } from "./phoneStore";
import { isChapter, isEpisode, isSpoken } from "./spoken";

export { isChapter, isEpisode, isSpoken };

// One song's words at a time, behind the downloading.
let words: Promise<void> = Promise.resolve();

/** An iPhone cuts a request off when the app is left: ask again once it is back. */
async function fetchThroughSleep(url: string): Promise<Response> {
  for (let tries = 0; ; tries++) {
    let left = typeof document !== "undefined" && document.visibilityState === "hidden";
    const watch = () => {
      if (document.visibilityState === "hidden") left = true;
    };
    if (typeof document !== "undefined") document.addEventListener("visibilitychange", watch);
    try {
      return await fetch(url);
    } catch (err) {
      if (!left || tries >= 3) throw err;
      await new Promise<void>((back) => {
        const check = () => {
          if (document.visibilityState === "hidden") return;
          document.removeEventListener("visibilitychange", check);
          back();
        };
        document.addEventListener("visibilitychange", check);
        check();
      });
    } finally {
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", watch);
    }
  }
}

// What has been asked for and not yet written down as saved. Kept, because a
// phone may close an app it has not seen for a while, in the middle of a list.
const PENDING_KEY = "monkey-pending-downloads";

function pending(): Track[] {
  try {
    const list = JSON.parse(window.localStorage.getItem(scoped(PENDING_KEY, profileId)) ?? "[]");
    return Array.isArray(list) ? list.filter((t) => typeof t?.id === "string") : [];
  } catch {
    return [];
  }
}

function setPending(list: Track[]) {
  try {
    if (list.length) window.localStorage.setItem(scoped(PENDING_KEY, profileId), JSON.stringify(list));
    else window.localStorage.removeItem(scoped(PENDING_KEY, profileId));
  } catch {
    // Storage is full: the list is then only known while the app stays open.
  }
}

const forget = (ids: Set<string>) => setPending(pending().filter((t) => !ids.has(t.id)));

function tellQueue(body: { add?: { id: string; audio?: string }[]; drop?: string[] }) {
  // An older server has no queue: the songs are then saved one request at a time.
  return fetch("/api/offline/queue", { method: "POST", body: JSON.stringify(body) }).catch(() => undefined);
}

// Handed over by the automatic settings: taken back if they are switched off.
const handed = new Set<string>();

function takeBackAutomatic() {
  if (handed.size) void tellQueue({ drop: [...handed] });
  handed.clear();
}

/** Nothing more is to be saved: for "delete all downloads". */
export function forgetQueued() {
  const ids = pending().map((t) => t.id);
  if (ids.length) void tellQueue({ drop: ids });
  setPending([]);
  takeBackAutomatic();
}

/**
 * Hands a whole list to the server, which goes on saving it with this screen
 * off or the app left. Books are fetched one request at a time, as before.
 */
function keepSaving(tracks: Track[]) {
  const songs = tracks.filter((t) => !isSpoken(t));
  if (songs.length) void tellQueue({ add: songs.map((t) => ({ id: t.id, audio: songAudioOf(t) || undefined })) });
}

/** After the app was closed part way through a list: writes down what got saved, and asks for the rest. */
export async function finishPendingDownloads() {
  const waiting = pending();
  if (!waiting.length) return;
  try {
    const onDisk = await alreadyDownloaded(waiting.map((t) => t.id));
    const state = usePlayerStore.getState();
    for (const track of waiting) {
      if (onDisk.has(track.id)) state.markDownloaded({ ...track, cached: true });
    }
    forget(onDisk);
    keepSaving(pending());
  } catch {
    // The server is not reachable: next time.
  }
}

/** An episode kept from before it carried its own name in its address. */
function named(track: Track): Track {
  if (!isEpisode(track) || /[?&]as=/.test(track.audioUrl)) return track;
  return { ...track, audioUrl: `${track.audioUrl}&as=${track.id}` };
}

/** Where the computer is asked to save this. */
function saveAddress(track: Track) {
  if (isSpoken(track)) return track.audioUrl.replace("/book/play?", "/book/save?").replace("/podcast/play?", "/podcast/save?");
  // Playing the song in place of its video, that is what is saved.
  const audio = songAudioOf(track);
  return `/api/offline/download/${track.id}${audio ? `?audio=${audio}` : ""}`;
}

// What is being saved now, so that a second press joins the first.
const saving = new Map<string, Promise<boolean>>();
const watchers = new Set<() => void>();
const changed = () => watchers.forEach((tell) => tell());

export const isSaving = (id: string) => saving.has(id);
export function watchSaving(tell: () => void) {
  watchers.add(tell);
  return () => void watchers.delete(tell);
}

export function downloadOffline(track: Track): Promise<boolean> {
  let job = saving.get(track.id);
  if (!job) {
    job = saveOne(named(track)).finally(() => {
      saving.delete(track.id);
      changed();
    });
    saving.set(track.id, job);
    changed();
  }
  return job;
}

async function saveOne(track: Track): Promise<boolean> {
  try {
    const spoken = isSpoken(track);
    const res = await fetchThroughSleep(saveAddress(track));
    if (!res.ok) return false;
    // The picture of a book or a show is kept with each part. Should keeping it
    // have failed, the address it had is better than one with no picture behind it.
    const picture = spoken && (await fetch(`/api/cover/${track.id}`).then((r) => r.ok, () => false));
    usePlayerStore.getState().markDownloaded({
      ...track,
      ...(picture && { coverUrl: `/api/cover/${track.id}` }),
      cached: true,
    });
    if (!spoken) words = words.then(() => keepLyrics(track));
    const parts = chaptersAddress(track, track.duration ?? 0);
    if (parts) void loadChapters(parts);
    // An iPhone takes its own copy too, and it is not saved until it has it.
    return keepsPhoneCopies() ? await keepOnPhone(track) : true;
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
  // A device with its own copies has only what it downloaded itself.
  if (keepsPhoneCopies()) return;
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

/** `others` is for removing many at once, so it is read only once. */
export async function removeOffline(id: string, others?: Set<string>): Promise<boolean> {
  forget(new Set([id]));
  // A phone with its own copies deletes only its own, with or without the
  // computer: what is saved there, and on other phones, stays.
  if (keepsPhoneCopies()) {
    const track = usePlayerStore.getState().offlineTracks[id] ?? { id };
    usePlayerStore.getState().unmarkDownloaded(id);
    if (!(others ?? downloadedByOthers()).has(id)) await dropFromPhone(track).catch(() => {});
    return true;
  }
  try {
    // Someone else here still has it: only take it off your own list.
    if ((others ?? downloadedByOthers()).has(id)) {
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
    const liked = new Set(state.favorites);
    for (const t of state.favoriteTracks) {
      if (t.source === "youtube" && liked.has(t.id)) list.set(t.id, t);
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

/**
 * The ids of wanted(), worked out again only when something it reads has
 * changed: it is asked before every song of a long download.
 */
let asked: { from: unknown[]; ids: Set<string> } | null = null;
function stillWanted(id: string): boolean {
  const s = usePlayerStore.getState();
  const from = [s.favorites, s.favoriteTracks, s.playlists, s.notKept, s.playCounts, s.blockedSongs, s.blockedArtists, s.autoOfflineLikes, s.smartDownloads];
  if (!asked || from.some((value, i) => value !== asked!.from[i])) asked = { from, ids: new Set(wanted().map((t) => t.id)) };
  return asked.ids.has(id);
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
        // Not on a phone running its own server: it must stop the moment Wi-Fi does.
        if (!window.MonkeyAndroid) {
          const coming = want.filter((t) => !onDisk.has(t.id));
          coming.forEach((t) => handed.add(t.id));
          keepSaving(coming);
        }
        for (const track of want.filter((t) => !onDisk.has(t.id))) {
          if (!may()) break;
          if (!stillWanted(track.id)) continue;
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
    const s = usePlayerStore.getState();
    if (!s.autoOfflineLikes && !s.smartDownloads && !keptCount(s.playlists)) takeBackAutomatic();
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
let jobSongs: string[] = [];

/** Stops after the songs that are downloading now. */
export function cancelDownloadMany() {
  activeJob = 0;
  if (jobSongs.length) void tellQueue({ drop: jobSongs });
  forget(new Set(jobSongs));
  jobSongs = [];
  useUiStore.getState().setDownloadJob(null);
}

/** Download a whole list, with progress shown under `key`. */
export async function downloadMany(key: string, tracks: Track[]) {
  if (useUiStore.getState().downloadJob) {
    pushToast(tr("Another download is still running."), "warn");
    return;
  }
  const saved = usePlayerStore.getState().offlineTracks;
  const todo = tracks.filter((t) => (t.source === "youtube" || isSpoken(t)) && !saved[t.id]);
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
  jobSongs = todo.filter((t) => !isSpoken(t)).map((t) => t.id);
  setPending([...pending().filter((t) => !jobSongs.includes(t.id)), ...todo.filter((t) => !isSpoken(t))]);
  keepSaving(todo);
  // A few side by side: most of the wait for each is not the download itself.
  // A phone fetches fewer, so playing something never waits behind them.
  const atOnce = Math.min(window.MonkeyAndroid ? 2 : 3, todo.length);
  await Promise.all(
    Array.from({ length: atOnce }, async () => {
      while (next < todo.length && activeJob === job) {
        const track = todo[next++];
        const ok = await downloadOffline(track);
        if (activeJob !== job) return; // cancelled
        forget(new Set([track.id]));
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
