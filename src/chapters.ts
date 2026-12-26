// The parts of a long video, a mix or a podcast episode, for jumping about in
// it. Asked for once, and remembered for when there is no signal.
import { useEffect, useMemo } from "react";
import { create } from "zustand";
import { usePlayerStore, type Track } from "./store/player";
import { songAudioOf } from "./songAudio";
import { fetchWithin } from "./utils/apiFetch";

export interface Chapter {
  time: number;
  title: string;
}

/** A video this long may well be a mix or a whole album. */
export const LONG = 8 * 60;

/** Where the chapters of a song or episode are asked for, or null when there are none to ask for. */
export function chaptersAddress(track: Track | undefined, duration: number): string | null {
  if (!track) return null;
  if (track.source === "podcast") {
    const asked = /^\/api\/discover\/podcast\/play\?id=([\w-]+)&guid=([^&]+)/.exec(track.audioUrl);
    return asked ? `/api/discover/podcast/chapters?id=${asked[1]}&guid=${asked[2]}` : null;
  }
  if (track.source !== "youtube" || Math.max(duration, track.duration ?? 0) < LONG) return null;
  // Whatever is heard: a song's own audio may stand in for its video.
  const video = songAudioOf(track) ?? (/^[\w-]{11}$/.test(track.id) ? track.id : null);
  return video ? `/api/chapters/${video}` : null;
}

/** The chapter being heard at `time`, or -1 before the first one. */
export function chapterAt(chapters: Chapter[], time: number): number {
  let at = -1;
  // A jump to a chapter lands on it, not a hair before it.
  while (at + 1 < chapters.length && chapters[at + 1].time <= time + 0.25) at++;
  return at;
}

const KEPT = "monkey-chapters";
const MOST_KEPT = 100;
const DAY = 86_400_000;

type Kept = Record<string, { at: number; list: Chapter[] }>;

const usable = (list: unknown): Chapter[] =>
  Array.isArray(list)
    ? list.filter((c): c is Chapter => typeof c?.title === "string" && typeof c?.time === "number" && Number.isFinite(c.time))
    : [];

function kept(): Kept {
  try {
    return JSON.parse(window.localStorage.getItem(KEPT) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

function keep(address: string, list: Chapter[]) {
  try {
    const all = kept();
    delete all[address];
    all[address] = { at: Date.now(), list };
    window.localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(Object.entries(all).slice(-MOST_KEPT))));
  } catch {
    // Full: they are asked for again next time.
  }
}

export const useChapterStore = create<{ by: Record<string, Chapter[]> }>(() => ({ by: {} }));
const show = (address: string, list: Chapter[]) => useChapterStore.setState((s) => ({ by: { ...s.by, [address]: list } }));
const asking = new Map<string, Promise<void>>();

/** Makes the chapters at this address known: from what was kept, else the server. */
export function loadChapters(address: string, offline = false): Promise<void> {
  const saved = kept()[address];
  if (saved) show(address, usable(saved.list));
  // "None" is asked about again after a day: a publisher may add them.
  if (offline || (saved && Date.now() - saved.at < (saved.list.length ? 30 : 1) * DAY)) return Promise.resolve();
  let job = asking.get(address);
  if (!job) {
    job = (async () => {
      try {
        const res = await fetchWithin(60_000, address);
        if (!res.ok) return;
        const list = usable((await res.json())?.chapters);
        keep(address, list);
        show(address, list);
      } catch {
        // Not reachable: asked again another time.
      } finally {
        asking.delete(address);
      }
    })();
    asking.set(address, job);
  }
  return job;
}

/** The chapters of this track, once they are known. */
export function useChapters(track: Track | undefined): Chapter[] {
  // The player knows the true length of what it is playing; the track may not.
  const duration = usePlayerStore((s) => (track && s.tracks[s.currentIndex]?.id === track.id ? s.duration : 0));
  const offline = usePlayerStore((s) => s.offlineOnly);
  const address = chaptersAddress(track, duration);
  const list = useChapterStore((s) => (address ? s.by[address] : undefined));
  useEffect(() => {
    if (address) void loadChapters(address, offline);
  }, [address, offline]);
  // Nothing past the end: a list made for a longer cut would jump nowhere.
  return useMemo(() => (list ?? []).filter((c) => !duration || c.time < duration), [list, duration]);
}
