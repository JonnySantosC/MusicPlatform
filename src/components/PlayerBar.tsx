import { useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Maximize2,
  Activity,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  SlidersHorizontal,
  ListMusic,
  Plus,
  Loader2,
  PictureInPicture2,
} from "lucide-react";
import { SkipBy } from "./SkipBy";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { pipSupported, toggleFloatingPlayer } from "../pip";
import { BarSeek } from "./SeekBar";
import { useSongSwipe, useSwipeUp } from "../useSwipe";
import { ArtistLink, Quality } from "./SongActions";
import { songMenu } from "../songMenu";
import { MoreButton } from "./SongActions";
import { tr } from "../i18n";
import { HANDHELD } from "../platform";

interface PlayerBarProps {
  onExpand: () => void;
  onToggleDrawer: (tab: "queue" | "eq" | "fx") => void;
}

export function PlayerBar({
  onExpand,
  onToggleDrawer,
}: PlayerBarProps) {
  const {
    tracks,
    currentIndex,
    isPlaying,
    buffering,
    bufferingText,
    volume,
    enableBeat,
    shuffle,
    repeat,
    favorites,
    setIsPlaying,
    setVolume,
    toggleBeat,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    nextTrack,
    prevTrack,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      currentIndex: s.currentIndex,
      isPlaying: s.isPlaying,
      buffering: s.buffering,
      bufferingText: s.bufferingText,
      volume: s.volume,
      enableBeat: s.enableBeat,
      shuffle: s.shuffle,
      repeat: s.repeat,
      favorites: s.favorites,
      setIsPlaying: s.setIsPlaying,
      setVolume: s.setVolume,
      toggleBeat: s.toggleBeat,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      toggleFavorite: s.toggleFavorite,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
    }))
  );

  const swipe = useSongSwipe();
  const swipeUp = useSwipeUp(onExpand, !tracks[currentIndex]);
  const [pickerOpen, setPickerOpen] = useState(false);

  const track = tracks[currentIndex];
  const isFav = track ? favorites.includes(track.id) : false;
  // Podcasts and audiobooks: skipping seconds matters, shuffle and repeat do not.
  const spoken = track?.source === "podcast";

  // A press anywhere on the bar that is not on a control opens full screen.
  const onControl = (target: EventTarget) => Boolean((target as Element).closest("button, a, input, select, label"));
  // A drag begun on a slider and let go beside it is not a tap on the bar.
  const fromControl = useRef(false);

  return (
    <>
      <motion.footer
        className="liquid-glass-ios player-bar"
        {...swipeUp}
        onPointerDown={(e) => (fromControl.current = onControl(e.target))}
        onClick={(e) => {
          if (track && !fromControl.current && !onControl(e.target)) onExpand();
          fromControl.current = false;
        }}
        style={{
          cursor: track ? "pointer" : undefined,
          position: "fixed",
          left: "clamp(10px, 1.2vw, 24px)",
          right: "clamp(10px, 1.2vw, 24px)",
          bottom: "clamp(10px, 1.2vh, 20px)",
          height: "clamp(74px, 9vh, 98px)",
          borderRadius: "clamp(16px, 1.5vw, 24px)",
          padding: "0 clamp(14px, 1.8vw, 28px)",
          zIndex: 40,
        }}
      >
        <div className="player-bar-grid">
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "clamp(8px, 1vw, 12px)",
              minWidth: 0,
            }}
          >
            {track ? (
              <>
      <img
  src={track.coverUrl}
  alt={track.title}
  style={{
    width: "clamp(44px, 3.8vw, 62px)",
    height: "clamp(44px, 3.8vw, 62px)",
    borderRadius: "clamp(10px, 1vw, 14px)",
    objectFit: "cover",
    flexShrink: 0,
    cursor: "pointer",
    boxShadow: "0 6px 20px rgba(0,0,0,0.55)",
  }}
/>
                <div {...songMenu(track)} {...swipe} style={{ minWidth: 0, ...swipe.style }}>
                  <div
                    style={{
                      fontWeight: 700,
                      fontSize: "clamp(0.82rem, 0.9vw, 1rem)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {track.title}
                  </div>
                  <div
                    style={{
                      fontSize: "clamp(0.7rem, 0.75vw, 0.85rem)",
                      opacity: 0.78,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                    }}
                  >
                    {buffering && isPlaying ? (
                      <span
                        className="buffer-pulse"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "5px",
                          color: "#9ae6ff",
                        }}
                      >
                        <Loader2 size={12} className="spin" />
                        {bufferingText || tr("Loading...")}
                      </span>
                    ) : (
                      <>
                        {track.source === "radio" || track.source === "podcast" ? track.artist : <ArtistLink artist={track.artist} />}
                        <Quality value={track.quality} />
                      </>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => toggleFavorite(track)}
                  className={`btn-glass player-bar-extra ${isFav ? "btn-glass-active" : ""}`}
                  aria-label={tr("Favorite")}
                  aria-pressed={isFav}
                  style={{
                    ...iconBtnStyle,
                    color: isFav ? "#ff6b9d" : "#ffffff",
                  }}
                >
                  <Heart size={16} fill={isFav ? "#ff6b9d" : "none"} />
                </button>
                <button
                  onClick={() => setPickerOpen(true)}
                  className="btn-glass player-bar-extra"
                  aria-label={tr("Add to playlist")}
                  style={iconBtnStyle}
                >
                  <Plus size={16} />
                </button>
                {/* Right-clicking the title does this too; a keyboard needs a button. */}
                <span className="player-bar-extra bar-more">
                  <MoreButton track={track} size={32} />
                </span>
              </>
            ) : (
              <div style={{ fontSize: "0.84rem", opacity: 0.75 }}>
                {tr("Queue is empty — Search for a song or scan a local folder.")}
              </div>
            )}
          </div>

          <div
            className="player-bar-center"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: "4px",
              width: "100%",
              maxWidth: "clamp(320px, 40vw, 640px)",
              margin: "0 auto",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(8px, 0.9vw, 14px)",
              }}
            >
              {spoken ? (
                <SkipBy seconds={-15} size={15} style={iconBtnStyle} />
              ) : (
              <button
                onClick={toggleShuffle}
                className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
                style={iconBtnStyle}
                aria-label={tr("Toggle shuffle")}
                aria-pressed={shuffle}
                title={shuffle ? tr("Shuffle: ON") : tr("Shuffle: OFF")}
              >
                <Shuffle size={15} />
              </button>
              )}

              <button
                onClick={prevTrack}
                className="btn-glass"
                style={iconBtnStyle}
                aria-label={tr("Previous track")}
              >
                <SkipBack size={17} />
              </button>

              <motion.button
                whileTap={{ scale: 0.92 }}
                whileHover={{ scale: 1.06 }}
                onClick={() => {
                  void audioEngine.unlock();
                  setIsPlaying(!isPlaying);
                }}
                aria-label={isPlaying ? tr("Pause") : tr("Play")}
                style={{
                  width: "clamp(36px, 2.9vw, 44px)",
                  height: "clamp(36px, 2.9vw, 44px)",
                  borderRadius: "50%",
                  border: "1px solid rgba(255,255,255,0.65)",
                  background: "#ffffff",
                  color: "#0a0a0f",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  boxShadow: "0 0 22px rgba(255,255,255,0.45)",
                }}
              >
                {isPlaying ? (
                  <Pause size={18} fill="#0a0a0f" />
                ) : (
                  <Play size={18} fill="#0a0a0f" style={{ marginLeft: "2px" }} />
                )}
              </motion.button>

              <button
                onClick={nextTrack}
                className="btn-glass"
                style={iconBtnStyle}
                aria-label={tr("Next track")}
              >
                <SkipForward size={17} />
              </button>

              {spoken ? (
                <SkipBy seconds={30} size={15} style={iconBtnStyle} />
              ) : (
              <button
                onClick={cycleRepeat}
                className={`btn-glass ${
                  repeat !== "off" ? "btn-glass-active" : ""
                }`}
                style={iconBtnStyle}
                aria-label={tr("Cycle repeat mode")}
                aria-pressed={repeat !== "off"}
                title={repeat === "off" ? tr("Repeat: OFF") : repeat === "all" ? tr("Repeat: ALL") : tr("Repeat: ONE")}
              >
                {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
              </button>
              )}
            </div>

            <BarSeek track={track} />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "clamp(6px, 0.7vw, 10px)",
            }}
          >
            {/* Phones and narrow windows hide the centre controls. */}
            <div className="player-bar-compact">
              <button
                onClick={() => {
                  void audioEngine.unlock();
                  setIsPlaying(!isPlaying);
                }}
                className="btn-glass"
                style={iconBtnStyle}
                aria-label={isPlaying ? tr("Pause") : tr("Play")}
              >
                {isPlaying ? <Pause size={16} /> : <Play size={16} />}
              </button>
              <button onClick={nextTrack} className="btn-glass dock-next" style={iconBtnStyle} aria-label={tr("Next track")}>
                <SkipForward size={16} />
              </button>
            </div>
            <button
              onClick={() => onToggleDrawer("fx")}
              className="btn-glass player-bar-extra"
              style={iconBtnStyle}
              aria-label={tr("Spatial and reverb effects")}
              title={tr("Spatial / Reverb FX")}
            >
              <SlidersHorizontal size={16} />
            </button>
            <button
              onClick={() => onToggleDrawer("queue")}
              className="btn-glass dock-extra"
              style={iconBtnStyle}
              aria-label={tr("Queue")}
              title={tr("Queue (Q)")}
            >
              <ListMusic size={16} />
            </button>
            {pipSupported() && (
              <button
                onClick={() => void toggleFloatingPlayer()}
                className="btn-glass player-bar-extra"
                style={iconBtnStyle}
                aria-label={tr("Floating mini player")}
                title={tr("Floating mini player (stays on top of other windows)")}
              >
                <PictureInPicture2 size={16} />
              </button>
            )}
            <button
              onClick={toggleBeat}
              className={`btn-glass player-bar-extra ${enableBeat ? "btn-glass-active" : ""}`}
              aria-pressed={enableBeat}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "999px",
                fontSize: "0.74rem",
                fontWeight: 700,
              }}
              aria-label={tr("Beat")}
              title={tr("Toggle beat-reactive 3D background")}
            >
              <Activity size={14} /> <span className="beat-word">{tr("Beat")}</span>
            </button>
            {!HANDHELD && (
              <div className="player-bar-extra volume-control" style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                <Volume2 size={17} style={{ opacity: 0.85 }} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  aria-label={tr("Volume")}
                  onChange={(e) => setVolume(Number(e.target.value))}
                  style={{ width: "clamp(54px, 4.8vw, 92px)" }}
                />
              </div>
            )}
            <button
              onClick={onExpand}
              className="btn-glass dock-extra"
              style={iconBtnStyle}
              aria-label={tr("Fullscreen now playing")}
              title={tr("Fullscreen Now Playing (F)")}
            >
              <Maximize2 size={16} />
            </button>
          </div>
        </div>
      </motion.footer>

      {pickerOpen && track && (
        <PlaylistPickerModal
          track={track}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </>
  );
}

const iconBtnStyle: React.CSSProperties = {
  width: 32,
  height: 32,
  borderRadius: 10,
  padding: 0,
  flexShrink: 0,
};