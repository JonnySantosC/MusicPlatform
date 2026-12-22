// Saving songs for offline listening, including "auto-download my liked songs".
import { usePlayerStore, type Track } from "./store/player";
import { useUiStore } from "./store/ui";
import { pushToast } from "./utils/toast";

export async function downloadOffline(track: Track): Promise<boolean> {
  try {
    const res = await fetch(`/api/offline/download/${track.id}`);
    if (!res.ok) return false;
    usePlayerStore.getState().markDownloaded({ ...track, cached: true });
    return true;
  } catch {
    return false;
  }
}

export async function removeOffline(id: string): Promise<boolean> {
  try {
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
    if (!res.ok) throw new Error("cache check failed");
    const data: { results: Record<string, boolean> } = await res.json();
    for (const [id, cached] of Object.entries(data.results)) if (cached) done.add(id);
  }
  return done;
}

/**
 * While the setting is on, download every liked YouTube song that is not on
 * disk yet, one at a time. It never deletes anything.
 */
export function startAutoOffline(): () => void {
  let running = false;
  let again = false;
  let stopped = false;
  const failed = new Set<string>();

  const run = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const state = usePlayerStore.getState();
        if (!state.autoOfflineLikes || !navigator.onLine) break;
        const liked = state.favoriteTracks.filter(
          (t) => t.source === "youtube" && state.favorites.includes(t.id) && !failed.has(t.id)
        );
        if (!liked.length) break;
        const onDisk = await alreadyDownloaded(liked.map((t) => t.id));
        // Keep the title and artist of files that were saved earlier, so the
        // Downloaded list can still name them after they are unliked.
        for (const track of liked) {
          const { offlineTracks, markDownloaded } = usePlayerStore.getState();
          if (onDisk.has(track.id) && !offlineTracks[track.id]) {
            markDownloaded({ ...track, cached: true });
          }
        }
        const missing = liked.filter((t) => !onDisk.has(t.id));
        let saved = 0;
        for (const track of missing) {
          const now = usePlayerStore.getState();
          if (stopped || !now.autoOfflineLikes || !navigator.onLine) break;
          if (!now.favorites.includes(track.id)) continue;
          if (await downloadOffline(track)) saved += 1;
          else failed.add(track.id);
        }
        if (saved) {
          pushToast(`Saved ${saved} liked song${saved === 1 ? "" : "s"} for offline`, "success");
        }
      } while (again && !stopped);
    } catch {
      // The server is not reachable; the next change or reconnect retries.
    } finally {
      running = false;
    }
  };

  const unsubscribe = usePlayerStore.subscribe((state, prev) => {
    const switchedOn = state.autoOfflineLikes && !prev.autoOfflineLikes;
    if (switchedOn) failed.clear();
    if (switchedOn || (state.autoOfflineLikes && state.favorites !== prev.favorites)) {
      void run();
    }
  });
  const onOnline = () => {
    failed.clear();
    void run();
  };
  window.addEventListener("online", onOnline);
  const initial = window.setTimeout(run, 2000);

  return () => {
    stopped = true;
    unsubscribe();
    window.removeEventListener("online", onOnline);
    window.clearTimeout(initial);
  };
}

let activeJob = 0;

/** Stops after the song that is downloading now. */
export function cancelDownloadMany() {
  activeJob = 0;
  useUiStore.getState().setDownloadJob(null);
}

/** Download a whole list, one song at a time, with progress shown under `key`. */
export async function downloadMany(key: string, tracks: Track[]) {
  if (useUiStore.getState().downloadJob) {
    pushToast("Another download is still running.", "warn");
    return;
  }
  const saved = usePlayerStore.getState().offlineTracks;
  const todo = tracks.filter((t) => t.source === "youtube" && !saved[t.id]);
  if (!todo.length) {
    pushToast("Everything here is already downloaded.", "success");
    return;
  }
  const job = (activeJob = Date.now());
  let failed = 0;
  for (let done = 0; done < todo.length; done++) {
    useUiStore.getState().setDownloadJob({ key, done, total: todo.length, failed });
    if (!(await downloadOffline(todo[done]))) failed += 1;
    if (activeJob !== job) return; // cancelled
  }
  activeJob = 0;
  useUiStore.getState().setDownloadJob(null);
  const ok = todo.length - failed;
  pushToast(
    failed ? `Downloaded ${ok} songs, ${failed} failed.` : `Downloaded ${ok} song${ok === 1 ? "" : "s"}`,
    failed ? "warn" : "success"
  );
}
