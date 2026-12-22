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
