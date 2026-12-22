import { createPortal } from "react-dom";
import { Heart, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { audioEngine } from "../audio/audioEngine";
import { artistName } from "../store/blocking";

export function FloatingPlayer() {
  const win = useUiStore((s) => s.pipWindow);
  return win ? createPortal(<Controls />, win.document.body) : null;
}

function Controls() {
  const track = usePlayerStore((s) => s.tracks[s.currentIndex]);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const liked = usePlayerStore((s) => (track ? s.favorites.includes(track.id) : false));
  const share = usePlayerStore((s) => (s.duration > 0 ? Math.min(1, s.progress / s.duration) : 0));
  const player = () => usePlayerStore.getState();

  if (!track) return <div className="pip">Pick a song in Aura Music.</div>;
  return (
    <div className="pip">
      <img src={track.coverUrl} alt="" />
      <div className="pip-main">
        <div className="ellipsis" style={{ fontWeight: 800 }}>{track.title}</div>
        <div className="ellipsis" style={{ fontSize: "0.78rem", opacity: 0.7 }}>{artistName(track.artist)}</div>
        <div className="pip-buttons">
          <button className="btn-glass" aria-label="Previous track" onClick={() => player().prevTrack()}>
            <SkipBack size={16} />
          </button>
          <button
            className="btn-glass"
            aria-label={isPlaying ? "Pause" : "Play"}
            onClick={() => {
              void audioEngine.unlock();
              player().setIsPlaying(!isPlaying);
            }}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="btn-glass" aria-label="Next track" onClick={() => player().nextTrack()}>
            <SkipForward size={16} />
          </button>
          <button
            className="btn-glass"
            aria-label="Favorite"
            aria-pressed={liked}
            style={{ color: liked ? "#ff6b9d" : "white" }}
            onClick={() => player().toggleFavorite(track)}
          >
            <Heart size={15} fill={liked ? "#ff6b9d" : "none"} />
          </button>
        </div>
      </div>
      <div className="pip-progress" style={{ width: `${share * 100}%` }} />
    </div>
  );
}
