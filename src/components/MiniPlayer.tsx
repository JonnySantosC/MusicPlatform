// The small player that can replace the whole app on a computer.
import { motion } from "framer-motion";
import { Maximize2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { tr } from "../i18n";

export function MiniPlayer() {
  const track = usePlayerStore((s) => s.tracks[s.currentIndex] ?? null);
  const isPlaying = usePlayerStore((s) => s.isPlaying);
  const glass = usePlayerStore((s) => s.iosLiquidGlass !== false);
  const player = usePlayerStore.getState;
  return (
    <div className="mini-stage">
      <motion.div layout className={`mini-card ${glass ? "liquid-glass-ios" : "glass-panel"}`}>
        <div className="mini-head">
          <div className="mini-label">{tr("Monkey Mini Player")}</div>
          <button onClick={() => player().toggleMiniPlayerMode()} className="btn-glass mini-full">
            <Maximize2 size={14} /> {tr("Full App")}
          </button>
        </div>

        {track ? (
          <>
            <div className="mini-song">
              <img src={track.coverUrl} alt={track.title} />
              <div className="mini-text">
                <div className="mini-title">{track.title}</div>
                <div className="mini-artist">{track.artist}</div>
              </div>
            </div>

            <div className="mini-controls">
              <button onClick={() => player().prevTrack()} className="btn-glass mini-skip" aria-label={tr("Previous track")}>
                <SkipBack size={17} />
              </button>
              <button
                onClick={() => {
                  void audioEngine.unlock();
                  player().setIsPlaying(!isPlaying);
                }}
                aria-label={isPlaying ? tr("Pause") : tr("Play")}
                className="mini-play"
              >
                {isPlaying ? <Pause size={20} fill="#0a0a0f" /> : <Play size={20} fill="#0a0a0f" />}
              </button>
              <button onClick={() => player().nextTrack()} className="btn-glass mini-skip" aria-label={tr("Next track")}>
                <SkipForward size={17} />
              </button>
            </div>
          </>
        ) : (
          <div className="mini-none">{tr("No track playing. Exit mini player to pick a song.")}</div>
        )}
      </motion.div>
    </div>
  );
}
