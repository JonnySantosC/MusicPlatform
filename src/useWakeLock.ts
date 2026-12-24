// Keeps the screen on while something needs to be seen (full screen, car mode).
import { useEffect } from "react";

type Sentinel = { release: () => Promise<void>; released: boolean };

/** The phone app has one switch for this, so count who is asking. */
let holders = 0;

export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;

    const android = window.MonkeyAndroid;
    if (android?.keepAwake) {
      if (holders++ === 0) android.keepAwake(true);
      return () => {
        if (--holders === 0) android.keepAwake?.(false);
      };
    }

    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<Sentinel> } };
    if (!nav.wakeLock) return;
    let sentinel: Sentinel | null = null;
    let cancelled = false;

    const request = () => {
      try {
        nav.wakeLock!.request("screen").then((s) => {
          if (cancelled) void s.release().catch(() => {});
          else sentinel = s;
        }).catch(() => {});
      } catch {}
    };
    // The browser drops the lock whenever the tab is hidden.
    const onVisibility = () => {
      if (document.visibilityState === "visible" && (!sentinel || sentinel.released)) request();
    };

    request();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel && !sentinel.released) void sentinel.release().catch(() => {});
    };
  }, [active]);
}
