// iPhone and iPad have no right-click, and Safari does not send one for a long
// press as other phones do. This sends it, on songs.

import { tick } from "./utils/haptic";

const HOLD_MS = 450;
const SLACK = 10;

export function startLongPress() {
  let timer: number | null = null;
  let from = { x: 0, y: 0 };
  let opened = 0;

  const stop = () => {
    if (timer !== null) window.clearTimeout(timer);
    timer = null;
  };

  const start = (e: TouchEvent) => {
    stop();
    opened = 0;
    const target = e.target as Element;
    const song = target.closest("[data-song-menu]");
    if (e.touches.length !== 1 || !song) return;
    // The row's own buttons do their own thing. The artist's name is not one
    // of those: it sits where a thumb naturally holds.
    const control = target.closest("button, input, select, a");
    if (control && control !== song && song.contains(control) && !control.matches(".artist-link")) return;
    from = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    timer = window.setTimeout(() => {
      timer = null;
      opened = Date.now();
      tick();
      target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: from.x, clientY: from.y }));
    }, HOLD_MS);
  };

  const move = (e: TouchEvent) => {
    const finger = e.touches[0];
    if (finger && Math.hypot(finger.clientX - from.x, finger.clientY - from.y) > SLACK) stop();
  };

  const end = (e: TouchEvent) => {
    stop();
    // Lifting the finger must not also play the song or close the menu.
    if (opened) e.preventDefault();
  };

  document.addEventListener("touchstart", start, { passive: true });
  document.addEventListener("touchmove", move, { passive: true });
  document.addEventListener("touchend", end, { passive: false });
  document.addEventListener("touchcancel", stop, { passive: true });
  return () => {
    stop();
    document.removeEventListener("touchstart", start);
    document.removeEventListener("touchmove", move);
    document.removeEventListener("touchend", end);
    document.removeEventListener("touchcancel", stop);
  };
}
