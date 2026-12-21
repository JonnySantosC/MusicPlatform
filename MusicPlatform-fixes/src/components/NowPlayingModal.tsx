import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronDown,
  ListMusic,
  Sliders,
  Shuffle,
  SkipBack,
  Play,
  Pause,
  SkipForward,
  Repeat,
  Repeat1,
  Heart,
  Mic2,
  Plus,
  Volume2,
  Download,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { pushToast } from "../utils/toast";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { SpectrumVisualizer } from "./SpectrumVisualizer";

interface NowPlayingModalProps {
  onClose: () => void;
  isMobile: boolean;
  onToggleDrawer: (tab: "queue" | "eq" | "fx") => void;
}

type LyricLine = {
  time: number | null;
  text: string;
};

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

function parseLyrics(raw: string): LyricLine[] {
  const lines = raw.split(/\r?\n/);
  const out: LyricLine[] = [];
  const tsRe = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of lines) {
    const matches = [...rawLine.matchAll(tsRe)];
    const text = rawLine.replace(tsRe, "").trim();
    if (!text) continue;

    if (matches.length > 0) {
      for (const m of matches) {
        const min = Number(m[1]);
        const sec = Number(m[2]);
        const fracStr = m[3] || "0";
        const frac = Number(`0.${fracStr.padEnd(3, "0")}`);
        out.push({ time: min * 60 + sec + frac, text });
      }
    } else {
      out.push({ time: null, text });
    }
  }

  out.sort((a, b) => {
    if (a.time === null && b.time === null) return 0;
    if (a.time === null) return 1;
    if (b.time === null) return -1;
    return a.time - b.time;
  });

  return out;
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
    progress,
    duration,
    volume,
    shuffle,
    repeat,
    favorites,
    fluidSensitivity,
    showSpectrum,
    showLyrics,
    showQueuePreview,
    compactMode,
    setIsPlaying,
    setCurrentIndex,
    toggleFavorite,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    setFluidSensitivity,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      currentIndex: s.currentIndex,
      isPlaying: s.isPlaying,
      progress: s.progress,
      duration: s.duration,
      volume: s.volume,
      shuffle: s.shuffle,
      repeat: s.repeat,
      favorites: s.favorites,
      fluidSensitivity: s.fluidSensitivity,
      showSpectrum: s.showSpectrum,
      showLyrics: s.showLyrics,
      showQueuePreview: s.showQueuePreview,
      compactMode: s.compactMode,
      setIsPlaying: s.setIsPlaying,
      setCurrentIndex: s.setCurrentIndex,
      toggleFavorite: s.toggleFavorite,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      setVolume: s.setVolume,
      setFluidSensitivity: s.setFluidSensitivity,
    }))
  );

  const currentTrack: Track | null = tracks[currentIndex] ?? null;
  const isLiked = currentTrack ? favorites.includes(currentTrack.id) : false;

  const [dragTime, setDragTime] = useState<number | null>(null);
  const [lyricsLines, setLyricsLines] = useState<LyricLine[]>([]);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false
  );
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);

  const displayProgress = dragTime ?? progress;

  // Tauri / standalone never changes at runtime — derive once instead of state.
  const isTauriOrStandalone = useMemo(() => {
    if (typeof window === "undefined") return false;
    const tauri = "__TAURI_INTERNALS__" in window || "__TAURI__" in window;
    const standalone = Boolean(
      window.matchMedia &&
        window.matchMedia("(display-mode: standalone)").matches
    );
    return tauri || standalone;
  }, []);

  useEffect(() => {
    const onFullscreenChange = () =>
      setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  // Load lyrics per track. All setState calls live inside async continuations.
  useEffect(() => {
    let cancelled = false;
    const track = currentTrack;

    queueMicrotask(() => {
      if (!cancelled) setLyricsLines([]);
    });

    if (!track) return;

    Promise.resolve()
      .then(() => {
        const inlineLyrics = (track as unknown as { lyrics?: string })?.lyrics;
        if (typeof inlineLyrics === "string" && inlineLyrics.trim()) {
          return parseLyrics(inlineLyrics);
        }
        const query = new URLSearchParams({
          title: track.title || "",
          artist: track.artist || "",
        });
        return fetch(`/api/lyrics?${query.toString()}`)
          .then((r) => (r.ok ? r.json() : null))
          .then(
            (data) => {
              const raw =
                data?.syncedLyrics ||
                data?.lyrics ||
                data?.plainLyrics ||
                data?.text ||
                "";
              return typeof raw === "string" && raw.trim()
                ? parseLyrics(raw)
                : [];
            }
          );
      })
      .then((lines) => {
        if (!cancelled) setLyricsLines(lines);
      })
      .catch(() => {
        if (!cancelled) setLyricsLines([]);
      });

    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Active lyric line is derived from playback position (no setState needed).
  // Pausing freezes progress, so the highlight freezes with it automatically.
  const activeLyricIndex = useMemo(() => {
    if (!lyricsLines.length) return -1;
    if (duration > 0 && progress <= 0.25) return -1;

    const hasTimestamps = lyricsLines.some((l) => l.time !== null);

    if (hasTimestamps) {
      if (duration <= 0) return -1;
      // Slight offset so the lyric highlights when the singer starts.
      const t = progress + 0.15;
      let idx = -1;
      for (let i = 0; i < lyricsLines.length; i++) {
        const lineTime = lyricsLines[i].time;
        if (lineTime !== null && lineTime <= t) {
          idx = i;
        } else if (lineTime !== null && lineTime > t) {
          break;
        }
      }
      return idx;
    }

    // Plain lyrics: intro/outro padding so it doesn't move before singing begins.
    if (duration <= 0) return 0;
    const intro = Math.min(Math.max(duration * 0.08, 6), 20, duration * 0.25);
    const outro = Math.min(duration * 0.08, 12);
    if (progress < intro) return 0;
    const usable = Math.max(1, duration - intro - outro);
    const ratio = Math.max(0, Math.min(1, (progress - intro) / usable));
    return Math.min(
      lyricsLines.length - 1,
      Math.floor(ratio * lyricsLines.length)
    );
  }, [lyricsLines, progress, duration]);

  // Scroll the active line into view (DOM only, no state).
  useEffect(() => {
    const container = lyricsScrollRef.current;
    if (!container) return;
    if (activeLyricIndex < 0) {
      if (container.scrollTop !== 0) container.scrollTop = 0;
      return;
    }
    const child = container.children[activeLyricIndex] as HTMLElement | undefined;
    if (child) {
      child.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activeLyricIndex]);

  const handleFluidChange = (value: number) => {
    // Store setter clamps to 0.4–2.2; keep the slider in the same range.
    setFluidSensitivity(Math.max(0.4, Math.min(2.2, value)));
  };

  const hideInstallButton = isFullscreen || isTauriOrStandalone;
  const showLyricsPanel = showLyrics && lyricsLines.length > 0;

  const miniQueueItems = useMemo(() => {
    if (!tracks.length) return [];
    const start = Math.max(0, currentIndex - 1);
    return tracks.slice(start, start + 6).map((t, i) => ({
      track: t,
      index: start + i,
    }));
  }, [tracks, currentIndex]);

  return (
    <>
      <motion.div
        className="now-playing-shell"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "12px",
            width: "100%",
            zIndex: 3,
            position: "relative",
          }}
        >
          <button
            onClick={onClose}
            className="btn-glass"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "8px",
              padding: "8px 16px",
              borderRadius: "999px",
              fontSize: "0.8rem",
              fontWeight: 600,
            }}
          >
            <ChevronDown size={15} /> Collapse Player
          </button>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "0.78rem",
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              opacity: 0.85,
              fontWeight: 600,
            }}
          >
            <span
              className={isPlaying ? "spin" : ""}
              style={{
                width: 16,
                height: 16,
                borderRadius: "50%",
                border: "1.5px solid rgba(255,255,255,0.75)",
                display: "grid",
                placeItems: "center",
                fontSize: 8,
              }}
            >
              ◉
            </span>
            NOW PLAYING
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              flexWrap: "wrap",
              justifyContent: "flex-end",
            }}
          >
            <button
              onClick={() => onToggleDrawer("queue")}
              className="btn-glass"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 14px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 600,
              }}
            >
              <ListMusic size={14} /> Queue
            </button>

            <button
              onClick={() => onToggleDrawer("fx")}
              className="btn-glass"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                padding: "7px 14px",
                borderRadius: "999px",
                fontSize: "0.78rem",
                fontWeight: 600,
              }}
            >
              <Sliders size={14} /> FX / EQ
            </button>

            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                fontSize: "0.74rem",
                opacity: 0.9,
                padding: "0 4px",
              }}
            >
              Fluid
              <input
                type="range"
                min={0.4}
                max={2.2}
                step={0.05}
                value={fluidSensitivity}
                onChange={(e) => handleFluidChange(Number(e.target.value))}
                aria-label="Fluid sensitivity"
                style={{ width: "72px" }}
              />
              <span
                style={{
                  fontSize: "0.7rem",
                  opacity: 0.8,
                  minWidth: "34px",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {fluidSensitivity.toFixed(2)}x
              </span>
            </label>

            {!hideInstallButton && (
              <button
                className="btn-glass btn-glass-active install-app-button"
                onClick={() =>
                  pushToast("Use your browser menu to install Aura Music", "info")
                }
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "6px",
                  padding: "7px 14px",
                  borderRadius: "999px",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                }}
              >
                <Download size={14} /> Install Aura Music App
              </button>
            )}
          </div>
        </div>

        <div
          className={
            showLyricsPanel ? "now-playing-center" : "now-playing-center no-lyrics"
          }
          style={
            compactMode
              ? { gap: "clamp(12px, 2vw, 36px)", paddingTop: 4, paddingBottom: 4 }
              : undefined
          }
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
            }}
          >
            <div
              className="now-playing-disc-stage"
              style={{
                position: "relative",
                width: isMobile
                  ? "min(240px, 68vw)"
                  : "clamp(220px, 22vw, 380px)",
                aspectRatio: "1 / 1",
                display: "grid",
                placeItems: "center",
              }}
            >
              <div
                className={`vinyl-disc ${isPlaying ? "playing" : ""}`}
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: "-8%",
                  borderRadius: "50%",
                  background:
                    "repeating-radial-gradient(circle at center, #111 0px, #111 3px, #1e1e1e 4px, #111 6px, #0b0b0b 10px)",
                  boxShadow:
                    "0 0 0 2px rgba(255,255,255,0.14), 0 22px 60px rgba(0,0,0,0.65)",
                  animation: isPlaying
                    ? "spin-disc 14s linear infinite"
                    : "none",
                  animationPlayState: isPlaying ? "running" : "paused",
                }}
              >
                {currentTrack?.coverUrl && (
                  <div
                    style={{
                      position: "absolute",
                      inset: "32%",
                      borderRadius: "50%",
                      overflow: "hidden",
                      border: "2px solid rgba(255,255,255,0.2)",
                    }}
                  >
                    <img
                      src={currentTrack.coverUrl}
                      alt=""
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                      }}
                    />
                  </div>
                )}
                <div
                  style={{
                    position: "absolute",
                    inset: "48.5%",
                    borderRadius: "50%",
                    background: "#05060f",
                    border: "2px solid rgba(255,255,255,0.35)",
                  }}
                />
              </div>

              <div
                className={`cover-3d ${isPlaying ? "is-playing" : ""}`}
                style={{
                  position: "relative",
                  zIndex: 2,
                  width: "82%",
                  aspectRatio: "1 / 1",
                  borderRadius: isMobile ? "22px" : "28px",
                  overflow: "hidden",
                  boxShadow: "0 24px 64px rgba(0,0,0,0.65)",
                  border: "1px solid rgba(255,255,255,0.25)",
                  animation: isPlaying
                    ? "disc-float 3.6s ease-in-out infinite, disc-glow 2.8s ease-in-out infinite"
                    : "none",
                }}
              >
                {currentTrack?.coverUrl ? (
                  <img
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    style={{
                      width: "100%",
                      height: "100%",
                      objectFit: "cover",
                      display: "block",
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: "100%",
                      height: "100%",
                      display: "grid",
                      placeItems: "center",
                      background: "rgba(255,255,255,0.08)",
                    }}
                  >
                    <Mic2 size={48} />
                  </div>
                )}
              </div>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: compactMode ? "12px" : "18px",
              width: "100%",
              maxWidth: "560px",
              margin: "0 auto",
            }}
          >
            <div>
              <h1
                style={{
                  fontSize: "clamp(1.7rem, 2.8vw, 3rem)",
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  lineHeight: 1.1,
                  marginBottom: "6px",
                }}
              >
                {currentTrack?.title || "Nothing Playing"}
              </h1>
              <div
                style={{
                  fontSize: "clamp(0.95rem, 1.2vw, 1.2rem)",
                  opacity: 0.8,
                }}
              >
                {currentTrack?.artist || "Aura Music"}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration || 1)}
                step={0.1}
                value={Math.min(displayProgress, duration || 1)}
                aria-label="Seek track"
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
                  fontSize: "0.76rem",
                  opacity: 0.78,
                }}
              >
                <span>{formatTime(displayProgress || 0)}</span>
                <span>{formatTime(duration || 0)}</span>
              </div>
            </div>

            {/* 16-Band Spectrum Bars: real FFT data from the audio engine */}
            {showSpectrum && (
              <SpectrumVisualizer height={64} isMobile={isMobile} />
            )}

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "12px",
                flexWrap: "wrap",
              }}
            >
              <button
                onClick={toggleShuffle}
                className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
                aria-label="Toggle shuffle"
                title="Shuffle"
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                <Shuffle size={16} />
              </button>

              <button
                onClick={prevTrack}
                className="btn-glass"
                aria-label="Previous track"
                title="Previous"
                style={{ width: 42, height: 42, borderRadius: "50%" }}
              >
                <SkipBack size={18} />
              </button>

              <button
                onClick={() => {
                  void audioEngine.unlock();
                  setIsPlaying(!isPlaying);
                }}
                aria-label={isPlaying ? "Pause" : "Play"}
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: "50%",
                  border: "none",
                  background: "#ffffff",
                  color: "#0a0a0f",
                  display: "grid",
                  placeItems: "center",
                  cursor: "pointer",
                  boxShadow: "0 10px 30px rgba(255,255,255,0.22)",
                }}
              >
                {isPlaying ? (
                  <Pause size={24} fill="#0a0a0f" />
                ) : (
                  <Play size={24} fill="#0a0a0f" />
                )}
              </button>

              <button
                onClick={nextTrack}
                className="btn-glass"
                aria-label="Next track"
                title="Next"
                style={{ width: 42, height: 42, borderRadius: "50%" }}
              >
                <SkipForward size={18} />
              </button>

              <button
                onClick={cycleRepeat}
                className={`btn-glass ${
                  repeat !== "off" ? "btn-glass-active" : ""
                }`}
                aria-label="Cycle repeat mode"
                title={`Repeat: ${repeat}`}
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                {repeat === "one" ? (
                  <Repeat1 size={16} />
                ) : (
                  <Repeat size={16} />
                )}
              </button>

              <button
                onClick={() => currentTrack && toggleFavorite(currentTrack)}
                className={`btn-glass ${isLiked ? "btn-glass-active" : ""}`}
                aria-label="Toggle favorite"
                title="Like"
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                <Heart size={16} fill={isLiked ? "#ff4d8d" : "none"} />
              </button>

              <button
                onClick={() => onToggleDrawer("queue")}
                className="btn-glass"
                aria-label="Open queue"
                title="Queue"
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                <ListMusic size={16} />
              </button>

              <button
                onClick={() => currentTrack && setPickerTrack(currentTrack)}
                className="btn-glass"
                aria-label="Add to playlist"
                title="Add to playlist"
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                <Plus size={16} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "10px",
                padding: "6px 14px",
                borderRadius: "999px",
                background: "rgba(255,255,255,0.06)",
                border: "1px solid rgba(255,255,255,0.12)",
                width: "fit-content",
                margin: "0 auto",
              }}
            >
              <Volume2 size={16} style={{ opacity: 0.85, flexShrink: 0 }} />
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={volume ?? 0.8}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="Volume"
                style={{ width: "150px" }}
              />
              <span
                style={{
                  fontSize: "0.74rem",
                  opacity: 0.75,
                  width: "32px",
                  textAlign: "right",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {Math.round((volume ?? 0.8) * 100)}%
              </span>
            </div>
          </div>

          {showLyricsPanel && (
            <div className="now-playing-lyrics">
              <div ref={lyricsScrollRef} className="lyrics-scroll">
                {lyricsLines.map((line, i) => {
                  const active = i === activeLyricIndex;
                  return (
                    <div
                      key={`${line.text}-${i}`}
                      style={{
                        fontSize: active
                          ? "clamp(1.15rem, 1.6vw, 1.65rem)"
                          : "clamp(0.95rem, 1.15vw, 1.22rem)",
                        fontWeight: active ? 800 : 500,
                        color: active
                          ? "#ffffff"
                          : "rgba(255,255,255,0.42)",
                        lineHeight: 1.35,
                        transition:
                          "color 200ms ease, font-size 200ms ease, opacity 200ms ease",
                      }}
                    >
                      {line.text}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen Mini Queue Strip */}
        {showQueuePreview && miniQueueItems.length > 0 && (
          <div className="mini-queue-strip" aria-label="Mini queue strip">
            {miniQueueItems.map(({ track, index }) => {
              const active = index === currentIndex;
              return (
                <button
                  key={`${track.id}-${index}`}
                  className={`mini-queue-pill ${active ? "active" : ""}`}
                  onClick={() => {
                    void audioEngine.unlock();
                    setCurrentIndex(index);
                    setIsPlaying(true);
                  }}
                  title={`${track.title} — ${track.artist}`}
                >
                  {track.coverUrl && (
                    <img src={track.coverUrl} alt="" />
                  )}
                  <span>{track.title}</span>
                </button>
              );
            })}
          </div>
        )}

        <div style={{ height: "4px" }} />
      </motion.div>

      {pickerTrack && (
        <PlaylistPickerModal
          track={pickerTrack}
          onClose={() => setPickerTrack(null)}
        />
      )}
    </>
  );
}
