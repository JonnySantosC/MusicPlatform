// The time now, moved on while a screen stays open, so "Today" and "the last
// 30 days" do not stay where they were when it was first drawn.
import { useEffect, useState } from "react";

export function useNow(every = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const id = window.setInterval(tick, every);
    // Timers sleep with a hidden page.
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [every]);
  return now;
}
