import { createPortal } from "react-dom";
import { Heart, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { audioEngine } from "../audio/audioEngine";
import { artistName } from "../store/blocking";
import { tr } from "../i18n";

export function FloatingPlayer() {
  const win = useUiStore((s) => s.pipWindow);
  return win ? createPortal(<Controls />, win.document.body) : null;
}

/** The one part that moves with the song. */
function Progress() {
  const share = usePlayerStore((s) => (s.duration > 0 ? Math.min(1, s.progress / s.duration) : 0));
  return <div className="pip-progress" style={{ width: `${share * 100}%` }} />;
}

function Controls() {
  const track = usePlayerStore((s) => s.tracks[s.currentIndex]);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const liked = usePlayerStore((s) => (track ? s.favorites.includes(track.id) : false));
  const player = () => usePlayerStore.getState();

  if (!track) return <div className="pip">{tr("Pick a song in Monkey Music.")}</div>;
  return (
    <div className="pip">
      <img src={track.coverUrl} alt="" />
      <div className="pip-main">
        <div className="ellipsis" style={{ fontWeight: 800 }}>{track.title}</div>
        <div className="ellipsis" style={{ fontSize: "0.78rem", opacity: 0.7 }}>{artistName(track.artist)}</div>
        <div className="pip-buttons">
          <button className="btn-glass" aria-label={tr("Previous track")} onClick={() => player().prevTrack()}>
            <SkipBack size={16} />
          </button>
          <button
            className="btn-glass"
            aria-label={isPlaying ? tr("Pause") : tr("Play")}
            onClick={() => {
              void audioEngine.unlock();
              player().setIsPlaying(!isPlaying);
            }}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="btn-glass" aria-label={tr("Next track")} onClick={() => player().nextTrack()}>
            <SkipForward size={16} />
          </button>
          <button
            className="btn-glass"
            aria-label={tr("Favorite")}
            aria-pressed={liked}
            style={{ color: liked ? "#ff6b9d" : "white" }}
            onClick={() => player().toggleFavorite(track)}
          >
            <Heart size={15} fill={liked ? "#ff6b9d" : "none"} />
          </button>
        </div>
      </div>
      <Progress />
    </div>
  );
}
