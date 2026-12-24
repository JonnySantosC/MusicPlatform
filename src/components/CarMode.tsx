// Car mode: a few very large buttons, readable at a glance, screen kept on.
import { useEffect, useState } from "react";
import { Heart, Pause, Play, SkipBack, SkipForward, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { artistName } from "../store/blocking";
import { audioEngine } from "../audio/audioEngine";
import { useSongSwipe } from "../useSwipe";
import { useWakeLock } from "../useWakeLock";
import { tr } from "../i18n";

const PAUSE_BEFORE_SLEEP = 5 * 60_000;

export function CarMode() {
  const open = useUiStore((s) => s.carOpen);
  return open ? <Screen /> : null;
}

function Screen() {
  const { track, isPlaying, liked, progress, duration } = usePlayerStore(
    useShallow((s) => {
      const current = s.tracks[s.currentIndex] ?? null;
      return {
        track: current,
        isPlaying: s.isPlaying,
        liked: current ? s.favorites.includes(current.id) : false,
        progress: Math.floor(s.progress),
        duration: s.duration || current?.duration || 0,
      };
    })
  );
  const swipe = useSongSwipe();
  const close = () => useUiStore.getState().setCarOpen(false);
  // A short pause keeps the screen on, so play is one tap away. A long one, or
  // nothing to play, lets it sleep.
  const [rested, setRested] = useState(false);
  useEffect(() => {
    if (isPlaying) return;
    const timer = window.setTimeout(() => setRested(true), PAUSE_BEFORE_SLEEP);
    return () => {
      window.clearTimeout(timer);
      setRested(false);
    };
  }, [isPlaying]);
  useWakeLock(Boolean(track) && !rested);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") useUiStore.getState().setCarOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!track) {
    return (
      <div className="car-mode" role="dialog" aria-modal="true" aria-label={tr("Car mode")}>
        <button className="btn-glass car-exit" onClick={close}>
          <X size={26} /> {tr("Exit car mode")}
        </button>
        <div className="car-words" style={{ margin: "auto", textAlign: "center" }}>
          <h2>{tr("Nothing is playing")}</h2>
          <p>{tr("Start a song and its controls appear here.")}</p>
        </div>
      </div>
    );
  }
  const state = usePlayerStore.getState;

  return (
    <div className="car-mode" role="dialog" aria-modal="true" aria-label={tr("Car mode")} {...swipe}>
      <button className="btn-glass car-exit" onClick={close}>
        <X size={26} /> {tr("Exit car mode")}
      </button>
      <div className="car-song">
        <img src={track.coverUrl} alt="" className="car-cover" />
        <div className="car-words">
          <h2>{track.title}</h2>
          <p>{artistName(track.artist)}</p>
        </div>
      </div>
      <div className="car-progress" aria-hidden="true">
        <div style={{ width: `${duration ? Math.min(100, (progress / duration) * 100) : 0}%` }} />
      </div>
      <div className="car-controls">
        <button className="btn-glass car-button" aria-label={tr("Previous song")} onClick={() => state().prevTrack()}>
          <SkipBack size={44} fill="currentColor" />
        </button>
        <button
          className="car-button car-play"
          aria-label={isPlaying ? tr("Pause") : tr("Play")}
          onClick={() => {
            void audioEngine.unlock();
            state().setIsPlaying(!isPlaying);
          }}
        >
          {isPlaying ? <Pause size={56} fill="#0a0a0f" /> : <Play size={56} fill="#0a0a0f" />}
        </button>
        <button className="btn-glass car-button" aria-label={tr("Next song")} onClick={() => state().nextTrack()}>
          <SkipForward size={44} fill="currentColor" />
        </button>
      </div>
      <button
        className={`btn-glass car-like ${liked ? "btn-glass-active" : ""}`}
        aria-pressed={liked}
        onClick={() => state().toggleFavorite(track)}
      >
        <Heart size={30} fill={liked ? "currentColor" : "none"} /> {liked ? tr("Liked") : tr("Like")}
      </button>
    </div>
  );
}
