import { memo } from "react";
import { useShallow } from "zustand/react/shallow";
import { audioEngine } from "../audio/audioEngine";
import { songMenu } from "../songMenu";
import { usePlayerStore, type Track } from "../store/player";

interface CardProps {
  track: Track;
  index: number;
  active: boolean;
  /** Only set on the current card, so a pause redraws that one alone. */
  playing: boolean;
  glass: boolean;
}

const Card = memo(function Card({ track, index, active, playing, glass }: CardProps) {
  return (
    <button
      className={`queue-card ${glass ? "liquid-glass-ios" : "glass-panel"} ${active ? "queue-card-active" : ""}`}
      onClick={() => {
        void audioEngine.unlock();
        const player = usePlayerStore.getState();
        player.setCurrentIndex(index);
        player.setIsPlaying(true);
      }}
      {...songMenu(track, { queueIndex: index })}
    >
      <span className="queue-card-art">
        <img src={track.coverUrl} alt={track.title} loading="lazy" decoding="async" />
        {active && <span className="queue-card-state">{playing ? "♫" : "❚❚"}</span>}
      </span>
      <span className="queue-card-text">
        <span className="queue-card-title ellipsis">{track.title}</span>
        <span className="queue-card-artist ellipsis">{track.artist}</span>
      </span>
    </button>
  );
});

/**
 * The queue as covers. It reads the player itself, so the rest of the app can
 * redraw without rebuilding hundreds of cards.
 */
export const QueueGrid = memo(function QueueGrid() {
  const { tracks, currentIndex, isPlaying, glass } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      currentIndex: s.currentIndex,
      isPlaying: s.isPlaying,
      glass: s.iosLiquidGlass !== false,
    }))
  );
  return (
    <div className="queue-grid">
      {tracks.map((track, index) => (
        <Card
          key={track.id}
          track={track}
          index={index}
          active={index === currentIndex}
          playing={index === currentIndex && isPlaying}
          glass={glass}
        />
      ))}
    </div>
  );
});
