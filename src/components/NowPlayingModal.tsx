import { canCrossfade, crossfade } from "../transition";
import { useState } from "react";
import { motion } from "framer-motion";
import {
  ChevronDown,
  WifiOff,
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
  Car,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { ArtistLink, Quality } from "./SongActions";
import { useLyrics } from "../lyrics";
import { MusicVideo, SongOrVideo } from "./MusicVideo";
import { SkipBy } from "./SkipBy";
import { bookmarkNow } from "../bookmarks";
import { rateOf } from "../speed";
import { LyricsPanel } from "./LyricsPanel";
import { FullSeek } from "./SeekBar";
import { VisualsOverlay } from "./VisualsOverlay";
import { useVisualsOnly } from "../useVisualsOnly";
import { useSongSwipe, useSwipeDown } from "../useSwipe";
import { useDoubleTapLike } from "../useDoubleTapLike";
import { useWakeLock } from "../useWakeLock";
import { useUiStore } from "../store/ui";
import { useOnline } from "../useOnline";
import { pushToast } from "../utils/toast";
import { PlaylistPickerModal } from "./PlaylistPickerModal";
import { SpectrumVisualizer } from "./SpectrumVisualizer";
import { tr } from "../i18n";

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
    compactMode,
    setFluidSensitivity,
    setIsPlaying,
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
      playbackRate: rateOf(s),
      spectrumBarsOn: s.showSpectrum,
      lyricsColumnOn: s.showLyrics,
      compactMode: s.compactMode,
      setFluidSensitivity: s.setFluidSensitivity,
      setIsPlaying: s.setIsPlaying,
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
  // Podcasts and audiobooks: skipping seconds matters, shuffle and repeat do not.
  const spoken = currentTrack?.source === "podcast";

  const lyrics = useLyrics(currentTrack);
  const online = useOnline();
  // Videos come from the computer: none with Offline Only on.
  const hasVideo = usePlayerStore((s) => !s.offlineOnly) && Boolean(currentTrack && (!currentTrack.source || currentTrack.source === "youtube"));
  const showVideo = useUiStore((s) => s.videoOn) && hasVideo;
  const swipe = useSongSwipe();
  const { pop, onTap: likeOnDoubleTap } = useDoubleTapLike(currentTrack);
  const swipeClose = useSwipeDown(onClose);
  const singMode = usePlayerStore((s) => s.singMode);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const spiral = usePlayerStore((s) => s.backgroundStyle === "spiral");
  // Hides the player so only the animation shows.
  const [visualsOnly, setVisualsOnly] = useVisualsOnly(spiral);

  // Keep the screen on while music plays in the full-screen player.
  useWakeLock(isPlaying);

  const showLyrics = lyricsColumnOn && lyrics.lines.length > 0;

  return (
    <>
      <motion.div
        className={`now-playing-shell ${visualsOnly ? "visuals-only" : ""}`}
        // Where the browser cross-fades the two screens itself, a second fade
        // here would only get in its way.
        initial={canCrossfade() ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: canCrossfade() ? 0 : 0.22 } }}
        {...(visualsOnly ? {} : swipeClose)}
      >
        {visualsOnly && currentTrack && (
          <VisualsOverlay track={currentTrack} lyrics={lyrics} onExit={() => crossfade(() => setVisualsOnly(false))} />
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
            aria-label={tr("Collapse Player")}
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
            <ChevronDown size={15} /> <span className="now-playing-collapse-text">{tr("Collapse Player")}</span>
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
            {tr("NOW PLAYING")}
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
                onClick={() => crossfade(() => setVisualsOnly(true))}
                className="btn-glass fs-pill"
                title={tr("Show only the animation")}
              >
                <Sparkles size={14} /> <span>{tr("Visuals")}<span className="fs-long"> {tr("Only")}</span></span>
              </button>
            )}

            <button
              onClick={() => useUiStore.getState().setCarOpen(true)}
              className="btn-glass fs-pill"
              title={tr("Big buttons for driving")}
            >
              <Car size={14} /> {tr("Car mode")}
            </button>

            {/* Phones have the queue button under the song instead. */}
            <button onClick={() => onToggleDrawer("queue")} className="btn-glass fs-pill fs-top-queue">
              <ListMusic size={14} /> {tr("Queue")}
            </button>

            <button onClick={() => onToggleDrawer("fx")} className="btn-glass fs-pill">
              <Sliders size={14} /> {tr("FX / EQ")}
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
              {tr("Fluid")}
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
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "12px",
              position: "relative",
              width: "100%",
              minWidth: 0,
            }}
          >
            {showVideo ? (
              <MusicVideo key={currentTrack!.id} id={currentTrack!.id} title={currentTrack!.title} />
            ) : (
            <div
              className="now-playing-disc-stage"
              {...swipe}
              onClick={likeOnDoubleTap}
              style={{
                ...swipe.style,
                position: "relative",
                width: isMobile
                  ? "min(250px, 66vw)"
                  : "clamp(220px, 21vw, 360px)",
                aspectRatio: "1 / 1",
                display: "grid",
                placeItems: "center",
              }}
            >
              {pop > 0 && <Heart key={pop} className="like-pop" aria-hidden="true" />}
              <div
                className={`vinyl-disc ${isPlaying ? "playing" : ""}`}
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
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
                  width: "78%",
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
                    // YouTube's pictures carry black bars above and below.
                    className={currentTrack.coverUrl.includes("/api/cover/") ? "yt-art" : undefined}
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
            )}
            {hasVideo && <SongOrVideo />}
          </div>

          <div
            style={{
              position: "relative",
              zIndex: 3,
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
                {currentTrack?.title || tr("Nothing Playing")}
              </h1>
              <div
                style={{
                  fontSize: "clamp(0.95rem, 1.2vw, 1.2rem)",
                  opacity: 0.8,
                }}
              >
                {currentTrack ? <ArtistLink artist={currentTrack.artist} /> : "Monkey Music"}{" "}
                <Quality value={currentTrack?.quality} />
                {!online && (
                  <span className="fs-offline" role="img" aria-label={tr("Offline")} title={tr("No connection: downloads still play")}>
                    <WifiOff size={13} /> {tr("Offline")}
                  </span>
                )}
              </div>
            </div>

            <FullSeek />

            {/* Live 16-band analyser (Settings toggle, desktop only) */}
            {spectrumBarsOn && <SpectrumVisualizer isMobile={isMobile} />}

            {/* Narrow: previous, play, next, and the rest in a row below. Wide: all
                in one row with the play controls in the middle. */}
            <div className="fs-controls">
              <div className="fs-buttons">
                <div className="fs-side fs-before">
                  <button
                    onClick={() => currentTrack && toggleFavorite(currentTrack)}
                    className={`btn-glass ${isLiked ? "btn-glass-active" : ""}`}
                    aria-label={tr("Toggle favorite")}
                    title={tr("Like")}
                  >
                    <Heart size={16} fill={isLiked ? "#ff4d8d" : "none"} />
                  </button>
                  <button
                    onClick={() => currentTrack && setPickerTrack(currentTrack)}
                    className="btn-glass"
                    aria-label={tr("Add to playlist")}
                    title={tr("Add to playlist")}
                  >
                    <Plus size={16} />
                  </button>
                  {spoken ? (
                    <SkipBy seconds={-15} size={16} />
                  ) : (
                  <button
                    onClick={toggleShuffle}
                    className={`btn-glass ${shuffle ? "btn-glass-active" : ""}`}
                    aria-label={tr("Toggle shuffle")}
                    title={tr("Shuffle")}
                  >
                    <Shuffle size={16} />
                  </button>
                  )}
                </div>

                <div className="fs-transport">
                  <button onClick={prevTrack} className="btn-glass fs-skip" aria-label={tr("Previous track")} title={tr("Previous")}>
                    <SkipBack size={20} />
                  </button>
                  <button
                    onClick={() => {
                      void audioEngine.unlock();
                      setIsPlaying(!isPlaying);
                    }}
                    className="fs-play"
                    aria-label={isPlaying ? tr("Pause") : tr("Play")}
                  >
                    {isPlaying ? <Pause size={24} fill="#0a0a0f" /> : <Play size={24} fill="#0a0a0f" />}
                  </button>
                  <button onClick={nextTrack} className="btn-glass fs-skip" aria-label={tr("Next track")} title={tr("Next")}>
                    <SkipForward size={20} />
                  </button>
                </div>

                <div className="fs-side fs-after">
                  {spoken ? (
                    <SkipBy seconds={30} size={16} />
                  ) : (
                  <button
                    onClick={cycleRepeat}
                    className={`btn-glass ${repeat !== "off" ? "btn-glass-active" : ""}`}
                    aria-label={tr("Cycle repeat mode")}
                    title={repeat === "off" ? tr("Repeat: OFF") : repeat === "all" ? tr("Repeat: ALL") : tr("Repeat: ONE")}
                  >
                    {repeat === "one" ? <Repeat1 size={16} /> : <Repeat size={16} />}
                  </button>
                  )}
                  <button
                    onClick={() => onToggleDrawer("queue")}
                    className="btn-glass"
                    aria-label={tr("Open queue")}
                    title={tr("Queue")}
                  >
                    <ListMusic size={16} />
                  </button>
                  <button
                    onClick={() => {
                      usePlayerStore.getState().toggleSingMode();
                      if (!singMode) pushToast(tr("Sing mode: voice turned down (works on stereo songs)"), "info");
                    }}
                    className={`btn-glass ${singMode ? "btn-glass-active" : ""}`}
                    aria-label={tr("Sing mode")}
                    aria-pressed={singMode}
                    title={tr("Sing mode: turn the lead voice down")}
                  >
                    <Mic2 size={16} />
                  </button>
                </div>
              </div>
            </div>

            <div
              className="volume-control"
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
                aria-label={tr("Volume")}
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
                  aria-label={tr("Playback speed {rate}x", { rate })}
                  title={currentTrack?.source === "podcast" ? tr("Speed, remembered for this show or book") : tr("Playback speed")}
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
              {currentTrack && currentTrack.source !== "radio" && (
                <button
                  onClick={bookmarkNow}
                  className="btn-glass"
                  title={tr("Save this moment (B). You will find it in Library.")}
                  style={{ padding: "4px 10px", borderRadius: "999px", fontSize: "0.7rem", fontWeight: 700 }}
                >
                  {tr("Bookmark")}
                </button>
              )}
            </div>
          </div>

          {showLyrics && currentTrack && <LyricsPanel key={currentTrack.id} track={currentTrack} lyrics={lyrics} />}
        </div>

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