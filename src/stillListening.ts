// Tells the computer that a phone is still playing, so it does not go to sleep
// and leave the next song unreachable (see server/awake.mjs). The computer
// itself need not be told: it does not count its own window.
import { usePlayerStore } from "./store/player";
import { isAndroidApp } from "./android";

const EVERY = 4 * 60_000;
let last = -Infinity;

export function stillListening(now = Date.now()) {
  // The Android app has no computer behind it, and Offline Only uses no data.
  if (now - last < EVERY || isAndroidApp() || usePlayerStore.getState().offlineOnly) return;
  last = now;
  void fetch("/api/awake", { method: "POST", keepalive: true }).catch(() => {});
}
