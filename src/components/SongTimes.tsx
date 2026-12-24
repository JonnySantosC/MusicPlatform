// Where a song starts and stops for you, set once and kept.
import { useState } from "react";
import { Timer } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore, type Track } from "../store/player";
import { cleanTrim, parseTime } from "../trim";
import { formatTime } from "../utils/time";
import { pushToast } from "../utils/toast";
import { Modal } from "./Modal";
import { tr } from "../i18n";

export function SongTimes() {
  const track = useUiStore((s) => s.timesFor);
  return track && <Times key={track.id} track={track} />;
}

function Times({ track }: { track: Track }) {
  const saved = usePlayerStore((s) => s.songTrims[track.id]);
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id === track.id);
  const [start, setStart] = useState(saved?.start ? formatTime(saved.start) : "");
  const [end, setEnd] = useState(saved?.end ? formatTime(saved.end) : "");
  const close = () => useUiStore.getState().setTimesFor(null);
  const now = () => formatTime(usePlayerStore.getState().progress);

  function save(e: React.SyntheticEvent) {
    e.preventDefault();
    const from = parseTime(start);
    const to = parseTime(end);
    if (from === undefined || to === undefined) {
      pushToast(tr("Write a time like 1:05."), "warn");
      return;
    }
    const trim = cleanTrim(from, to);
    if (to !== null && trim?.end === undefined) {
      pushToast(tr("The stop time must be after the start time."), "warn");
      return;
    }
    usePlayerStore.getState().setSongTrim(track.id, trim);
    pushToast(trim ? tr("Saved for this song") : tr("This song plays whole again"), "success");
    close();
  }

  const field = (label: string, value: string, change: (next: string) => void, placeholder: string) => (
    <div className="times-row">
      <label>
        <span>{label}</span>
        <input className="text-input" inputMode="numeric" value={value} placeholder={placeholder} onChange={(e) => change(e.target.value)} />
      </label>
      {playing && (
        <button type="button" className="btn-glass pill" aria-label={tr("{what}: use the current time", { what: label })} onClick={() => change(now())}>
          {tr("Use current time")}
        </button>
      )}
    </div>
  );

  return (
    <Modal title={tr("Start and stop times")} icon={<Timer size={20} />} onClose={close}>
      <p className="sheet-note">{tr("Skip a long intro, talking or a long ending in this song. Leave a box empty to play from the start or to the end.")}</p>
      <form onSubmit={save} className="sheet-list">
        {field(tr("Start at"), start, setStart, "0:00")}
        {field(tr("Stop at"), end, setEnd, track.duration ? formatTime(track.duration) : "")}
        <div className="pill-row">
          <button type="submit" className="pill pill-primary">{tr("Save")}</button>
          {saved && (
            <button
              type="button"
              className="btn-glass pill"
              onClick={() => {
                usePlayerStore.getState().setSongTrim(track.id, null);
                pushToast(tr("This song plays whole again"), "success");
                close();
              }}
            >
              {tr("Play the whole song")}
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
