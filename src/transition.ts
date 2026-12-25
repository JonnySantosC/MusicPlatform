import { flushSync } from "react-dom";
import { IOS } from "./platform";

type Transition = { ready: Promise<void>; finished: Promise<void>; skipTransition: () => void };
type WithTransitions = { startViewTransition?: (update: () => void) => Transition };

/**
 * Whether the browser can cross-fade between two screens by itself. Not on
 * iPhones and iPads: their fade is a still picture with no blur in it, so every
 * frosted bar went clear for a moment on each tab. There screens change at once,
 * as in Apple's own apps.
 */
export const canCrossfade = () =>
  !IOS &&
  typeof document !== "undefined" &&
  Boolean((document as unknown as WithTransitions).startViewTransition) &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The screen change a cross-fade has not made yet. */
let pending: (() => void) | null = null;

/**
 * Makes a waiting screen change now. The browser makes it a frame or more after
 * it was asked for, so anything that reads which screen is showing (back, keys,
 * presses) calls this first.
 */
export function settle() {
  const run = pending;
  pending = null;
  run?.();
}

/**
 * A drag starts on the press itself, not on the click. Once the fade is gone,
 * give the press to what is under the pointer, if it is still held down. That
 * takes two frames: list rows draw their insides on the first.
 */
function handOnPress(press: PointerEvent) {
  let held = true;
  // Only one of the two ever comes: that one takes both away.
  const release = () => {
    held = false;
    window.removeEventListener("pointerup", release, true);
    window.removeEventListener("pointercancel", release, true);
  };
  window.addEventListener("pointerup", release, true);
  window.addEventListener("pointercancel", release, true);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!held) return;
      document.elementFromPoint(press.clientX, press.clientY)?.dispatchEvent(new PointerEvent("pointerdown", press));
    })
  );
}

/**
 * While a cross-fade runs, the browser sends every press to the page itself
 * instead of the button under it. End the fade and hand the press on.
 */
function keepPresses(transition: Transition) {
  const down = (press: PointerEvent) => {
    if (press.target !== document.documentElement || press.button !== 0) return;
    transition.skipTransition();
    settle();
    handOnPress(press);
    // The click that follows still lands on the page: move it to what is there now, in the same
    // turn, so that nothing can open under the pointer in between.
    window.addEventListener(
      "click",
      (click) => {
        if (click.target !== document.documentElement) return;
        click.stopImmediatePropagation();
        const { clientX, clientY } = click;
        const under = document.elementFromPoint(clientX, clientY);
        under?.closest<HTMLElement>("input, textarea, select")?.focus();
        under?.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, clientX, clientY }));
      },
      { once: true, capture: true }
    );
  };
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", settle, true);
  const done = () => {
    window.removeEventListener("pointerdown", down, true);
    // A newer fade may still be waiting for a key press to settle it.
    if (!pending) window.removeEventListener("keydown", settle, true);
  };
  transition.finished.then(done, done);
}

/** Longest the old picture may stay up while the browser gets the fade ready. */
const PATIENCE_MS = 600;

/**
 * The browser holds the old picture until the fade can start, and now and then
 * it does not start for seconds. Give up on the fade instead of freezing.
 */
function watch(transition: Transition) {
  const timer = setTimeout(() => {
    settle();
    transition.skipTransition();
  }, PATIENCE_MS);
  const started = () => clearTimeout(timer);
  transition.ready.then(started, started);
}

/**
 * Changes the screen with a cross-fade the browser draws on its own, so it
 * stays smooth while the new screen is still being built, and frosted glass
 * never switches off half way. Elsewhere the change is immediate.
 */
export function crossfade(update: () => void) {
  // Changes are made in the order they were asked for.
  settle();
  if (!canCrossfade() || document.visibilityState === "hidden") return update();
  pending = () => flushSync(update);
  let transition: Transition;
  try {
    transition = (document as unknown as Required<WithTransitions>).startViewTransition(settle);
  } catch {
    settle(); // no fade, but the screen still changes
    return;
  }
  // Also handles "ready" being refused, such as when the window is resized: the screen still changes.
  watch(transition);
  keepPresses(transition);
}
