import { useEffect, useMemo, useState } from "react";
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
import { useLyrics } from "../lyrics";
import { LyricsPanel } from "./LyricsPanel";
import { FullSeek } from "./SeekBar";
import { VisualsOverlay } from "./VisualsOverlay";
import { useVisualsOnly } from "../useVisualsOnly";
import { useSongSwipe } from "../useSwipe";
import { pushToast } from "../utils/toast";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { SpectrumVisualizer } from "./SpectrumVisualizer";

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

  const lyricsLines = useLyrics(currentTrack);
  const swipe = useSongSwipe();
  const singMode = usePlayerStore((s) => s.singMode);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const spiral = usePlayerStore((s) => s.backgroundStyle === "spiral");
  // Hides the player so only the animation shows.
  const [visualsOnly, setVisualsOnly] = useVisualsOnly(spiral);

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
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
      >
        {visualsOnly && currentTrack && (
          <VisualsOverlay track={currentTrack} lines={lyricsLines} onExit={() => setVisualsOnly(false)} />
        )}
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

            <FullSeek />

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

          {showLyrics && currentTrack && <LyricsPanel key={currentTrack.id} track={currentTrack} lines={lyricsLines} />}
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