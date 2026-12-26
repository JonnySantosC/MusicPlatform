// A wake-up alarm: at the set time the music fades in. Monkey Music must stay open.
import { usePlayerStore } from "./store/player";
import { isSpoken } from "./spoken";
import { useUiStore } from "./store/ui";
import { audioEngine } from "./audio/audioEngine";
import { playFlow } from "./flow";
import { pushToast } from "./utils/toast";
import { nextAt } from "./picking";
import { isBlocked } from "./store/blocking";
import { shuffled } from "./utils/list";
import { tr } from "./i18n";
import { scoped } from "./profiles";

const KEY = "monkey-alarm";
const LIST_KEY = scoped("monkey-alarm-list");
let timer: number | null = null;

/** The playlist chosen to wake up to, or "" for whatever is queued. */
export function alarmList(): string {
  try {
    return window.localStorage.getItem(LIST_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setAlarmList(id: string) {
  try {
    if (id) window.localStorage.setItem(LIST_KEY, id);
    else window.localStorage.removeItem(LIST_KEY);
  } catch {
    // storage full: the queue wakes you instead
  }
}

/** How long a browser is given to start the sound, or to refuse to. */
const SETTLE = 2000;

/** Forgets the alarm that has rung, but not one set since. */
function done(rang: string | null) {
  if (window.localStorage.getItem(KEY) === rang) window.localStorage.removeItem(KEY);
}

/** Starts the music on the next press anywhere, which is what the browser wants. */
let onPress: (() => void) | null = null;
function stopWaiting() {
  if (!onPress) return;
  window.removeEventListener("click", onPress);
  window.removeEventListener("keydown", onPress);
  onPress = null;
}

function ringOnPress(rang: string | null) {
  stopWaiting();
  onPress = () => {
    stopWaiting();
    void audioEngine.unlock();
    audioEngine.fadeIn(30);
    // Pressing play itself has started it already.
    if (usePlayerStore.getState().tracks.length) usePlayerStore.getState().setIsPlaying(true);
    done(rang);
  };
  window.addEventListener("click", onPress);
  window.addEventListener("keydown", onPress);
  pushToast(tr("Your alarm is ringing. Tap anywhere to start the music."), "warn");
}

/** With nothing queued and no signal, your own downloads still wake you. */
function playSaved() {
  const state = usePlayerStore.getState();
  const saved = Object.values(state.offlineTracks).filter((t) => !isSpoken(t));
  const songs = [...saved, ...state.localTracks].filter((t) => !isBlocked(t, state));
  if (songs.length) state.replaceQueueAndPlay(shuffled(songs), 0);
}

async function ring() {
  const at = Date.now();
  const rang = window.localStorage.getItem(KEY);
  useUiStore.getState().setAlarm(null);
  // A muted alarm would not wake anyone.
  if (!usePlayerStore.getState().volume) usePlayerStore.getState().setVolume(0.8);
  // After a reload a browser may hold sound until a tap: that must not hold up the alarm.
  await Promise.race([audioEngine.unlock().catch(() => {}), new Promise((next) => window.setTimeout(next, 1000))]);
  // Rise gently over half a minute.
  audioEngine.fadeIn(30);
  // The quiz and Samples keep the player quiet: an alarm must not be kept quiet.
  useUiStore.getState().setGameOpen(false);
  useUiStore.getState().setSamplesOpen(false);
  const state = usePlayerStore.getState();
  const chosen = state.playlists.find((p) => p.id === alarmList())?.tracks.filter((t) => !isBlocked(t, state));
  // A playlist that was deleted or emptied falls back to the queue.
  if (chosen?.length) state.replaceQueueAndPlay(chosen, 0, true);
  else if (state.tracks.length) state.setIsPlaying(true);
  else {
    await playFlow();
    if (!usePlayerStore.getState().tracks.length) playSaved();
  }
  // Kept until sound is really coming out, so a reload does not lose the alarm.
  await new Promise((next) => window.setTimeout(next, SETTLE));
  if (audioEngine.heldBack(at)) ringOnPress(rang);
  else {
    done(rang);
    pushToast(tr("Good morning! Your alarm is playing."), "success");
  }
}

/** How late a missed alarm still rings. */
const LATE = 60 * 60 * 1000;
const justMissed = (at: number) => Date.now() >= at && Date.now() - at < LATE;

/** A computer that slept through the time rings as soon as you are back. */
function catchUp() {
  const at = Number(window.localStorage.getItem(KEY));
  if (timer !== null && at && justMissed(at)) {
    window.clearTimeout(timer);
    timer = null;
    void ring();
  }
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", catchUp);

function arm(at: number) {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    timer = null;
    void ring();
  }, Math.max(0, at - Date.now()));
  useUiStore.getState().setAlarm(at);
}

export function setAlarm(time: string) {
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  void audioEngine.unlock(); // the click allows sound later
  stopWaiting();
  const at = nextAt(time, Date.now());
  try {
    window.localStorage.setItem(KEY, String(at));
  } catch {
    pushToast(tr("Storage is full: the alarm will be lost if you reload."), "warn");
  }
  arm(at);
}

export function cancelAlarm() {
  stopWaiting();
  if (timer !== null) window.clearTimeout(timer);
  timer = null;
  window.localStorage.removeItem(KEY);
  useUiStore.getState().setAlarm(null);
}

/** Picks an alarm set before a reload back up. */
export function restoreAlarm() {
  const at = Number(window.localStorage.getItem(KEY));
  if (at > Date.now()) arm(at);
  // Missed while the page was reloading: ring now, as after a sleep.
  else if (at && justMissed(at)) void ring();
  else window.localStorage.removeItem(KEY);
}
