// The seek bars. They follow the playback position on their own, so the rest of
// each player is not redrawn several times a second.
import { useRef, useState } from "react";
import { usePlayerStore, type Track } from "../store/player";
import { lyricIndexAt, type Lyrics } from "../lyrics";
import { chapterAt, useChapters } from "../chapters";
import { audioEngine } from "../audio/audioEngine";
import { formatTime } from "../utils/time";
import { tr } from "../i18n";

/** The song's length, or with a press, what is left of it. */
function EndTime({ at, duration }: { at: number; duration: number }) {
  const left = usePlayerStore((s) => s.showTimeLeft);
  return (
    <button
      type="button"
      className="seek-end"
      aria-pressed={left}
      title={left ? tr("Show song length") : tr("Show time left")}
      onClick={() => usePlayerStore.getState().toggleTimeLeft()}
    >
      {left && duration > 0 ? `-${formatTime(Math.max(0, duration - at))}` : formatTime(duration)}
    </button>
  );
}

/**
 * A drag or a held arrow key only moves the thumb; the song is moved once, on
 * letting go. Seeking on every step would ask for a new piece of the file each
 * time. A change with nothing held (a screen reader) is made at once.
 */
function useSeekDrag(progress: number) {
  const [dragTime, setDragTime] = useState<number | null>(null);
  const held = useRef(false);
  const release = (input: HTMLInputElement) => {
    if (!held.current) return;
    held.current = false;
    setDragTime(null);
    audioEngine.seek(Number(input.value));
  };
  const finish = (e: { currentTarget: HTMLInputElement }) => release(e.currentTarget);
  return {
    dragTime,
    props: {
      onPointerDown: () => {
        held.current = true;
        setDragTime(progress);
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if (/^(Arrow|Page|Home|End)/.test(e.key)) held.current = true;
      },
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
        const at = Number(e.target.value);
        if (held.current) setDragTime(at);
        else audioEngine.seek(at);
      },
      onPointerCancel: () => {
        held.current = false;
        setDragTime(null);
      },
      onPointerUp: finish,
      onKeyUp: finish,
      onBlur: finish,
    },
  };
}

/**
 * The song's length. Before it has loaded (the app just opened where you left
 * off) the one the song came with is shown, not 0:00.
 */
function useDuration() {
  return usePlayerStore((s) => s.duration || s.tracks[s.currentIndex]?.duration || 0);
}

/** The one in the bar at the bottom: seeks when you let go. */
export function BarSeek({ track }: { track: Track | undefined }) {
  const progress = usePlayerStore((s) => s.progress);
  const duration = useDuration();
  const drag = useSeekDrag(progress);
  const shown = drag.dragTime ?? progress;
  const live = track?.source === "radio";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: "10px", width: "100%", fontSize: "0.72rem", opacity: 0.88 }}>
      <span>{live ? <strong className="live">{tr("● LIVE")}</strong> : formatTime(shown)}</span>
      <input
        type="range"
        min={0}
        max={duration > 0 ? duration : 1}
        step={0.1}
        value={Math.min(shown, duration || 1)}
        disabled={!track || duration <= 0 || live}
        aria-label={tr("Seek")}
        {...drag.props}
        style={{ flex: 1 }}
      />
      {live ? <span /> : <EndTime at={shown} duration={duration} />}
    </div>
  );
}

/** The one in the full screen player. */
export function FullSeek({ lyrics, track }: { lyrics?: Lyrics; track?: Track }) {
  const progress = usePlayerStore((s) => s.progress);
  const duration = useDuration();
  const live = usePlayerStore((s) => s.tracks[s.currentIndex]?.source === "radio");
  const drag = useSeekDrag(progress);
  const shown = drag.dragTime ?? (progress || 0);
  const chapters = useChapters(track);
  // While dragging: the words being sung where the finger is, else the chapter there.
  const words =
    drag.dragTime !== null
      ? (lyrics?.trusted && lyrics.lines[lyricIndexAt(lyrics.lines, drag.dragTime, lyrics.offset)]?.text) ||
        chapters[chapterAt(chapters, drag.dragTime)]?.title
      : "";
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "6px", position: "relative" }}>
      {drag.dragTime !== null && !live && (
        <div className="seek-peek" aria-hidden="true">
          <strong>{formatTime(drag.dragTime)}</strong>
          {words && <span className="ellipsis">{words}</span>}
        </div>
      )}
      <input
        type="range"
        min={0}
        max={Math.max(1, duration || 1)}
        step={0.1}
        value={Math.min(shown, duration || 0)}
        // Live radio has no length, and no other moment to go to.
        disabled={live || !(duration > 0)}
        {...drag.props}
        aria-label={tr("Seek track")}
        style={{ width: "100%" }}
      />
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.76rem", opacity: 0.78 }}>
        <span>{live ? <strong className="live">{tr("● LIVE")}</strong> : formatTime(shown)}</span>
        {!live && <EndTime at={shown} duration={duration || 0} />}
      </div>
    </div>
  );
}
