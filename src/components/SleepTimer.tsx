// The sleep timer. It counts down on its own, so the queue beside it is not
// redrawn every second.
import { useEffect, useState } from "react";
import { Moon } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { pushToast } from "../utils/toast";
import { miniPillBtn } from "./miniPill";
import { useChapters } from "../chapters";
import { tr } from "../i18n";

export function SleepTimer() {
  const track = usePlayerStore((s) => s.tracks[s.currentIndex]);
  const chapters = useChapters(track);
  const sleepChapter = usePlayerStore((s) => s.sleepChapter !== null);
  const { sleepEndsAt, sleepAtTrackEnd, sleepSongsLeft, sleepAfterTrack, startSleepTimer, extendSleepTimer, clearSleepTimer } = usePlayerStore(
    useShallow((s) => ({
      sleepEndsAt: s.sleepEndsAt,
      sleepAtTrackEnd: s.sleepAtTrackEnd,
      sleepSongsLeft: s.sleepSongsLeft,
      sleepAfterTrack: s.sleepAfterTrack,
      startSleepTimer: s.startSleepTimer,
      extendSleepTimer: s.extendSleepTimer,
      clearSleepTimer: s.clearSleepTimer,
    }))
  );
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [own, setOwn] = useState("");
  const minutes = Math.round(Number(own));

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
        {sleepAtTrackEnd ? (sleepSongsLeft > 1 ? tr("(after {n} songs)", { n: sleepSongsLeft }) : tr("(end of song)")) : ""}
        {sleepChapter ? tr("(end of chapter)") : ""}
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
          className={`btn-glass ${sleepAtTrackEnd && sleepSongsLeft <= 1 ? "btn-glass-active" : ""}`}
          style={miniPillBtn}
        >
          {tr("End of song")}
        </button>
        {track && chapters.length > 1 && (
          <button
            onClick={() => {
              usePlayerStore.getState().sleepAfterChapter(track.id, chapters.map((c) => c.time));
              pushToast(tr("Pausing when this chapter ends"), "info");
            }}
            className={`btn-glass ${sleepChapter ? "btn-glass-active" : ""}`}
            style={miniPillBtn}
          >
            {tr("End of chapter")}
          </button>
        )}
        <button
          onClick={() => {
            sleepAfterTrack(3);
            pushToast(tr("Pausing after {n} songs", { n: 3 }), "info");
          }}
          className="btn-glass"
          style={miniPillBtn}
        >
          {tr("3 songs")}
        </button>
        <form
          style={{ display: "flex", gap: "6px" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (!(minutes >= 1 && minutes <= 600)) return;
            startSleepTimer(minutes);
            setOwn("");
            pushToast(tr("Sleep timer set for {m}m", { m: minutes }), "info");
          }}
        >
          <input
            type="number"
            min={1}
            max={600}
            inputMode="numeric"
            className="text-input"
            style={{ width: "70px", padding: "3px 8px", fontSize: "0.76rem" }}
            aria-label={tr("Your own number of minutes")}
            placeholder={tr("min")}
            value={own}
            onChange={(e) => setOwn(e.target.value)}
          />
          <button type="submit" className="btn-glass" style={miniPillBtn} disabled={!(minutes >= 1 && minutes <= 600)}>
            {tr("Start")}
          </button>
        </form>
        {sleepEndsAt && (
          <button onClick={() => extendSleepTimer(15)} className="btn-glass" style={miniPillBtn}>
            {tr("+15 min")}
          </button>
        )}
        {(sleepEndsAt || sleepAtTrackEnd || sleepChapter) && (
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
