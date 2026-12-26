// Podcasts set to download themselves: the newest episodes of each are kept on
// the device, and the ones it saved are cleared away once heard to the end.
import { usePlayerStore, type Track } from "./store/player";
import { fetchFeeds, type Feed } from "./dailyDrive";
import { episodeTrack, loadProgress } from "./discover";
import { downloadOffline, removeOffline } from "./offline";
import { onMobileData } from "./dataSaver";
import { pushToast } from "./utils/toast";
import { trn } from "./i18n";

/** How many episodes of each show are kept. */
export const KEEP = 3;

/** How often new ones are looked for. */
const EVERY = 3 * 60 * 60 * 1000;

interface Have {
  offlineTracks: Record<string, unknown>;
  autoSaved: string[];
  notKept: string[];
}

/** What to save, and which of the ones saved this way to clear. */
export function plan(feeds: Feed[], have: Have, progress: Record<string, number>, playing?: string): { save: Track[]; remove: string[] } {
  const save: Track[] = [];
  const remove: string[] = [];
  for (const { show, episodes } of feeds) {
    const latest = [...episodes]
      .sort((a, b) => (Date.parse(b.date ?? "") || 0) - (Date.parse(a.date ?? "") || 0))
      .map((e) => episodeTrack(show, e))
      // -1 is heard to the end.
      .filter((t) => (progress[t.id] ?? 0) >= 0)
      .slice(0, KEEP);
    // One removed by hand stays removed.
    save.push(...latest.filter((t) => !have.offlineTracks[t.id] && !have.notKept.includes(t.id)));
    const newest = new Set(latest.map((t) => t.id));
    for (const id of have.autoSaved) {
      if (!id.startsWith(`pod-${show.id}-`) || id === playing) continue;
      const at = progress[id] ?? 0;
      // Heard to the end, or overtaken by newer ones before it was begun.
      if (at < 0 || (at === 0 && !newest.has(id))) remove.push(id);
    }
  }
  return { save, remove };
}

export function startAutoEpisodes(): () => void {
  let running = false;
  let again = false;
  let stopped = false;
  let looked = 0;
  const may = () => {
    const state = usePlayerStore.getState();
    return !stopped && state.autoEpisodes.length > 0 && !state.offlineOnly && navigator.onLine && !onMobileData();
  };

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
        looked = Date.now();
        const feeds = await fetchFeeds(usePlayerStore.getState().autoEpisodes);
        if (stopped) break;
        const state = usePlayerStore.getState();
        // Switched off while the feeds were on their way: leave that show be.
        const wanted = feeds.filter((f) => state.autoEpisodes.includes(f.show.id));
        const { save, remove } = plan(wanted, state, loadProgress(), state.tracks[state.currentIndex]?.id);
        for (const id of remove) {
          if (!usePlayerStore.getState().offlineTracks[id] || (await removeOffline(id))) usePlayerStore.getState().forgetAutoSaved(id);
        }
        let saved = 0;
        for (const track of save) {
          if (!may()) break;
          if (!(await downloadOffline(track))) continue;
          usePlayerStore.getState().noteAutoSaved(track.id);
          saved += 1;
        }
        if (saved) pushToast(trn(saved, "Downloaded {n} new episode", "Downloaded {n} new episodes"), "success");
      } while (again && !stopped);
    } catch {
      // Not reachable: the next look tries again.
    } finally {
      running = false;
    }
  };

  const unsubscribe = usePlayerStore.subscribe((state, before) => {
    if (state.autoEpisodes.length > before.autoEpisodes.length) void run();
  });
  const onOnline = () => void run();
  // A phone leaves the app asleep for days: look on coming back to it.
  const onShow = () => {
    if (document.visibilityState === "visible" && Date.now() - looked >= EVERY) void run();
  };
  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onShow);
  const link = (navigator as Navigator & { connection?: EventTarget }).connection;
  link?.addEventListener("change", onOnline);
  const first = window.setTimeout(run, 5000);
  const timer = window.setInterval(run, EVERY);

  return () => {
    stopped = true;
    unsubscribe();
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onShow);
    link?.removeEventListener("change", onOnline);
    window.clearTimeout(first);
    window.clearInterval(timer);
  };
}
