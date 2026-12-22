import { useEffect, type RefObject } from "react";

/**
 * Escape still closes a window after the keyboard focus has wandered out of it
 * (a button that was disabled, or a click on the background).
 */
export function useLostEscape(panel: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !panel.current?.contains(e.target as Node)) close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [panel, close]);
}
