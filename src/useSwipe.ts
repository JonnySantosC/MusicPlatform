// Swipe sideways on touch screens: left for the next song, right to go back.
import { useCallback, useRef } from "react";
import { usePlayerStore } from "./store/player";
import { tick } from "./utils/haptic";

export function useSongSwipe() {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "touch") start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const dx = e.clientX - from.x;
      if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.5) return;
      tick();
      if (dx < 0) usePlayerStore.getState().nextTrack();
      else usePlayerStore.getState().prevTrack();
    },
    onPointerCancel: () => {
      start.current = null;
    },
    style: { touchAction: "pan-y" as const },
  };
}

/** May a swipe starting here close the screen, or is it someone scrolling or sliding? */
function atRest(target: Element, inside: Element): boolean {
  if (target.closest('input, select, textarea, [data-keeps-swipes]')) return false;
  for (let el: Element | null = target; el && el !== inside.parentElement; el = el.parentElement) {
    if (el.scrollTop > 0) return false;
  }
  return true;
}

/**
 * Swipe down on touch screens. Touch events rather than pointer events: the
 * browser cancels a pointer as soon as it treats the drag as scrolling.
 */
export function useSwipeDown(onDown: () => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  // The drag that will close the screen must not also pull it along: an iPhone
  // bounces the screen and snaps it back before it can fade. Only a listener
  // that is allowed to cancel the touch can stop that.
  const ref = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    const hold = (e: TouchEvent) => {
      const from = start.current;
      if (!from || e.touches.length !== 1 || !e.cancelable) return;
      const dy = e.touches[0].clientY - from.y;
      if (dy >= 0 && dy >= Math.abs(e.touches[0].clientX - from.x)) e.preventDefault();
    };
    el.addEventListener("touchmove", hold, { passive: false });
    return () => el.removeEventListener("touchmove", hold);
  }, []);
  return {
    ref,
    onTouchStart: (e: React.TouchEvent) => {
      const touch = e.touches[0];
      start.current =
        e.touches.length === 1 && atRest(e.target as Element, e.currentTarget)
          ? { x: touch.clientX, y: touch.clientY }
          : null;
    },
    onTouchEnd: (e: React.TouchEvent) => {
      const from = start.current;
      start.current = null;
      if (!from) return;
      const dy = e.changedTouches[0].clientY - from.y;
      if (dy > 110 && dy > Math.abs(e.changedTouches[0].clientX - from.x) * 2) onDown();
    },
    onTouchCancel: () => {
      start.current = null;
    },
  };
}

/**
 * Swipe the player up to open it, with the bar following the finger a little.
 * Moved with "translate", which leaves the bar's own animations alone.
 */
export function useSwipeUp(onUp: () => void, off: boolean) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const put = (el: HTMLElement, by: number) => (el.style.translate = by ? `0 ${by}px` : "");
  return {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      const touch = e.touches[0];
      const slider = (e.target as Element).closest("input");
      start.current = !off && e.touches.length === 1 && !slider ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      if (!start.current) return;
      const dy = e.touches[0].clientY - start.current.y;
      put(e.currentTarget, dy < 0 ? Math.max(-28, dy * 0.4) : 0);
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      const from = start.current;
      start.current = null;
      put(e.currentTarget, 0);
      if (!from) return;
      const dy = e.changedTouches[0].clientY - from.y;
      if (dy < -44 && -dy > Math.abs(e.changedTouches[0].clientX - from.x) * 1.2) onUp();
    },
    onTouchCancel: (e: React.TouchEvent<HTMLElement>) => {
      start.current = null;
      put(e.currentTarget, 0);
    },
  };
}
