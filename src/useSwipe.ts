// Swipe sideways on touch screens: left for the next song, right to go back.
import { useRef } from "react";
import { usePlayerStore } from "./store/player";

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
  return {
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
