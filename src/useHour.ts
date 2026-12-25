import { useEffect, useState } from "react";

/** The time, moved on when the hour changes: an app left open says the right greeting. */
export function useHour() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const look = () =>
      setNow((before) => {
        const time = new Date();
        return time.getHours() === before.getHours() && time.toDateString() === before.toDateString() ? before : time;
      });
    const timer = window.setInterval(look, 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return now;
}
