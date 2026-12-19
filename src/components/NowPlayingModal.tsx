import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronDown,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Activity,
  Disc3,
  Heart,
  ListPlus,
  ListEnd,
  Mic2,
  Plus,
  ListMusic,
  SlidersHorizontal,
  Shuffle,
  Repeat,
  Repeat1,
} from "lucide-react";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { SpectrumVisualizer } from "./SpectrumVisualizer";

function formatTime(sec: number) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface LyricLine {
  time: number;
  text: string;
}

function parseSyncedLyrics(raw: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = /^\[(\d{2}):(\d{2})(?:\.(\d{2,3}))?\](.*)$/.exec(line.trim());
    if (!m) continue;
    const min = parseInt(m[1], 10);
    const sec = parseInt(m[2], 10);
    const frac = m[3] ? parseInt(m[3].padEnd(3, "0"), 10) / 1000 : 0;
    const text = m[4].trim();
    if (text) lines.push({ time: min * 60 + sec + frac, text });
  }
  return lines.sort((a, b) => a.time - b.time);
}

interface NowPlayingModalProps {
  onClose: () => void;
  isMobile: boolean;
  onToggleDrawer: (tab: "queue" | "eq" | "fx") => void;
}

export function NowPlayingModal({
  onClose,
  isMobile,
  onToggleDrawer,
}: NowPlayingModalProps) {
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
    fluidSensitivity,
    shuffle,
    repeat,
    favorites,
    showSpectrum,
    showLyrics,
    showQueuePreview,
    iosLiquidGlass,
    compactMode,
    playbackRate,
    setIsPlaying,
    setVolume,
    toggleBeat,
    toggleShuffle,
    cycleRepeat,
    setFluidSensitivity,
    toggleFavorite,
    playNext,
    addToQueue,
    nextTrack,
    prevTrack,
  } = usePlayerStore();

  const [dragTime, setDragTime] = useState<number | null>(null);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string | null>(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);

  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const swipeStartY = useRef<number | null>(null);
  const coverRef = useRef<HTMLImageElement | null>(null);

  const track = tracks[currentIndex];

  // All hooks BEFORE any early return
  useEffect(() => {
    if (!track) return;
    let cancelled = false;
    setLyrics([]);
    setPlainLyrics(null);
    setLyricsLoading(true);

    const params = new URLSearchParams({
      artist: track.artist || "",
      title: track.title || "",
      duration: String(Math.round(track.duration || duration || 0)),
    });

    fetch(`/api/lyrics?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("lyrics"))))
      .then((data) => {
        if (cancelled) return;
        if (data.syncedLyrics) {
          setLyrics(parseSyncedLyrics(data.syncedLyrics));
        } else if (data.plainLyrics) {
          setPlainLyrics(data.plainLyrics);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [track?.id, track?.title, track?.artist, track?.duration, duration]);

  const displayProgress = dragTime ?? progress;

  let activeLyricIdx = -1;
  if (track && lyrics.length > 0) {
    for (let i = 0; i < lyrics.length; i++) {
      if (displayProgress >= lyrics[i].time) activeLyricIdx = i;
      else break;
    }
    if (activeLyricIdx < 0) activeLyricIdx = 0;
  }

  useEffect(() => {
    const container = lyricsScrollRef.current;
    const activeEl = activeLineRef.current;
    if (!container || !activeEl || !showLyrics || !track) return;
    const targetTop =
      activeEl.offsetTop - container.clientHeight / 2 + activeEl.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, targetTop), behavior: "smooth" });
  }, [activeLyricIdx, lyrics.length, showLyrics, track?.id]);

  if (!track) return null;

  const isFav = favorites.includes(track.id);
  const showSpectrumNow = showSpectrum && !isMobile;

  return (
    <>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-label="Now Playing"
        initial={{ opacity: 0, y: 24 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: 24 }}
        transition={{ type: "spring", stiffness: 280, damping: 28 }}
        className={`now-playing-shell ${iosLiquidGlass ? "liquid-glass-ios" : ""} ${
          compactMode ? "compact-mode" : ""
        }`}
        onPointerDown={(e) => {
          if (isMobile) swipeStartY.current = e.clientY;
        }}
        onPointerUp={(e) => {
          if (isMobile && swipeStartY.current !== null) {
            const delta = e.clientY - swipeStartY.current;
            swipeStartY.current = null;
            if (delta > 90) onClose();
          }
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            width: "100%",
            maxWidth: "min(96vw, 2300px)",
            margin: "0 auto",
            position: "relative",
            zIndex: 3,
            flexWrap: "wrap",
          }}
        >
          <button
            onClick={onClose}
            className="btn-glass"
            aria-label="Collapse player"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              padding: "0.55rem 1rem",
              borderRadius: "999px",
              fontSize: "clamp(0.78rem, 0.85vw, 1rem)",
            }}
          >
            <ChevronDown size={17} />
            Collapse Player
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "clamp(0.75rem, 0.8vw, 0.95rem)",
              opacity: 0.82,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            <Disc3 size={15} />
            Now Playing
            {playbackRate !== 1 && ` · ${playbackRate}x`}
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
            }}
          >
            <button
              onClick={() => onToggleDrawer("queue")}
              className="btn-glass"
              style={topBarPill}
              aria-label="Toggle queue"
              title="Queue (Q)"
            >
              <ListMusic size={15} /> Queue
            </button>
            <button
              onClick={() => onToggleDrawer("fx")}
              className="btn-glass"
              style={topBarPill}
              aria-label="Toggle equalizer and effects"
              title="EQ & Spatial FX"
            >
              <SlidersHorizontal size={15} /> FX / EQ
            </button>

            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.74rem",
                opacity: 0.9,
              }}
              title="3D Background Beat Sensitivity"
            >
              Fluid
              <input
                type="range"
                min={0.5}
                max={2}
                step={0.05}
                value={fluidSensitivity}
                onChange={(e) => setFluidSensitivity(Number(e.target.value))}
                style={{ width: "62px" }}
                aria-label="Fluid beat sensitivity"
              />
            </label>

            <button
              onClick={toggleBeat}
              className={`btn-glass ${enableBeat ? "btn-glass-active" : ""}`}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                padding: "0.5rem 0.9rem",
                borderRadius: "999px",
                fontSize: "clamp(0.74rem, 0.8vw, 0.92rem)",
              }}
              aria-pressed={enableBeat}
            >
              <Activity size={15} />
              Beat: {enableBeat ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        <div className={`now-playing-center ${!showLyrics ? "no-lyrics" : ""}`}>
          <div
            style={{ perspective: "1000px", justifySelf: "center" }}
            onPointerMove={(e) => {
              const el = coverRef.current;
              if (!el) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const nx = (e.clientX - rect.left) / rect.width - 0.5;
              const ny = (e.clientY - rect.top) / rect.height - 0.5;
              el.style.transform = `rotateX(${(-ny * 14).toFixed(2)}deg) rotateY(${(nx * 16).toFixed(2)}deg)`;
            }}
            onPointerLeave={() => {
              if (coverRef.current) {
                coverRef.current.style.transform = "rotateX(0deg) rotateY(0deg)";
              }
            }}
          >
            <motion.img
              ref={coverRef}
              layoutId="album-cover-morph"
              src={track.coverUrl}
              alt={track.title}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="cover-3d"
              style={{
                width: compactMode
                  ? "clamp(190px, 21vw, 400px)"
                  : "clamp(220px, 25vw, 520px)",
                height: compactMode
                  ? "clamp(190px, 21vw, 400px)"
                  : "clamp(220px, 25vw, 520px)",
                maxHeight: compactMode ? "44vh" : "54vh",
                borderRadius: "clamp(18px, 1.8vw, 32px)",
                objectFit: "cover",
                boxShadow: "0 28px 90px rgba(0,0,0,0.75)",
                transform: "rotateX(0deg) rotateY(0deg)",
              }}
            />
          </div>

          <div style={{ width: "100%", maxWidth: "680px", minWidth: 0 }}>
            <motion.h1
              key={track.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              style={{
                fontSize: compactMode
                  ? "clamp(1.3rem, 2.1vw, 2.5rem)"
                  : "clamp(1.5rem, 2.6vw, 3.2rem)",
                marginBottom: "0.3rem",
                lineHeight: 1.12,
              }}
            >
              {track.title}
            </motion.h1>
            <p
              style={{
                fontSize: "clamp(0.95rem, 1.25vw, 1.45rem)",
                opacity: 0.82,
                marginBottom: "clamp(10px, 1.6vh, 22px)",
              }}
            >
              {track.artist}
              {buffering && isPlaying ? ` · ${bufferingText || "Buffering..."}` : ""}
            </p>

            <input
              type="range"
              min={0}
              max={duration > 0 ? duration : 1}
              step={0.1}
              value={Math.min(displayProgress, duration || 1)}
              disabled={duration <= 0}
              aria-label="Seek"
              onPointerDown={() => setDragTime(progress)}
              onChange={(e) => setDragTime(Number(e.target.value))}
              onPointerUp={(e) => {
                const next = Number((e.target as HTMLInputElement).value);
                setDragTime(null);
                audioEngine.seek(next);
              }}
              onKeyUp={(e) => {
                const next = Number((e.target as HTMLInputElement).value);
                setDragTime(null);
                audioEngine.seek(next);
              }}
              style={{ width: "100%" }}
            />
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "clamp(0.75rem, 0.82vw, 0.95rem)",
                opacity: 0.8,
                marginTop: "0.25rem",
                marginBottom: "clamp(10px, 1.6vh, 22px)",
              }}
            >
              <span>{formatTime(displayProgress)}</span>
              <span>{formatTime(duration)}</span>
            </div>

            {showSpectrumNow && (
              <div style={{ marginBottom: "clamp(12px, 1.8vh, 24px)" }}>
                <SpectrumVisualizer height={64} isMobile={isMobile} />
              </div>
            )}

            <div
              className="now-playing-controls"
              style={{
                display: "flex",
                alignItems: "center",
                gap: "clamp(8px, 1vw, 16px)",
                flexWrap: "wrap",
              }}
            >
              <button
                onClick={toggleShuffle}
                className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
                style={smallActionBtn}
                aria-label="Toggle shuffle"
                title={`Shuffle: ${shuffle ? "ON" : "OFF"}`}
              >
                <Shuffle size={16} />
              </button>

              <button
                onClick={prevTrack}
                className="btn-glass"
                style={bigIconBtn}
                aria-label="Previous track"
              >
                <SkipBack size={22} />
              </button>

              <motion.button
                whileTap={{ scale: 0.92 }}
                whileHover={{ scale: 1.05 }}
                onClick={() => {
                  void audioEngine.unlock();
                  setIsPlaying(!isPlaying);
                }}
                aria-label={isPlaying ? "Pause" : "Play"}
                style={{
                  width: "clamp(52px, 4.2vw, 74px)",
                  height: "clamp(52px, 4.2vw, 74px)",
                  borderRadius: "50%",
                  border: "1px solid rgba(255,255,255,0.7)",
                  background: "#ffffff",
                  color: "#0a0a0f",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  boxShadow: "0 0 32px rgba(255,255,255,0.5)",
                }}
              >
                {isPlaying ? (
                  <Pause size={24} fill="#0a0a0f" />
                ) : (
                  <Play size={24} fill="#0a0a0f" style={{ marginLeft: "2px" }} />
                )}
              </motion.button>

              <button
                onClick={nextTrack}
                className="btn-glass"
                style={bigIconBtn}
                aria-label="Next track"
              >
                <SkipForward size={22} />
              </button>

              <button
                onClick={cycleRepeat}
                className={`btn-glass ${repeat !== "off" ? "btn-glass-active" : ""}`}
                style={smallActionBtn}
                aria-label="Cycle repeat mode"
                title={`Repeat: ${repeat === "off" ? "OFF" : repeat === "all" ? "ALL" : "ONE"}`}
              >
                {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
              </button>

              <button
                onClick={() => toggleFavorite(track)}
                className={`btn-glass ${isFav ? "btn-glass-active" : ""}`}
                style={{
                  ...smallActionBtn,
                  color: isFav ? "#ff6b9d" : "#ffffff",
                }}
                aria-label="Favorite"
              >
                <Heart size={16} fill={isFav ? "#ff6b9d" : "none"} />
              </button>

              <button
                onClick={() => playNext(track)}
                className="btn-glass"
                style={smallActionBtn}
                aria-label="Play next"
              >
                <ListEnd size={16} />
              </button>

              <button
                onClick={() => addToQueue(track)}
                className="btn-glass"
                style={smallActionBtn}
                aria-label="Add to queue"
              >
                <ListPlus size={16} />
              </button>

              <button
                onClick={() => setPickerOpen(true)}
                className="btn-glass"
                style={smallActionBtn}
                aria-label="Add to playlist"
              >
                <Plus size={16} />
              </button>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  marginLeft: "auto",
                }}
              >
                <Volume2 size={17} style={{ opacity: 0.85 }} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={volume}
                  aria-label="Volume"
                  onChange={(e) => setVolume(Number(e.target.value))}
                  style={{ width: "clamp(68px, 5.5vw, 115px)" }}
                />
              </div>
            </div>
          </div>

          {showLyrics && (
            <div className="now-playing-lyrics">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  fontSize: "clamp(0.74rem, 0.8vw, 0.92rem)",
                  opacity: 0.72,
                  fontWeight: 600,
                  marginBottom: "6px",
                  paddingLeft: "4px",
                }}
              >
                <Mic2 size={15} />
                Lyrics
              </div>

              <div ref={lyricsScrollRef} className="lyrics-scroll">
                {lyricsLoading ? (
                  <div style={{ fontSize: "0.95rem", opacity: 0.65 }}>
                    Loading synced lyrics...
                  </div>
                ) : lyrics.length > 0 ? (
                  lyrics.map((l, i) => {
                    const active = i === activeLyricIdx;
                    return (
                      <div
                        key={`${l.time}-${i}`}
                        ref={active ? activeLineRef : undefined}
                        onClick={() => audioEngine.seek(l.time)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            audioEngine.seek(l.time);
                          }
                        }}
                        style={{
                          fontSize: active
                            ? "clamp(1.15rem, 1.65vw, 2.15rem)"
                            : "clamp(0.92rem, 1.15vw, 1.45rem)",
                          fontWeight: active ? 800 : 600,
                          color: active ? "#ffffff" : "rgba(255,255,255,0.48)",
                          textShadow: active
                            ? "0 2px 24px rgba(0,0,0,0.85)"
                            : "0 1px 10px rgba(0,0,0,0.5)",
                          transition:
                            "color 260ms ease, font-size 260ms ease, opacity 260ms ease",
                          lineHeight: 1.32,
                          cursor: "pointer",
                        }}
                      >
                        {l.text}
                      </div>
                    );
                  })
                ) : plainLyrics ? (
                  <div
                    style={{
                      fontSize: "clamp(0.95rem, 1.15vw, 1.35rem)",
                      lineHeight: 1.55,
                      whiteSpace: "pre-wrap",
                      opacity: 0.86,
                      fontWeight: 500,
                    }}
                  >
                    {plainLyrics}
                  </div>
                ) : (
                  <div style={{ fontSize: "0.9rem", opacity: 0.6 }}>
                    No lyrics found for this track.
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {showQueuePreview && tracks.length > 0 && (
          <div
            style={{
              display: "flex",
              gap: "8px",
              overflowX: "auto",
              paddingTop: "4px",
              width: "100%",
              maxWidth: "min(96vw, 2300px)",
              margin: "0 auto",
              position: "relative",
              zIndex: 3,
            }}
          >
            {tracks.map((t, idx) => (
              <button
                key={t.id}
                onClick={() => {
                  void audioEngine.unlock();
                  usePlayerStore.getState().setCurrentIndex(idx);
                  usePlayerStore.getState().setIsPlaying(true);
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  padding: "5px 10px 5px 5px",
                  borderRadius: "10px",
                  border:
                    idx === currentIndex
                      ? "1px solid rgba(255,255,255,0.55)"
                      : "1px solid rgba(255,255,255,0.12)",
                  background:
                    idx === currentIndex
                      ? "rgba(255,255,255,0.2)"
                      : "rgba(0,0,0,0.34)",
                  color: "white",
                  cursor: "pointer",
                  flexShrink: 0,
                }}
              >
                <img
                  src={t.coverUrl}
                  alt=""
                  style={{
                    width: "28px",
                    height: "28px",
                    borderRadius: "7px",
                    objectFit: "cover",
                  }}
                />
                <span
                  style={{
                    fontSize: "0.76rem",
                    fontWeight: 600,
                    maxWidth: "140px",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {t.title}
                </span>
              </button>
            ))}
          </div>
        )}
      </motion.div>

      {pickerOpen && (
        <PlaylistPickerModal
          track={track}
          onClose={() => setPickerOpen(false)}
        />
      )}
    </>
  );
}

const bigIconBtn: React.CSSProperties = {
  width: "clamp(36px, 2.8vw, 46px)",
  height: "clamp(36px, 2.8vw, 46px)",
  borderRadius: "50%",
  padding: 0,
};

const smallActionBtn: React.CSSProperties = {
  width: "clamp(31px, 2.3vw, 39px)",
  height: "clamp(31px, 2.3vw, 39px)",
  borderRadius: "50%",
  padding: 0,
};

const topBarPill: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "6px",
  padding: "0.5rem 0.9rem",
  borderRadius: "999px",
  fontSize: "clamp(0.74rem, 0.8vw, 0.92rem)",
  fontWeight: 600,
};