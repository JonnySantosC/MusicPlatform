// Plays one part of a song over and over: press where it starts, then where it
// ends, and once more to let the song go on.
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { formatTime } from "../utils/time";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

export function LoopButton({ track }: { track: Track }) {
  const loop = usePlayerStore((s) => (s.loop?.id === track.id ? s.loop : null));

  function press() {
    const { progress, duration, setLoop } = usePlayerStore.getState();
    if (!loop) {
      setLoop({ id: track.id, from: progress, to: null });
      pushToast(tr("Now press again where the part ends"), "info");
    } else if (loop.to === null) {
      // Short of the very end, or the next song would start instead.
      const to = duration > 0 ? Math.min(progress, duration - 0.6) : progress;
      if (to - loop.from < 1) return pushToast(tr("The end has to come after the start"), "warn");
      setLoop({ ...loop, to });
      audioEngine.seek(loop.from);
    } else setLoop(null);
  }

  return (
    <button
      type="button"
      onClick={press}
      className={`btn-glass loop-button ${loop ? "btn-glass-active" : ""}`}
      aria-pressed={Boolean(loop)}
      title={tr("Play one part over and over")}
    >
      {!loop
        ? tr("Loop part")
        : loop.to === null
          ? tr("From {time}: end here", { time: formatTime(loop.from) })
          : tr("Looping {from}–{to} ✕", { from: formatTime(loop.from), to: formatTime(loop.to) })}
    </button>
  );
}
