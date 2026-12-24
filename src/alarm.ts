// A wake-up alarm: at the set time the music fades in. Monkey Music must stay open.
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";
import { audioEngine } from "./audio/audioEngine";
import { playFlow } from "./flow";
import { pushToast } from "./utils/toast";
import { nextAt } from "./picking";
import { tr } from "./i18n";

const KEY = "monkey-alarm";
let timer: number | null = null;

async function ring() {
  window.localStorage.removeItem(KEY);
  useUiStore.getState().setAlarm(null);
  // A muted alarm would not wake anyone.
  if (!usePlayerStore.getState().volume) usePlayerStore.getState().setVolume(0.8);
  // After a reload a browser may hold sound until a tap: that must not hold up the alarm.
  await Promise.race([audioEngine.unlock().catch(() => {}), new Promise((done) => window.setTimeout(done, 1000))]);
  // Rise gently over half a minute.
  audioEngine.fadeIn(30);
  // The quiz and Samples keep the player quiet: an alarm must not be kept quiet.
  useUiStore.getState().setGameOpen(false);
  useUiStore.getState().setSamplesOpen(false);
  if (usePlayerStore.getState().tracks.length) usePlayerStore.getState().setIsPlaying(true);
  else await playFlow();
  pushToast(tr("Good morning! Your alarm is playing."), "success");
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
  const at = nextAt(time, Date.now());
  try {
    window.localStorage.setItem(KEY, String(at));
  } catch {
    pushToast(tr("Storage is full: the alarm will be lost if you reload."), "warn");
  }
  arm(at);
}

export function cancelAlarm() {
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
