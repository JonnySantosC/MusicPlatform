// A wake-up alarm: at the set time the music fades in. Aura must stay open.
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";
import { audioEngine } from "./audio/audioEngine";
import { playFlow } from "./flow";
import { pushToast } from "./utils/toast";
import { nextAt } from "./picking";

const KEY = "aura-alarm";
let timer: number | null = null;

async function ring() {
  window.localStorage.removeItem(KEY);
  useUiStore.getState().setAlarm(null);
  const target = usePlayerStore.getState().volume || 0.8;
  usePlayerStore.getState().setVolume(0.05);
  await audioEngine.unlock();
  if (usePlayerStore.getState().tracks.length) usePlayerStore.getState().setIsPlaying(true);
  else await playFlow();
  // Rise gently over half a minute.
  for (let step = 1; step <= 30; step++) {
    window.setTimeout(() => usePlayerStore.getState().setVolume(Math.min(1, 0.05 + ((target - 0.05) * step) / 30)), step * 1000);
  }
  pushToast("Good morning! Your alarm is playing.", "success");
}

function arm(at: number) {
  if (timer !== null) window.clearTimeout(timer);
  timer = window.setTimeout(() => void ring(), Math.max(0, at - Date.now()));
  useUiStore.getState().setAlarm(at);
}

export function setAlarm(time: string) {
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  void audioEngine.unlock(); // the click allows sound later
  const at = nextAt(time, Date.now());
  window.localStorage.setItem(KEY, String(at));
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
  else window.localStorage.removeItem(KEY);
}
