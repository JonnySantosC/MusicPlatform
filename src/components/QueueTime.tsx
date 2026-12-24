// How long the queue has to run, and the time on the clock when it ends.
import { usePlayerStore } from "../store/player";
import { rateOf } from "../speed";
import { queueLength, spanText } from "../queueLength";
import { useNow } from "../useNow";
import { locale, tr } from "../i18n";

export function QueueTime() {
  const tracks = usePlayerStore((s) => s.tracks);
  const current = usePlayerStore((s) => s.currentIndex);
  const inOrder = usePlayerStore((s) => !s.shuffle && s.repeat === "off");
  const rate = usePlayerStore(rateOf);
  // Every five seconds of the song is as often as this needs to change.
  const played = usePlayerStore((s) => Math.floor(s.progress / 5) * 5);
  const now = useNow();
  if (tracks.length < 2) return null;

  // Shuffled or repeating, there is no "end" to name: only how much is queued.
  const { seconds, unknown } = queueLength(inOrder ? tracks.slice(current) : tracks, inOrder ? played : 0);
  if (seconds <= 0) return null;
  const length = `${unknown ? "≈ " : ""}${spanText(seconds / rate)}`;
  return (
    <div className="queue-time">
      {inOrder
        ? tr("{length} left · ends about {time}", {
            length,
            time: new Date(now + (seconds / rate) * 1000).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" }),
          })
        : tr("{length} in the queue", { length })}
    </div>
  );
}
