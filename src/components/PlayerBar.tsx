import { useState } from "react";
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
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { PlaylistPickerModal } from "./PlaylistPickerModal";

function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface PlayerBarProps {
  onExpand: () => void;
  onToggleDrawer: (tab: "queue" | "eq" | "fx") => void;
}

export function PlayerBar({ onExpand, onToggleDrawer }: PlayerBarProps) {
  const {
    tracks,
    currentIndex,
    isPlaying,
    buffering,
    bufferingText,
    progress,
    duration,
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
  } = usePlayerStore();

  const [dragTime, setDragTime] = useState<number | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const track = tracks[currentIndex];
  const isFav = track ? favorites.includes(track.id) : false;
  const displayProgress = dragTime ?? progress;

  return (
    <>
      <motion.footer
        layout
        className="liquid-glass-ios"
        style={{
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
          {/* Left: Cover + Info + Favorite + Add to Playlist */}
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
                <motion.img
                  layoutId="album-cover-morph"
                  src={track.coverUrl}
                  alt={track.title}
                  onClick={onExpand}
                  transition={{ type: "spring", stiffness: 320, damping: 30 }}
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
                <div style={{ minWidth: 0 }}>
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
                        {bufferingText || "Buffering..."}
                      </span>
                    ) : (
                      track.artist
                    )}
                  </div>
                </div>
                <button
                  onClick={() => toggleFavorite(track.id)}
                  className={`btn-glass ${isFav ? "btn-glass-active" : ""}`}
                  style={{
                    ...iconBtnStyle,
                    color: isFav ? "#ff6b9d" : "#ffffff",
                  }}
                  title="Favorite"
                >
                  <Heart size={16} fill={isFav ? "#ff6b9d" : "none"} />
                </button>
                <button
                  onClick={() => setPickerOpen(true)}
                  className="btn-glass"
                  style={iconBtnStyle}
                  title="Add to playlist"
                >
                  <Plus size={16} />
                </button>
              </>
            ) : (
              <div style={{ fontSize: "0.84rem", opacity: 0.75 }}>
                Queue is empty — Search for a song or scan a local folder.
              </div>
            )}
          </div>

          {/* Center: Shuffle + Transport + Repeat + Seek */}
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
              <button
                onClick={toggleShuffle}
                className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
                style={iconBtnStyle}
                title={`Shuffle: ${shuffle ? "ON" : "OFF"}`}
              >
                <Shuffle size={15} />
              </button>

              <button
                onClick={prevTrack}
                className="btn-glass"
                style={iconBtnStyle}
                title="Previous"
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
                title={isPlaying ? "Pause" : "Play"}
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
                title="Next"
              >
                <SkipForward size={17} />
              </button>

              <button
                onClick={cycleRepeat}
                className={`btn-glass ${
                  repeat !== "off" ? "btn-glass-active" : ""
                }`}
                style={iconBtnStyle}
                title={`Repeat: ${
                  repeat === "off"
                    ? "OFF"
                    : repeat === "all"
                    ? "ALL"
                    : "ONE"
                }`}
              >
                {repeat === "one" ? <Repeat1 size={15} /> : <Repeat size={15} />}
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "10px",
                width: "100%",
                fontSize: "0.72rem",
                opacity: 0.88,
              }}
            >
              <span>{formatTime(displayProgress)}</span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.1}
                value={Math.min(displayProgress, duration || 1)}
                disabled={!track}
                onPointerDown={() => setDragTime(progress)}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setDragTime(next);
                  audioEngine.seek(next);
                }}
                onPointerUp={(e) => {
                  const next = Number((e.target as HTMLInputElement).value);
                  setDragTime(null);
                  audioEngine.seek(next);
                }}
                style={{ flex: 1 }}
              />
              <span>{formatTime(duration)}</span>
            </div>
          </div>

          {/* Right: FX + Queue + Beat + Volume + Expand */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: "clamp(6px, 0.7vw, 10px)",
            }}
          >
            <button
              onClick={() => onToggleDrawer("fx")}
              className="btn-glass"
              style={iconBtnStyle}
              title="Spatial / Reverb FX"
            >
              <SlidersHorizontal size={16} />
            </button>
            <button
              onClick={() => onToggleDrawer("queue")}
              className="btn-glass"
              style={iconBtnStyle}
              title="Queue (Q)"
            >
              <ListMusic size={16} />
            </button>
            <button
              onClick={toggleBeat}
              className={`btn-glass ${enableBeat ? "btn-glass-active" : ""}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "5px",
                padding: "6px 11px",
                borderRadius: "999px",
                fontSize: "0.74rem",
                fontWeight: 700,
              }}
              title="Toggle beat-reactive 3D background"
            >
              <Activity size={14} /> Beat
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <Volume2 size={17} style={{ opacity: 0.85 }} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                style={{ width: "clamp(54px, 4.8vw, 92px)" }}
              />
            </div>
            <button
              onClick={onExpand}
              className="btn-glass"
              style={iconBtnStyle}
              title="Fullscreen Now Playing (F)"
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