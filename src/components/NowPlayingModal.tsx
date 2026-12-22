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
  Sparkles,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { ArtistLink, Quality } from "./SongActions";
import { drawLyricCard } from "../utils/lyricImage";
import { translateLyrics } from "../translate";
import { useSongSwipe } from "../useSwipe";
import { saveCanvas } from "../utils/recapImage";
import { artistName } from "../store/blocking";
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
    playbackRate,
    spectrumBarsOn,
    lyricsColumnOn,
    miniQueueStripOn,
    compactMode,
    setFluidSensitivity,
    setIsPlaying,
    setCurrentIndex,
    setPlaybackRate,
    toggleFavorite,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    setVolume,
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
      playbackRate: s.playbackRate,
      spectrumBarsOn: s.showSpectrum,
      lyricsColumnOn: s.showLyrics,
      miniQueueStripOn: s.showQueuePreview,
      compactMode: s.compactMode,
      setFluidSensitivity: s.setFluidSensitivity,
      setIsPlaying: s.setIsPlaying,
      setCurrentIndex: s.setCurrentIndex,
      setPlaybackRate: s.setPlaybackRate,
      toggleFavorite: s.toggleFavorite,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
      toggleShuffle: s.toggleShuffle,
      cycleRepeat: s.cycleRepeat,
      setVolume: s.setVolume,
    }))
  );

  const currentTrack: Track | null = tracks[currentIndex] ?? null;
  const isLiked = currentTrack ? favorites.includes(currentTrack.id) : false;

  const [lyricsLines, setLyricsLines] = useState<LyricLine[]>([]);
  const swipe = useSongSwipe();
  const lyricOffset = usePlayerStore((s) =>
    currentTrack ? s.lyricOffsets[currentTrack.id] ?? 0 : 0
  );
  const setLyricOffset = usePlayerStore((s) => s.setLyricOffset);
  const singMode = usePlayerStore((s) => s.singMode);
  const synced = lyricsLines.some((l) => l.time !== null);
  const [activeLyricIndex, setActiveLyricIndex] = useState<number>(-1);
  // Translations belong to the lyrics they were made from.
  const [translation, setTranslation] = useState<{ of: unknown; lines: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const translated = translation?.of === lyricsLines ? translation.lines : null;
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const spiral = usePlayerStore((s) => s.backgroundStyle === "spiral");
  // Hides the player so only the animation shows; any tap or key brings it back.
  const [visualsOnly, setVisualsOnly] = useState(false);
  useEffect(() => {
    if (!visualsOnly) return;
    const show = () => setVisualsOnly(false);
    window.addEventListener("keydown", show);
    return () => window.removeEventListener("keydown", show);
  }, [visualsOnly]);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);

  // Load lyrics (prefer syncedLyrics / timestamped LRC)
  useEffect(() => {
    let cancelled = false;
    const trackId = currentTrack?.id ?? null;
    if (lastTrackIdRef.current !== trackId) {
      lastTrackIdRef.current = trackId;
      setLyricsLines([]);
      setActiveLyricIndex(-1);
      if (lyricsScrollRef.current) lyricsScrollRef.current.scrollTop = 0;
    }

    if (!currentTrack) return;

    const inlineLyrics = (currentTrack as unknown as { lyrics?: string })
      ?.lyrics;
    if (typeof inlineLyrics === "string" && inlineLyrics.trim()) {
      const parsed = parseLyrics(inlineLyrics);
      if (parsed.length) {
        setLyricsLines(parsed);
        setActiveLyricIndex(-1);
        return;
      }
    }

    const query = new URLSearchParams({
      title: currentTrack.title || "",
      artist: currentTrack.artist || "",
    });

    fetch(`/api/lyrics?${query.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const raw =
          data.syncedLyrics ||
          data.lyrics ||
          data.plainLyrics ||
          data.text ||
          "";
        if (typeof raw === "string" && raw.trim()) {
          const parsed = parseLyrics(raw);
          if (parsed.length) {
            setLyricsLines(parsed);
            setActiveLyricIndex(-1);
          }
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [currentTrack]);

  // Keep the screen awake while music is playing in the fullscreen player
  // (mobile / PWA). Released automatically on pause or when modal closes.
  useEffect(() => {
    if (!isPlaying) return;

    type SentinelLike = { release: () => Promise<void>; released: boolean };
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<SentinelLike> };
    };
    if (!nav.wakeLock) return;

    let sentinel: SentinelLike | null = null;
    let cancelled = false;

    const request = () => {
      try {
        nav
          .wakeLock!.request("screen")
          .then((s) => {
            if (cancelled) {
              s.release().catch(() => {});
              return;
            }
            sentinel = s;
          })
          .catch(() => {});
      } catch {}
    };

    const onVisibility = () => {
      if (
        document.visibilityState === "visible" &&
        (!sentinel || sentinel.released)
      ) {
        request();
      }
    };

    request();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisibility);
      if (sentinel && !sentinel.released) {
        try {
          sentinel.release().catch(() => {});
        } catch {}
      }
      sentinel = null;
    };
  }, [isPlaying]);

  // Sync lyrics to playback accurately
  useEffect(() => {
    if (!lyricsLines.length) return;

    const container = lyricsScrollRef.current;
    const hasTimestamps = lyricsLines.some((l) => l.time !== null);

    // Reset right when a new song starts / progress is near 0
    if (duration <= 0 || progress <= 0.25) {
      if (progress <= 0.25) {
        setActiveLyricIndex(-1);
        if (container) container.scrollTop = 0;
      }
      return;
    }

    let idx = -1;

    if (hasTimestamps) {
      // Wait for real timestamp; slight offset so lyric highlights when singer starts
      const t = progress + 0.15 + lyricOffset;
      for (let i = 0; i < lyricsLines.length; i++) {
        const lineTime = lyricsLines[i].time;
        if (lineTime !== null && lineTime <= t) {
          idx = i;
        } else if (lineTime !== null && lineTime > t) {
          break;
        }
      }
      // If song hasn't reached first timestamp yet, do not scroll ahead
      if (idx < 0) {
        setActiveLyricIndex(-1);
        if (container) container.scrollTop = 0;
        return;
      }
    } else {
      // Plain lyrics: add intro/outro padding so it doesn't move before singing begins
      const intro = Math.min(Math.max(duration * 0.08, 6), 20, duration * 0.25);
      const outro = Math.min(duration * 0.08, 12);
      if (progress < intro) {
        setActiveLyricIndex(0);
        if (container) container.scrollTop = 0;
        return;
      }
      const usable = Math.max(1, duration - intro - outro);
      const ratio = Math.max(0, Math.min(1, (progress - intro) / usable));
      idx = Math.min(
        lyricsLines.length - 1,
        Math.floor(ratio * lyricsLines.length)
      );
    }

    setActiveLyricIndex(idx);

    if (container && idx >= 0) {
      const child = container.children[idx] as HTMLElement | undefined;
      if (child) {
        // Move only the lyrics: scrollIntoView would also scroll the whole player.
        const box = container.getBoundingClientRect();
        const line = child.getBoundingClientRect();
        container.scrollTo({
          top: container.scrollTop + (line.top - box.top) - (box.height - line.height) / 2,
          behavior: "smooth",
        });
      }
    }
  }, [progress, duration, lyricsLines, currentTrack?.id, lyricOffset]);

  const showLyrics = lyricsColumnOn && lyricsLines.length > 0;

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
        className={`now-playing-shell ${visualsOnly ? "visuals-only" : ""}`}
        onClick={() => {
          if (visualsOnly) setVisualsOnly(false);
        }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
      >
        {visualsOnly && <div className="visuals-hint">Tap or press any key to show the player</div>}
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
            aria-label="Collapse Player"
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
            <ChevronDown size={15} /> <span className="now-playing-collapse-text">Collapse Player</span>
          </button>

          <div
            className="now-playing-label"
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
            {spiral && (
              <button
                onClick={() => setVisualsOnly(true)}
                className="btn-glass"
                title="Show only the animation"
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
                <Sparkles size={14} /> Visuals Only
              </button>
            )}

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
              className="now-playing-fluid"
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
                onChange={(e) => setFluidSensitivity(Number(e.target.value))}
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

          </div>
        </div>

        <div
          className={
            showLyrics ? "now-playing-center" : "now-playing-center no-lyrics"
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
              {...swipe}
              style={{
                ...swipe.style,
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
                {currentTrack ? <ArtistLink artist={currentTrack.artist} /> : "Aura Music"}{" "}
                <Quality value={currentTrack?.quality} />
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <input
                type="range"
                min={0}
                max={Math.max(1, duration || 1)}
                step={0.1}
                value={Math.min(progress || 0, duration || 0)}
                onChange={(e) => audioEngine.seek(Number(e.target.value))}
                aria-label="Seek track"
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
                <span>{formatTime(progress || 0)}</span>
                <span>{formatTime(duration || 0)}</span>
              </div>
            </div>

            {/* Live 16-band analyser (Settings toggle, desktop only) */}
            {spectrumBarsOn && <SpectrumVisualizer isMobile={isMobile} />}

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

              <button
                onClick={() => {
                  usePlayerStore.getState().toggleSingMode();
                  if (!singMode) pushToast("Sing mode: voice turned down (works on stereo songs)", "info");
                }}
                className={`btn-glass ${singMode ? "btn-glass-active" : ""}`}
                aria-label="Sing mode"
                aria-pressed={singMode}
                title="Sing mode: turn the lead voice down"
                style={{ width: 38, height: 38, borderRadius: "50%" }}
              >
                <Mic2 size={16} />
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

            {/* Playback speed (Apple Music / podcast style) */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: "6px",
                flexWrap: "wrap",
              }}
            >
              {[0.75, 1, 1.25, 1.5, 2].map((rate) => (
                <button
                  key={rate}
                  onClick={() => setPlaybackRate(rate)}
                  className={`btn-glass ${
                    playbackRate === rate ? "btn-glass-active" : ""
                  }`}
                  aria-label={`Playback speed ${rate}x`}
                  title="Playback speed"
                  style={{
                    padding: "4px 10px",
                    borderRadius: "999px",
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    fontVariantNumeric: "tabular-nums",
                    opacity: playbackRate === rate ? 1 : 0.72,
                  }}
                >
                  {rate === 1 ? "1×" : `${rate}×`}
                </button>
              ))}
            </div>
          </div>

          {showLyrics && (
            <div className="now-playing-lyrics">
              {currentTrack && (
                <div className="lyrics-timing" role="group" aria-label="Lyrics timing">
                  {synced && (
                  <>
                  <button
                    className="btn-glass"
                    onClick={() => setLyricOffset(currentTrack.id, lyricOffset - 0.5)}
                    title="Lyrics are running early: show them later"
                  >
                    Later
                  </button>
                  <span aria-live="polite">
                    {lyricOffset === 0
                      ? "Lyrics timing"
                      : `${Math.abs(lyricOffset)} s ${lyricOffset > 0 ? "sooner" : "later"}`}
                  </span>
                  <button
                    className="btn-glass"
                    onClick={() => setLyricOffset(currentTrack.id, lyricOffset + 0.5)}
                    title="Lyrics are running late: show them sooner"
                  >
                    Sooner
                  </button>
                  {lyricOffset !== 0 && (
                    <button className="btn-glass" onClick={() => setLyricOffset(currentTrack.id, 0)}>
                      Reset
                    </button>
                  )}
                  </>
                  )}
                  <button
                    className={`btn-glass ${translated ? "btn-glass-active" : ""}`}
                    aria-pressed={Boolean(translated)}
                    disabled={translating || !lyricsLines.length}
                    title="Show a translation under each line"
                    onClick={async () => {
                      if (translated) return setTranslation(null);
                      setTranslating(true);
                      try {
                        const lines = await translateLyrics(lyricsLines.map((l) => l.text));
                        setTranslation({ of: lyricsLines, lines });
                      } catch (err) {
                        pushToast(err instanceof Error ? err.message : "Translation failed.", "warn");
                      } finally {
                        setTranslating(false);
                      }
                    }}
                  >
                    {translating ? "Translating..." : "Translate"}
                  </button>
                  <button
                    className="btn-glass"
                    title="Save these lines as a picture"
                    onClick={async () => {
                      const from = Math.max(0, activeLyricIndex);
                      const card = drawLyricCard(
                        lyricsLines.slice(from, from + 3).map((l) => l.text),
                        currentTrack.title,
                        artistName(currentTrack.artist)
                      );
                      const ok = await saveCanvas(card, "aura-lyrics.png");
                      pushToast(ok ? "Lyric card saved to your downloads" : "Could not make the picture.", ok ? "success" : "warn");
                    }}
                  >
                    Share
                  </button>
                </div>
              )}
              <div ref={lyricsScrollRef} className="lyrics-scroll">
                {lyricsLines.map((line, i) => {
                  const active = i === activeLyricIndex;
                  const seekable = line.time !== null;
                  return (
                    <div
                      key={`${line.text}-${i}`}
                      onClick={() => {
                        if (seekable) {
                          audioEngine.seek(Math.max(0, (line.time ?? 0) - 0.15 - lyricOffset));
                        }
                      }}
                      title={
                        seekable ? `Jump to ${formatTime(line.time ?? 0)}` : undefined
                      }
                      style={{
                        cursor: seekable ? "pointer" : "default",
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
                      {translated?.[i] && translated[i] !== line.text && (
                        <div className="lyric-translation">{translated[i]}</div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Fullscreen Mini Queue Strip */}
        {miniQueueStripOn && miniQueueItems.length > 0 && (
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