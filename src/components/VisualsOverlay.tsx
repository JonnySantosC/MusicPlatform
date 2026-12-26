// What shows on top of the animation in "Visuals Only": the song's name for a
// moment, the line being sung, and controls that appear when you move or tap.
import { useEffect, useRef, useState } from "react";
import { Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { useActiveLyric, type Lyrics } from "../lyrics";
import { audioEngine } from "../audio/audioEngine";
import { artistName } from "../store/blocking";
import { COLOR_CHOICES, SCENES } from "../visualizer/options";
import { Choices } from "./Choices";
import { tr } from "../i18n";

const HIDE_AFTER = 4000;

export function VisualsOverlay({ track, lyrics, onExit }: { track: Track; lyrics: Lyrics; onExit: () => void }) {
  const { isPlaying, setIsPlaying, nextTrack, prevTrack, setVisuals, visualScene, visualTint, visualLyrics, showLyrics, toggleShowLyrics } = usePlayerStore(
    useShallow((s) => ({
      isPlaying: s.isPlaying,
      setIsPlaying: s.setIsPlaying,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
      setVisuals: s.setVisuals,
      visualScene: s.visualScene,
      visualTint: s.visualTint,
      visualLyrics: s.visualLyrics,
      showLyrics: s.showLyrics,
      toggleShowLyrics: s.toggleShowLyrics,
    }))
  );
  const [controls, setControls] = useState(true);
  const active = useActiveLyric(lyrics, track.id);
  const { lines } = lyrics;

  // Moving or tapping brings the controls back for a few seconds.
  const wakeRef = useRef(() => {});
  useEffect(() => {
    let timer = window.setTimeout(() => setControls(false), HIDE_AFTER);
    const wake = () => {
      setControls(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setControls(false), HIDE_AFTER);
    };
    wakeRef.current = wake;
    const events = ["pointermove", "pointerdown", "wheel", "touchmove"] as const;
    events.forEach((name) => window.addEventListener(name, wake));
    return () => {
      window.clearTimeout(timer);
      events.forEach((name) => window.removeEventListener(name, wake));
    };
  }, []);

  return (
    <div className={`visuals-overlay ${controls ? "with-controls" : ""}`}>
      {/* A new song restarts the fade, so its name shows again. */}
      <div key={track.id} className="visuals-title">
        <strong>{track.title}</strong>
        <span>{artistName(track.artist)}</span>
      </div>

      {visualLyrics && active >= 0 && lines[active] && (
        <div className="visuals-lyrics" aria-live="off">
          <div key={active} className="visuals-line">{lines[active].text}</div>
          <div className="visuals-next">{lines[active + 1]?.text ?? ""}</div>
        </div>
      )}

      {/* Scrolling through the buttons keeps them up. Only theirs: the lyrics behind scroll by themselves. */}
      <div className="visuals-controls" inert={!controls} onScroll={() => wakeRef.current()}>
        <div className="pill-row" style={{ justifyContent: "center" }}>
          <button className="btn-glass visuals-round" aria-label={tr("Previous track")} onClick={prevTrack}>
            <SkipBack size={16} />
          </button>
          <button
            className="btn-glass visuals-round"
            aria-label={isPlaying ? tr("Pause") : tr("Play")}
            onClick={() => {
              void audioEngine.unlock();
              setIsPlaying(!isPlaying);
            }}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="btn-glass visuals-round" aria-label={tr("Next track")} onClick={nextTrack}>
            <SkipForward size={16} />
          </button>
          {/* The words are on only when lyrics are on at all. */}
          <button
            className={`btn-glass pill ${showLyrics && visualLyrics ? "btn-glass-active" : ""}`}
            aria-pressed={showLyrics && visualLyrics}
            onClick={() => {
              const on = !(showLyrics && visualLyrics);
              setVisuals({ visualLyrics: on });
              if (on && !showLyrics) toggleShowLyrics();
            }}
          >
            {tr("Lyrics")}
          </button>
          <button className="btn-glass pill" onClick={onExit}>
            <X size={14} /> {tr("Show Player")}
          </button>
        </div>
        <Choices label={tr("Style")} options={SCENES} value={visualScene} onPick={(scene) => setVisuals({ visualScene: scene })} />
        <Choices label={tr("Colors")} options={COLOR_CHOICES} value={visualTint} onPick={(color) => setVisuals({ visualTint: color })} />
      </div>
    </div>
  );
}
