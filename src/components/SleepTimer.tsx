// The sleep timer. It counts down on its own, so the queue beside it is not
// redrawn every second.
import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { pushToast } from "../utils/toast";
import { miniPillBtn } from "./miniPill";
import { tr } from "../i18n";

export function SleepTimer() {
  const { sleepEndsAt, sleepAtTrackEnd, sleepAfterTrack, startSleepTimer, clearSleepTimer } = usePlayerStore(
    useShallow((s) => ({
      sleepEndsAt: s.sleepEndsAt,
      sleepAtTrackEnd: s.sleepAtTrackEnd,
      sleepAfterTrack: s.sleepAfterTrack,
      startSleepTimer: s.startSleepTimer,
      clearSleepTimer: s.clearSleepTimer,
    }))
  );
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!sleepEndsAt) return;
    const tick = () => setNowTick(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [sleepEndsAt]);

  const remainingMinutes = sleepEndsAt
    ? Math.max(0, Math.ceil((sleepEndsAt - nowTick) / 60000))
    : null;

  return (
    <div
      style={{
        padding: "10px 12px",
        borderRadius: "12px",
        background: "rgba(255,255,255,0.06)",
        border: "1px solid rgba(255,255,255,0.10)",
        fontSize: "0.78rem",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "6px",
          marginBottom: "8px",
        }}
      >
        <Moon size={14} /> {tr("Sleep Timer")}{" "}
        {remainingMinutes !== null ? tr("({remainingMinutes}m left)", { remainingMinutes }) : ""}
        {sleepAtTrackEnd ? tr("(end of song)") : ""}
      </div>
      <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
        {[15, 30, 60].map((m) => (
          <button
            key={m}
            onClick={() => {
              startSleepTimer(m);
              pushToast(tr("Sleep timer set for {m}m", { m }), "info");
            }}
            className="btn-glass"
            style={miniPillBtn}
          >
            {m}m
          </button>
        ))}
        <button
          onClick={() => {
            sleepAfterTrack();
            pushToast(tr("Pausing when this song ends"), "info");
          }}
          className={`btn-glass ${sleepAtTrackEnd ? "btn-glass-active" : ""}`}
          style={miniPillBtn}
        >
          {tr("End of song")}
        </button>
        {(sleepEndsAt || sleepAtTrackEnd) && (
          <button
            onClick={clearSleepTimer}
            className="btn-glass"
            style={{
              ...miniPillBtn,
              color: "#ff9aab",
              borderColor: "rgba(255, 120, 140, 0.55)",
              background: "rgba(255, 80, 100, 0.26)",
            }}
          >
            {tr("Off")}
          </button>
        )}
      </div>
    </div>
  );
}
