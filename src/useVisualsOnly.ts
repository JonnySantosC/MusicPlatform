// "Visuals Only": the whole screen for the animation. V turns it on and off,
// Escape leaves it, and the browser's own full screen comes and goes with it.
import { useEffect, useState } from "react";

export function useVisualsOnly(available: boolean) {
  const [wanted, setOn] = useState(false);
  const on = wanted && available;

  useEffect(() => {
    if (!available) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.ctrlKey || e.metaKey || e.altKey) return;
      // A held key must not flicker, and a window on top keeps its keys.
      if (e.repeat || document.querySelector('[aria-modal="true"]')) return;
      if (e.key.toLowerCase() === "v") setOn((value) => !value);
      else if (e.key === "Escape") setOn(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [available]);

  useEffect(() => {
    if (!on) return;
    let entered = false;
    // Leaving the browser's full screen (Escape, F11) also brings the player back.
    const onChange = () => {
      if (document.fullscreenElement) entered = true;
      else if (entered) setOn(false);
    };
    document.addEventListener("fullscreenchange", onChange);
    // Not every phone allows this; the view works without it.
    if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => {});
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      if (entered && document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
    };
  }, [on]);

  return [on, setOn] as const;
}
