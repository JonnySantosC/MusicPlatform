// Songs kept in this device's own storage, so that they play with the computer
// off: an iPhone (or any device) that opens Monkey Music over its https address.
// The computer fetches a song, this takes a copy, and the service worker hands
// that copy to the player. Android has no need: it saves on the phone already.
import { useSyncExternalStore } from "react";
import { isSpoken } from "./spoken";
import { songAddress, usePlayerStore, type Track } from "./store/player";
import { songAudioOf } from "./songAudio";
import { onMobileData } from "./dataSaver";
import { computerAway, setHeldCheck, setLacksCheck } from "./computerAway";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

/** Kept apart from the app's own files, which each new version replaces. */
export const PHONE_CACHE = "monkey-phone";
const AUDIO = "/phone/audio/";

const HERE = new Set(["localhost", "127.0.0.1", "[::1]", "tauri.localhost"]);

let decided: boolean | null = null;
/** Whether downloads are also kept on this device itself. */
export function keepsPhoneCopies(): boolean {
  decided ??=
    typeof window !== "undefined" &&
    window.isSecureContext &&
    "caches" in window &&
    "serviceWorker" in navigator &&
    // The Android app.
    !window.MonkeyAndroid &&
    window.location.protocol !== "tauri:" &&
    !HERE.has(window.location.hostname);
  return decided;
}

interface PhoneState {
  /** Each song kept here, and the room it takes. */
  songs: ReadonlyMap<string, number>;
  /** While copies are being taken. */
  copying: { done: number; total: number } | null;
}

let state: PhoneState = { songs: new Map(), copying: null };
const listeners = new Set<() => void>();

function update(next: Partial<PhoneState>) {
  state = { ...state, ...next };
  listeners.forEach((changed) => changed());
}

const subscribe = (changed: () => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};

export const usePhone = () => useSyncExternalStore(subscribe, () => state, () => state);
export const onPhone = (id: string) => state.songs.has(id);
export const phoneSize = (id: string) => state.songs.get(id) ?? 0;
setHeldCheck(onPhone);

/** True once what is kept here has been read. */
let listRead = false;
setLacksCheck((id) => listRead && keepsPhoneCopies() && !state.songs.has(id));

function note(id: string, bytes: number | null) {
  const songs = new Map(state.songs);
  if (bytes === null) songs.delete(id);
  else songs.set(id, bytes);
  update({ songs });
}

const audioKey = (id: string) => AUDIO + encodeURIComponent(id);
const coverKey = (id: string) => `/api/cover/${encodeURIComponent(id)}`;

/** The address the words are asked at, whatever length the player has for the song. */
const wordsKey = (track: Track) => `/api/lyrics?${new URLSearchParams({ title: track.title, artist: track.artist })}`;
const captionsKey = (id: string) => `/api/lyrics/captions?id=${encodeURIComponent(id)}`;

/** The song each copy was made from, to notice one that has since been swapped. */
const madeFrom = new Map<string, string>();

let loaded: Promise<void> | null = null;
/** Reads what is already kept. */
export function loadPhoneList(): Promise<void> {
  loaded ??= (async () => {
    const cache = await caches.open(PHONE_CACHE);
    const songs = new Map<string, number>();
    for (const request of await cache.keys()) {
      const path = new URL(request.url).pathname;
      if (!path.startsWith(AUDIO)) continue;
      const saved = await cache.match(request);
      if (!saved) continue;
      const id = decodeURIComponent(path.slice(AUDIO.length));
      songs.set(id, Number(saved.headers.get("x-bytes")) || 0);
      madeFrom.set(id, saved.headers.get("x-from") ?? "");
    }
    update({ songs });
    listRead = true;
  })().catch(() => {
    loaded = null;
  });
  return loaded;
}

const wanted = (id: string) => Boolean(usePlayerStore.getState().offlineTracks[id]);

/** True once the answer is stored. */
async function store(cache: Cache, key: string, url: string): Promise<Response | null> {
  try {
    const res = await fetch(url);
    if (res.status !== 200) return null;
    const copy = res.clone();
    await cache.put(key, res);
    return copy;
  } catch {
    return null;
  }
}

/** The cover and the words: nice to have, so never a reason to fail. */
async function keepExtras(cache: Cache, track: Track) {
  await store(cache, coverKey(track.id), coverKey(track.id));
  if (isSpoken(track)) return;
  const asked = new URLSearchParams({ title: track.title, artist: track.artist, duration: String(Math.round(track.duration || 0)) });
  const found = await store(cache, wordsKey(track), `/api/lyrics?${asked}`);
  const words = await found?.json().catch(() => null);
  if (!words?.exact) await store(cache, captionsKey(track.id), captionsKey(track.id));
}

class NoRoom extends Error {}

async function copy(track: Track): Promise<boolean> {
  await loadPhoneList();
  const from = songAudioOf(track) ?? "";
  if (state.songs.has(track.id) && madeFrom.get(track.id) === from) return true;
  const cache = await caches.open(PHONE_CACHE);
  // "fresh": from the computer, not the older copy kept here (a video, before
  // its song took its place). That one stays until the new one is stored.
  const address = songAddress(track.audioUrl);
  const res = await fetch(`${address}${address.includes("?") ? "&" : "?"}fresh=1`, { cache: "no-store" });
  if (res.status !== 200) return false;
  const told = Number(res.headers.get("content-length") ?? 0);
  const blob = await res.blob();
  // Half a song must never be kept as the whole of it.
  if (!blob.size || (told && blob.size !== told)) return false;
  if (!wanted(track.id)) return false;
  try {
    await cache.put(
      audioKey(track.id),
      new Response(blob, {
        headers: {
          "Content-Type": res.headers.get("content-type") ?? "audio/mp4",
          "x-bytes": String(blob.size),
          "x-from": from,
          "x-saved": String(Date.now()),
        },
      })
    );
  } catch (err) {
    if ((err as { name?: string })?.name === "QuotaExceededError") throw new NoRoom();
    throw err;
  }
  madeFrom.set(track.id, from);
  note(track.id, blob.size);
  await keepExtras(cache, track);
  return true;
}

const underWay = new Map<string, Promise<boolean>>();
let saidNoRoom = false;
let askedToStay = false;

/** Takes this device's own copy of a downloaded song. */
export function keepOnPhone(track: Track): Promise<boolean> {
  let job = underWay.get(track.id);
  if (!job) {
    // Ask the system not to clear it away when it tidies up.
    if (!askedToStay) {
      askedToStay = true;
      void navigator.storage?.persist?.().catch(() => false);
    }
    job = copy(track)
      .catch((err: unknown) => {
        if (err instanceof NoRoom && !saidNoRoom) {
          saidNoRoom = true;
          pushToast(tr("This device is out of space, so some songs are not on it."), "warn");
        }
        return false;
      })
      .finally(() => underWay.delete(track.id));
    underWay.set(track.id, job);
  }
  return job;
}

export async function dropFromPhone(track: { id: string; title?: string; artist?: string }) {
  if (!keepsPhoneCopies()) return;
  await loadPhoneList();
  await underWay.get(track.id);
  const cache = await caches.open(PHONE_CACHE);
  await Promise.all(
    [audioKey(track.id), coverKey(track.id), captionsKey(track.id)].map((key) => cache.delete(key))
  );
  if (track.title !== undefined) await cache.delete(wordsKey(track as Track));
  madeFrom.delete(track.id);
  note(track.id, null);
  saidNoRoom = false;
}

let syncing = false;
let again = false;

/** Downloads not yet on this device: after the app was closed, or one that failed. */
export async function syncPhone() {
  if (!keepsPhoneCopies()) return;
  if (syncing) {
    again = true;
    return;
  }
  syncing = true;
  try {
    do {
      again = false;
      await loadPhoneList();
      const missing = Object.values(usePlayerStore.getState().offlineTracks).filter(
        (t) => !state.songs.has(t.id) || madeFrom.get(t.id) !== (songAudioOf(t) ?? "")
      );
      for (let done = 0; done < missing.length; done++) {
        // On mobile data only what is asked for by hand is fetched. (An iPhone
        // does not say which it is on.)
        if (computerAway() || !navigator.onLine || onMobileData() || saidNoRoom) break;
        update({ copying: { done, total: missing.length } });
        if (wanted(missing[done].id)) await keepOnPhone(missing[done]);
      }
      update({ copying: null });
    } while (again);
  } finally {
    syncing = false;
    update({ copying: null });
  }
}

/** Keeps this device's copies level with its downloads. */
export function startPhoneSync(): () => void {
  if (!keepsPhoneCopies()) return () => {};
  let timer = 0;
  const soon = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void syncPhone(), 2000);
  };
  const shown = () => document.visibilityState === "visible" && soon();
  const unsubscribe = usePlayerStore.subscribe((now, before) => {
    if (now.offlineTracks !== before.offlineTracks) soon();
  });
  void loadPhoneList();
  soon();
  window.addEventListener("online", soon);
  document.addEventListener("visibilitychange", shown);
  return () => {
    window.clearTimeout(timer);
    unsubscribe();
    window.removeEventListener("online", soon);
    document.removeEventListener("visibilitychange", shown);
  };
}
