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

interface NowPlayingModalProps {
  onClose: () => void;
  isMobile: boolean;
  onToggleDrawer: (tab: "queue" | "eq" | "fx") => void;
}

type LyricLine = {
  time: number | null;
  text: string;
};

const FLUID_STORAGE_KEY = "aura:fluidSensitivity";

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

function asBoolString(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  if (typeof value === "string") {
    const v = value.trim().toLowerCase();
    if (["on", "true", "1", "yes", "enabled", "show"].includes(v)) return true;
    if (["off", "false", "0", "no", "disabled", "hidden", "none"].includes(v))
      return false;
  }
  return null;
}

function findToggle(
  state: Record<string, unknown>,
  positiveKeys: string[],
  negativeKeys: string[],
  fallbackRegex?: RegExp,
  excludeRegex?: RegExp
): boolean | null {
  for (const k of positiveKeys) {
    if (k in state) {
      const b = asBoolString(state[k]);
      if (b !== null) return b;
    }
  }
  for (const k of negativeKeys) {
    if (k in state) {
      const b = asBoolString(state[k]);
      if (b !== null) return !b;
    }
  }
  if (fallbackRegex) {
    for (const [k, val] of Object.entries(state)) {
      if (excludeRegex && excludeRegex.test(k)) continue;
      if (!fallbackRegex.test(k)) continue;
      if (typeof val === "function") continue;
      const b = asBoolString(val);
      if (b !== null) return b;
    }
  }
  return null;
}

function readLocalToggle(
  positiveKeys: string[],
  negativeKeys: string[]
): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    for (const k of positiveKeys) {
      const raw = window.localStorage.getItem(k) ?? window.localStorage.getItem(`aura:${k}`);
      if (raw !== null) {
        const b = asBoolString(raw);
        if (b !== null) return b;
      }
    }
    for (const k of negativeKeys) {
      const raw = window.localStorage.getItem(k) ?? window.localStorage.getItem(`aura:${k}`);
      if (raw !== null) {
        const b = asBoolString(raw);
        if (b !== null) return !b;
      }
    }
  } catch {}
  return null;
}

function readStoredFluid(storeValue: number | undefined): number {
  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(FLUID_STORAGE_KEY);
      if (raw !== null) {
        const num = Number(raw);
        if (Number.isFinite(num) && num > 0) return num;
      }
    } catch {}
  }
  if (typeof storeValue === "number" && Number.isFinite(storeValue) && storeValue > 0) {
    return storeValue;
  }
  return 1.0;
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

  const entireStore = usePlayerStore() as unknown as Record<string, unknown>;
  const [settingsTick, setSettingsTick] = useState(0);

  useEffect(() => {
    const onSettings = () => setSettingsTick((v) => v + 1);
    window.addEventListener("aura:settings-change", onSettings);
    window.addEventListener("storage", onSettings);
    return () => {
      window.removeEventListener("aura:settings-change", onSettings);
      window.removeEventListener("storage", onSettings);
    };
  }, []);

  // 16-Band Spectrum Bars toggle (separate from Fluid Beat Reactivity / enableBeat)
  const spectrumBarsOn = useMemo(() => {
    // "settingsTick" is an invalidation signal: it is bumped by cross-tab
    // "storage" events and "aura:settings-change" so this recomputes even
    // when the store object itself did not change. Reference it explicitly.
    void settingsTick;

    const pos = [
      "showSpectrumBars",
      "spectrumBars",
      "showSpectrum",
      "show16Bars",
      "showBars",
      "show16Bands",
      "showBands",
      "spectrumBands",
      "visualizerBars",
      "showVisualizer",
      "enableVisualizer",
      "enableSpectrum",
      "enableSpectrumBars",
      "showAnalyzer",
      "analyzer",
      "showFrequencyBars",
      "showEqBars",
      "barsVisible",
    ];
    const neg = [
      "hideSpectrumBars",
      "disableSpectrumBars",
      "hideBars",
      "disableBars",
      "hideVisualizer",
      "disableVisualizer",
      "spectrumBarsOff",
      "barsOff",
    ];

    const fromStore = findToggle(
      entireStore,
      pos,
      neg,
      /(spectrum|visual|viz|bar|band|analyzer|freq)/i,
      /(beat|reactive|fluid|pulse)/i
    );
    if (fromStore !== null) return fromStore;

    const fromLocal = readLocalToggle(pos, neg);
    if (fromLocal !== null) return fromLocal;

    return false;
  }, [entireStore, settingsTick]);

  // Lyrics Column in Fullscreen toggle
  const lyricsColumnOn = useMemo(() => {
    // Invalidates on external settings events (see spectrumBarsOn note).
    void settingsTick;

    const pos = [
      "showLyricsColumn",
      "lyricsColumn",
      "lyricsInFullscreen",
      "fullscreenLyrics",
      "showLyrics",
    ];
    const neg = ["hideLyrics", "disableLyrics", "lyricsOff"];

    const fromStore = findToggle(entireStore, pos, neg);
    if (fromStore !== null) return fromStore;

    const fromLocal = readLocalToggle(pos, neg);
    if (fromLocal !== null) return fromLocal;

    return true;
  }, [entireStore, settingsTick]);

  // Fullscreen Mini Queue Strip toggle
  const miniQueueStripOn = useMemo(() => {
    // Invalidates on external settings events (see spectrumBarsOn note).
    void settingsTick;

    const pos = [
      "showMiniQueueStrip",
      "miniQueueStrip",
      "fullscreenMiniQueue",
      "showMiniQueue",
      "miniQueue",
    ];
    const neg = ["hideMiniQueue", "disableMiniQueue", "miniQueueOff"];

    const fromStore = findToggle(entireStore, pos, neg);
    if (fromStore !== null) return fromStore;

    const fromLocal = readLocalToggle(pos, neg);
    if (fromLocal !== null) return fromLocal;

    return true;
  }, [entireStore, settingsTick]);

  const compactMode = Boolean(entireStore.compactMode);
  const currentTrack: Track | null = tracks[currentIndex] ?? null;
  const isLiked = currentTrack ? favorites.includes(currentTrack.id) : false;

  // Fluid sensitivity (multiplier scale, e.g. 2.20x)
  const [localFluid, setLocalFluid] = useState<number>(() =>
    readStoredFluid(fluidSensitivity)
  );

  useEffect(() => {
    const nextVal = readStoredFluid(fluidSensitivity);
    setLocalFluid(nextVal);
  }, [fluidSensitivity]);

  useEffect(() => {
    const onFluid = () => setLocalFluid(readStoredFluid(usePlayerStore.getState().fluidSensitivity));
    window.addEventListener("aura:fluid-change", onFluid);
    window.addEventListener("storage", onFluid);
    return () => {
      window.removeEventListener("aura:fluid-change", onFluid);
      window.removeEventListener("storage", onFluid);
    };
  }, []);

  const [lyricsLines, setLyricsLines] = useState<LyricLine[]>([]);
  const [activeLyricIndex, setActiveLyricIndex] = useState<number>(-1);
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== "undefined" ? Boolean(document.fullscreenElement) : false
  );
  const [isTauriOrStandalone, setIsTauriOrStandalone] = useState(false);
  const lyricsScrollRef = useRef<HTMLDivElement | null>(null);
  const lastTrackIdRef = useRef<string | null>(null);

  useEffect(() => {
    const update = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      const tauri =
        typeof window !== "undefined" &&
        ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);
      const standalone =
        typeof window !== "undefined" &&
        Boolean(
          window.matchMedia &&
            window.matchMedia("(display-mode: standalone)").matches
        );
      setIsTauriOrStandalone(tauri || standalone);
    };
    update();
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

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
    if (!isPlaying || duration <= 0 || progress <= 0.25) {
      if (progress <= 0.25) {
        setActiveLyricIndex(-1);
        if (container) container.scrollTop = 0;
      }
      return;
    }

    let idx = -1;

    if (hasTimestamps) {
      // Wait for real timestamp; slight offset so lyric highlights when singer starts
      const t = progress + 0.15;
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
        child.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [progress, duration, lyricsLines, isPlaying, currentTrack?.id]);

  const bars = useMemo(
    () => Array.from({ length: 16 }, (_, i) => 24 + ((i * 17) % 52)),
    []
  );

  const handleFluidChange = (value: number) => {
    const safe = Math.max(0.2, Math.min(3.5, value));
    setLocalFluid(safe);
    try {
      window.localStorage.setItem(FLUID_STORAGE_KEY, String(safe));
    } catch {}

    usePlayerStore.setState({ fluidSensitivity: safe });
    const st = usePlayerStore.getState() as unknown as {
      setFluidSensitivity?: (v: number) => void;
      setFluid?: (v: number) => void;
    };
    st.setFluidSensitivity?.(safe);
    st.setFluid?.(safe);
    window.dispatchEvent(new CustomEvent("aura:fluid-change", { detail: safe }));
    window.dispatchEvent(new CustomEvent("aura:settings-change"));
  };

  const hideInstallButton = isFullscreen || isTauriOrStandalone;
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
                min={0.2}
                max={3.5}
                step={0.05}
                value={localFluid}
                onChange={(e) => handleFluidChange(Number(e.target.value))}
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
                {localFluid.toFixed(2)}x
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

            {/* 16-Band Spectrum Bars: strictly controlled by its Settings toggle */}
            {spectrumBarsOn && (
              <div
                className="liquid-glass-ios"
                style={{
                  height: "64px",
                  borderRadius: "16px",
                  padding: "8px 12px",
                  display: "flex",
                  alignItems: "flex-end",
                  justifyContent: "space-between",
                  gap: "4px",
                }}
              >
                {bars.map((h, i) => (
                  <div
                    key={i}
                    style={{
                      flex: 1,
                      height: isPlaying ? `${h}%` : "22%",
                      borderRadius: "999px 999px 4px 4px",
                      background:
                        "linear-gradient(180deg, #8b5cf6 0%, #3b82f6 55%, #22d3ee 100%)",
                      transition: "height 180ms ease",
                      animation: isPlaying
                        ? `viz-bounce ${
                            0.7 + (i % 5) * 0.14
                          }s ease-in-out infinite alternate`
                        : "none",
                      opacity: isPlaying ? 0.95 : 0.55,
                    }}
                  />
                ))}
              </div>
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
              <div ref={lyricsScrollRef} className="lyrics-scroll">
                {lyricsLines.map((line, i) => {
                  const active = i === activeLyricIndex;
                  const seekable = line.time !== null;
                  return (
                    <div
                      key={`${line.text}-${i}`}
                      onClick={() => {
                        if (seekable) {
                          audioEngine.seek(Math.max(0, (line.time ?? 0) - 0.15));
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