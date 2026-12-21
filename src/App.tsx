import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Home,
  Search,
  Library,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Heart,
  Radio,
  Loader2,
  ListMusic,
  Clock,
  Sparkles,
  Plus,
  Trash2,
  Settings,
  Download,
  Minimize2,
  Maximize2,
  Save,
  Keyboard,
  TrendingUp,
  X,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Background } from "./Background";
import { PlayerBar } from "./components/PlayerBar";
import { NowPlayingModal } from "./components/NowPlayingModal";
import { SearchView } from "./components/SearchView";
import { LibraryView } from "./components/LibraryView";
import { LikedView } from "./components/LikedView";
import { DownloadedView } from "./components/DownloadedView";
import { SettingsView } from "./components/SettingsView";
import { StatsView } from "./components/StatsView";
import { QueueEQDrawer } from "./components/QueueEQDrawer";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { ToastHost } from "./components/ToastHost";
import { PwaManager } from "./components/PwaManager";
import {
  usePlayerStore,
  type Playlist,
  type Track,
} from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";

const QUICK_MIXES = [
  { label: "Synthwave", seed: "synthwave retrowave mix" },
  { label: "Lo-Fi Study", seed: "lofi hip hop chill beats" },
  { label: "Electronic", seed: "electronic dance music mix" },
  { label: "Jazz Cafe", seed: "smooth jazz cafe music" },
];

type NavId =
  | "home"
  | "search"
  | "liked"
  | "downloaded"
  | "library"
  | "playlist"
  | "stats"
  | "settings";

/**
 * Deterministic "Made For You" daily mixes. The picks rotate every day
 * (dayIndex seed) and the first two slots are personalized from your
 * most-played artists, like Apple Music's auto-generated stations.
 */
function getDailyMixes(playCounts: Record<string, { artist: string; count: number }>, favoriteArtists: string[]): Array<{ label: string; seed: string }> {
  const dayIndex = Math.floor(Date.now() / 86_400_000);

  const artistPlays = new Map<string, number>();
  for (const entry of Object.values(playCounts)) {
    if (!entry?.artist) continue;
    artistPlays.set(entry.artist, (artistPlays.get(entry.artist) ?? 0) + (entry.count || 1));
  }
  const topArtists = [...artistPlays.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 2);

  const pool = topArtists.length >= 1 ? topArtists : favoriteArtists.slice(0, 2);
  const artistMixes = pool.map((artist) => ({
    label: `More ${artist}`,
    seed: `${artist} mix`,
  }));

  const genres = QUICK_MIXES;
  const genreMixes = [0, 1, 2].map(
    (offset) => genres[(dayIndex + offset) % genres.length]
  );

  return [...artistMixes, ...genreMixes].slice(0, 4);
}

export default function App() {
  const {
    tracks,
    currentIndex,
    isPlaying,
    enableBeat,
    fluidSensitivity,
    compactMode,
    miniPlayerMode,
    glassClarity,
    iosLiquidGlass,
    favorites,
    favoriteTracks,
    playlists,
    recentlyPlayed,
    playCounts,
    setIsPlaying,
    setCurrentIndex,
    replaceQueueAndPlay,
    toggleFavorite,
    createPlaylist,
    createPlaylistWithTracks,
    playPlaylist,
    addTrackToPlaylist,
    removeTrackFromPlaylist,
    deletePlaylist,
    toggleMiniPlayerMode,
    nextTrack,
    prevTrack,
  } = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      currentIndex: s.currentIndex,
      isPlaying: s.isPlaying,
      enableBeat: s.enableBeat,
      fluidSensitivity: s.fluidSensitivity,
      compactMode: s.compactMode,
      miniPlayerMode: s.miniPlayerMode,
      glassClarity: s.glassClarity,
      iosLiquidGlass: s.iosLiquidGlass,
      favorites: s.favorites,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      playCounts: s.playCounts,
      setIsPlaying: s.setIsPlaying,
      setCurrentIndex: s.setCurrentIndex,
      replaceQueueAndPlay: s.replaceQueueAndPlay,
      toggleFavorite: s.toggleFavorite,
      createPlaylist: s.createPlaylist,
      createPlaylistWithTracks: s.createPlaylistWithTracks,
      playPlaylist: s.playPlaylist,
      addTrackToPlaylist: s.addTrackToPlaylist,
      removeTrackFromPlaylist: s.removeTrackFromPlaylist,
      deletePlaylist: s.deletePlaylist,
      toggleMiniPlayerMode: s.toggleMiniPlayerMode,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
    }))
  );

  const [expanded, setExpanded] = useState(false);
  const [activeNav, setActiveNav] = useState<NavId>("home");
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(
    null
  );
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState("");
  const [drawerTab, setDrawerTab] = useState<"queue" | "eq" | "fx" | null>(
    null
  );
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 900 : false
  );
  const [radioLoading, setRadioLoading] = useState(false);
  const [radioSeed, setRadioSeed] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [enhancingPlaylistId, setEnhancingPlaylistId] = useState<string | null>(
    null
  );
  const [pickerTrack, setPickerTrack] = useState<Track | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    track: Track;
    x: number;
    y: number;
  } | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isStandaloneOrTauri, setIsStandaloneOrTauri] = useState(false);

  const currentTrack = tracks[currentIndex] ?? null;
  const activePlaylist =
    playlists.find((p) => p.id === selectedPlaylistId) ?? null;

  // "Made For You" — personalized daily mixes, stable for the whole day.
  const dailyMixes = useMemo(
    () =>
      getDailyMixes(
        playCounts,
        [...new Set(favoriteTracks.map((t) => t.artist).filter(Boolean))]
      ),
    [playCounts, favoriteTracks]
  );

  // Sync global glass & fluid vars + body classes
  useEffect(() => {
    const root = document.documentElement;
    const clarity = Math.max(0, Math.min(100, glassClarity ?? 50));
    const alpha = 0.46 - (clarity / 100) * 0.41;
    const blur = 14 + (clarity / 100) * 26;
    const sat = 170 + (clarity / 100) * 48;
    root.style.setProperty("--glass-alpha", alpha.toFixed(3));
    root.style.setProperty("--glass-blur", `${blur.toFixed(1)}px`);
    root.style.setProperty("--glass-sat", `${sat.toFixed(0)}%`);

    document.body.classList.toggle("no-ios-glass", iosLiquidGlass === false);
    document.body.classList.toggle("compact-mode", Boolean(compactMode));
    document.body.classList.toggle("beat-off", enableBeat === false);
    root.style.setProperty(
      "--fluid-sensitivity",
      String(fluidSensitivity ?? 1)
    );
  }, [glassClarity, iosLiquidGlass, compactMode, enableBeat, fluidSensitivity]);

  // Broadcast settings changes for modals/drawers and keep localStorage synced
  useEffect(() => {
    const unsub = usePlayerStore.subscribe((state) => {
      try {
        const s = state as unknown as Record<string, unknown>;
        if (typeof s.fluidSensitivity === "number") {
          window.localStorage.setItem(
            "aura:fluidSensitivity",
            String(s.fluidSensitivity)
          );
        }
        window.dispatchEvent(new CustomEvent("aura:settings-change"));
      } catch {}
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const updateEnv = () => {
      const docFullscreen = Boolean(document.fullscreenElement);
      const tauri =
        typeof window !== "undefined" &&
        ("__TAURI_INTERNALS__" in window || "__TAURI__" in window);
      const standalone =
        typeof window !== "undefined" &&
        Boolean(
          window.matchMedia &&
            window.matchMedia("(display-mode: standalone)").matches
        );
      setIsFullscreen(docFullscreen || expanded);
      setIsStandaloneOrTauri(tauri || standalone);
    };

    updateEnv();
    document.addEventListener("fullscreenchange", updateEnv);
    window.addEventListener("resize", updateEnv);
    return () => {
      document.removeEventListener("fullscreenchange", updateEnv);
      window.removeEventListener("resize", updateEnv);
    };
  }, [expanded]);

  useEffect(() => {
    const shouldHide = isFullscreen || isStandaloneOrTauri || expanded;

    document.body.classList.toggle("app-fullscreen", isFullscreen);
    document.body.classList.toggle("app-tauri", isStandaloneOrTauri);
    document.body.classList.toggle("app-hide-install", shouldHide);

    const hideInstallButtons = () => {
      const nodes = document.querySelectorAll<HTMLElement>(
        "button, a, [role='button']"
      );
      nodes.forEach((el) => {
        const text = (el.textContent || "").toLowerCase();
        if (
          text.includes("install aura music") ||
          text.includes("install app")
        ) {
          if (shouldHide) {
            el.style.setProperty("display", "none", "important");
            el.setAttribute("data-aura-install-hidden", "true");
          } else if (
            el.getAttribute("data-aura-install-hidden") === "true"
          ) {
            el.style.removeProperty("display");
            el.removeAttribute("data-aura-install-hidden");
          }
        }
      });
    };

    hideInstallButtons();
    const observer = new MutationObserver(hideInstallButtons);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
    });

    return () => observer.disconnect();
  }, [isFullscreen, isStandaloneOrTauri, expanded]);

  useEffect(() => {
    document.body.classList.toggle("app-playing", isPlaying);
  }, [isPlaying]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const tag = (el?.tagName || "").toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        el?.isContentEditable
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const s = usePlayerStore.getState();
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }
      if (
        e.code === "Space" &&
        (tag === "button" ||
          tag === "a" ||
          el?.getAttribute("role") === "button")
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        void audioEngine.unlock();
        s.setIsPlaying(!s.isPlaying);
      } else if (e.code === "ArrowRight" && e.shiftKey) {
        e.preventDefault();
        s.nextTrack();
      } else if (e.code === "ArrowLeft" && e.shiftKey) {
        e.preventDefault();
        s.prevTrack();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        audioEngine.seek(Math.min(s.duration || 0, s.progress + 5));
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        audioEngine.seek(Math.max(0, s.progress - 5));
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        s.setVolume(Math.min(1, s.volume + 0.05));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        s.setVolume(Math.max(0, s.volume - 0.05));
      } else if (e.key.toLowerCase() === "m") {
        s.setVolume(s.volume > 0 ? 0 : 0.8);
      } else if (e.key.toLowerCase() === "f") {
        setExpanded((v) => !v);
      } else if (e.key.toLowerCase() === "e") {
        setDrawerTab((prev) => (prev === "eq" ? null : "eq"));
      } else if (e.key.toLowerCase() === "q") {
        setDrawerTab((prev) => (prev === "queue" ? null : "queue"));
      } else if (e.key.toLowerCase() === "x") {
        s.toggleShuffle();
      } else if (e.key.toLowerCase() === "r") {
        s.cycleRepeat();
      } else if (e.key.toLowerCase() === "s") {
        setActiveNav("stats");
      } else if (e.key === "Escape") {
        setDrawerTab(null);
        setContextMenu(null);
        setShortcutsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function startRadio(customSeed?: string) {
    const seed =
      customSeed?.trim() ||
      radioSeed.trim() ||
      (currentTrack
        ? `${currentTrack.title} ${currentTrack.artist}`
        : "chill synthwave electronic");
    setRadioLoading(true);
    try {
      const res = await fetch(`/api/radio?seed=${encodeURIComponent(seed)}`);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.results?.length) {
        throw new Error(data?.error || "radio failed");
      }
      void audioEngine.unlock();
      replaceQueueAndPlay(data.results as Track[], 0);
      pushToast("Radio mix loaded", "success");
    } catch {
      pushToast("Could not start radio mix. Try again.", "warn");
    } finally {
      setRadioLoading(false);
    }
  }

  function handleSaveRadioAsPlaylist() {
    if (tracks.length === 0) {
      pushToast("Queue is empty — start a mix or play a song first", "warn");
      return;
    }
    const label =
      radioSeed.trim() ||
      (currentTrack
        ? `Mix: ${currentTrack.title}`
        : `Radio Mix ${new Date().toLocaleTimeString()}`);
    const id = createPlaylistWithTracks(label, tracks);
    setSelectedPlaylistId(id);
    setActiveNav("playlist");
    pushToast(`Saved ${tracks.length} tracks to playlist "${label}"`, "success");
  }

  function handleCreateSidebarPlaylist(e: React.SyntheticEvent) {
    e.preventDefault();
    const clean = newPlaylistTitle.trim();
    if (!clean) return;
    const id = createPlaylist(clean);
    setNewPlaylistTitle("");
    setCreatingPlaylist(false);
    setSelectedPlaylistId(id);
    setActiveNav("playlist");
    pushToast(`Playlist "${clean}" created`, "success");
  }

  /**
   * "Enhance" (Spotify Premium style): pulls fresh recommendations from
   * the radio endpoint based on the playlist's vibe and appends tracks
   * that are not already in it.
   */
  async function handleEnhancePlaylist(playlist: Playlist) {
    if (enhancingPlaylistId) return;
    setEnhancingPlaylistId(playlist.id);
    try {
      const seed = playlist.tracks.length
        ? playlist.tracks
            .slice(-3)
            .map((t) => `${t.title} ${t.artist}`)
            .join(" ")
        : "chill mix";
      const res = await fetch(`/api/radio?seed=${encodeURIComponent(seed)}`);
      const data = await res.json().catch(() => null);
      const incoming: Track[] =
        res.ok && Array.isArray(data?.results) ? data.results : [];

      const existingIds = new Set(playlist.tracks.map((t) => t.id));
      const existingKeys = new Set(
        playlist.tracks.map((t) =>
          `${t.title}|${t.artist}`.toLowerCase()
        )
      );
      const additions = incoming
        .filter(
          (t) =>
            t &&
            t.title &&
            !existingIds.has(t.id) &&
            !existingKeys.has(`${t.title}|${t.artist}`.toLowerCase())
        )
        .slice(0, 6);

      if (additions.length === 0) {
        pushToast(
          "No fresh recommendations found — add a few more songs first",
          "warn"
        );
        return;
      }

      additions.forEach((t) => addTrackToPlaylist(playlist.id, t));
      pushToast(
        `Enhanced "${playlist.name}" with ${additions.length} new tracks`,
        "success"
      );
    } catch {
      pushToast("Could not enhance this playlist. Try again.", "warn");
    } finally {
      setEnhancingPlaylistId(null);
    }
  }

  return (
    <>
      <Background
        coverUrl={currentTrack?.coverUrl}
        isPlaying={isPlaying}
        enableBeat={enableBeat}
        fluidSensitivity={fluidSensitivity}
        isMobileLayout={isMobile}
      />

      {miniPlayerMode ? (
        <div
          style={{
            position: "fixed",
            inset: 0,
            display: "grid",
            placeItems: "center",
            padding: "20px",
            zIndex: 5,
          }}
        >
          <motion.div
            layout
            className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
            style={{
              width: "min(420px, 94vw)",
              borderRadius: "26px",
              padding: "20px",
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  fontSize: "0.74rem",
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  opacity: 0.78,
                }}
              >
                Aura Mini Player
              </div>
              <button
                onClick={toggleMiniPlayerMode}
                className="btn-glass"
                style={{
                  padding: "6px 12px",
                  borderRadius: "999px",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                  fontSize: "0.76rem",
                }}
              >
                <Maximize2 size={14} /> Full App
              </button>
            </div>

            {currentTrack ? (
              <>
                <div
                  style={{
                    display: "flex",
                    gap: "14px",
                    alignItems: "center",
                  }}
                >
                  <img
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 16,
                      objectFit: "cover",
                      boxShadow: "0 12px 34px rgba(0,0,0,0.6)",
                    }}
                  />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 800,
                        fontSize: "1.05rem",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {currentTrack.title}
                    </div>
                    <div
                      style={{
                        opacity: 0.78,
                        fontSize: "0.85rem",
                        marginTop: "2px",
                      }}
                    >
                      {currentTrack.artist}
                    </div>
                  </div>
                </div>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "14px",
                  }}
                >
                  <button
                    onClick={prevTrack}
                    className="btn-glass"
                    aria-label="Previous track"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                    }}
                  >
                    <SkipBack size={17} />
                  </button>
                  <button
                    onClick={() => {
                      void audioEngine.unlock();
                      setIsPlaying(!isPlaying);
                    }}
                    aria-label={isPlaying ? "Pause" : "Play"}
                    style={{
                      width: 52,
                      height: 52,
                      borderRadius: "50%",
                      border: "none",
                      background: "#ffffff",
                      color: "#0a0a0f",
                      display: "grid",
                      placeItems: "center",
                      cursor: "pointer",
                    }}
                  >
                    {isPlaying ? (
                      <Pause size={20} fill="#0a0a0f" />
                    ) : (
                      <Play size={20} fill="#0a0a0f" />
                    )}
                  </button>
                  <button
                    onClick={nextTrack}
                    className="btn-glass"
                    aria-label="Next track"
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: "50%",
                    }}
                  >
                    <SkipForward size={17} />
                  </button>
                </div>
              </>
            ) : (
              <div style={{ opacity: 0.78, fontSize: "0.9rem" }}>
                No track playing. Exit mini player to pick a song.
              </div>
            )}
          </motion.div>
        </div>
      ) : (
        <div
          className={compactMode ? "compact-mode" : ""}
          style={{
            position: "relative",
            zIndex: 1,
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            height: "100dvh",
            paddingBottom: "clamp(86px, 11vh, 122px)",
            width: "100%",
          }}
        >
          <aside
            className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
            style={{
              width: isMobile ? "auto" : "clamp(215px, 15vw, 305px)",
              margin: isMobile
                ? "10px 12px 0"
                : "clamp(12px, 1vw, 22px) 0 0 clamp(12px, 1vw, 22px)",
              borderRadius: isMobile ? "16px" : "clamp(16px, 1.3vw, 24px)",
              padding: isMobile
                ? "10px 12px"
                : "clamp(16px, 1.6vw, 28px) clamp(10px, 1vw, 18px)",
              display: "flex",
              flexDirection: isMobile ? "row" : "column",
              alignItems: isMobile ? "center" : "stretch",
              gap: "6px",
              flexShrink: 0,
              overflowY: "auto",
            }}
          >
            <div
              style={{
                fontSize: isMobile ? "1rem" : "clamp(1.1rem, 1.2vw, 1.5rem)",
                fontWeight: 800,
                padding: isMobile ? "0 8px" : "0 10px 12px",
                letterSpacing: "-0.02em",
                marginRight: isMobile ? "auto" : 0,
              }}
            >
              Aura Music
            </div>

            {[
              { id: "home", label: "Home", icon: Home },
              { id: "search", label: "Search", icon: Search },
              { id: "liked", label: "Liked Music", icon: Heart },
              { id: "downloaded", label: "Downloaded", icon: Download },
              { id: "library", label: "Library", icon: Library },
              { id: "stats", label: "Your Sound", icon: TrendingUp },
              { id: "settings", label: "Settings", icon: Settings },
            ].map(({ id, label, icon: Icon }) => {
              const active = activeNav === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveNav(id as NavId)}
                  className={
                    active ? "btn-glass btn-glass-active" : "btn-glass"
                  }
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "flex-start",
                    gap: isMobile ? "6px" : "11px",
                    padding: isMobile
                      ? "8px 10px"
                      : "clamp(7px, 0.75vw, 11px) 12px",
                    borderRadius: "12px",
                    color: "white",
                    fontSize: isMobile
                      ? "0.8rem"
                      : "clamp(0.84rem, 0.84vw, 1.02rem)",
                    fontWeight: active ? 700 : 500,
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <Icon
                    size={isMobile ? 15 : 17}
                    fill={id === "liked" && active ? "#ff4d8d" : "none"}
                  />
                  {label}
                </button>
              );
            })}

            {!isMobile && (
              <div
                style={{
                  display: "flex",
                  gap: "6px",
                  marginTop: "8px",
                }}
              >
                <button
                  onClick={toggleMiniPlayerMode}
                  className="btn-glass"
                  style={{
                    flex: 1,
                    padding: "7px 9px",
                    borderRadius: "10px",
                    fontSize: "0.74rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                  }}
                  title="Switch to compact Mini-Player Widget"
                >
                  <Minimize2 size={13} /> Mini
                </button>
                <button
                  onClick={() => setShortcutsOpen(true)}
                  className="btn-glass"
                  style={{
                    flex: 1,
                    padding: "7px 9px",
                    borderRadius: "10px",
                    fontSize: "0.74rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "5px",
                  }}
                  title="Keyboard Shortcuts (?)"
                >
                  <Keyboard size={13} /> Keys
                </button>
              </div>
            )}

            {!isMobile && activeNav !== "settings" && (
              <div
                style={{
                  marginTop: "12px",
                  paddingTop: "10px",
                  borderTop: "1px solid rgba(255,255,255,0.14)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "4px",
                  minHeight: 0,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0 8px 6px",
                  }}
                >
                  <span
                    style={{
                      fontSize: "0.72rem",
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      opacity: 0.68,
                      fontWeight: 700,
                    }}
                  >
                    Playlists
                  </span>
                  <button
                    onClick={() => setCreatingPlaylist((v) => !v)}
                    className="btn-glass"
                    aria-label="Create playlist"
                    style={{
                      width: "24px",
                      height: "24px",
                      borderRadius: "7px",
                    }}
                    title="Create playlist"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {creatingPlaylist && (
                  <form
                    onSubmit={handleCreateSidebarPlaylist}
                    style={{
                      display: "flex",
                      gap: "4px",
                      padding: "0 4px 6px",
                    }}
                  >
                    <input
                      value={newPlaylistTitle}
                      onChange={(e) => setNewPlaylistTitle(e.target.value)}
                      placeholder="Playlist name..."
                      autoFocus
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: "6px 8px",
                        borderRadius: "8px",
                        border: "1px solid rgba(255,255,255,0.22)",
                        background: "rgba(0,0,0,0.45)",
                        color: "white",
                        fontSize: "0.78rem",
                      }}
                    />
                    <button
                      type="submit"
                      style={{
                        padding: "0 9px",
                        borderRadius: "8px",
                        border: "none",
                        background: "#fff",
                        color: "#0a0a0f",
                        fontWeight: 700,
                        fontSize: "0.76rem",
                        cursor: "pointer",
                      }}
                    >
                      Add
                    </button>
                  </form>
                )}

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "3px",
                    overflowY: "auto",
                    paddingRight: "2px",
                  }}
                >
                  {playlists.length === 0 ? (
                    <div
                      style={{
                        fontSize: "0.74rem",
                        opacity: 0.62,
                        padding: "4px 8px",
                      }}
                    >
                      No playlists yet. Click + above or save from any track.
                    </div>
                  ) : (
                    playlists.map((pl) => {
                      const active =
                        activeNav === "playlist" &&
                        selectedPlaylistId === pl.id;
                      const cover = pl.tracks[0]?.coverUrl;
                      return (
                        <button
                          key={pl.id}
                          onClick={() => {
                            setSelectedPlaylistId(pl.id);
                            setActiveNav("playlist");
                          }}
                          className={
                            active ? "btn-glass btn-glass-active" : "btn-glass"
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "flex-start",
                            gap: "9px",
                            padding: "6px 8px",
                            borderRadius: "10px",
                            color: "white",
                            cursor: "pointer",
                            textAlign: "left",
                            width: "100%",
                          }}
                        >
                          {cover ? (
                            <img
                              src={cover}
                              alt=""
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                objectFit: "cover",
                                flexShrink: 0,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 28,
                                height: 28,
                                borderRadius: 6,
                                background: "rgba(255,255,255,0.12)",
                                display: "grid",
                                placeItems: "center",
                                flexShrink: 0,
                              }}
                            >
                              <ListMusic size={14} />
                            </div>
                          )}
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: "0.82rem",
                                fontWeight: active ? 700 : 500,
                                whiteSpace: "nowrap",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                              }}
                            >
                              {pl.name}
                            </div>
                            <div
                              style={{
                                fontSize: "0.68rem",
                                opacity: 0.65,
                              }}
                            >
                              {pl.tracks.length} tracks
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </aside>

          <main
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              padding: isMobile
                ? "18px 16px"
                : compactMode
                ? "clamp(12px, 1.3vw, 24px) clamp(14px, 1.6vw, 32px)"
                : "clamp(18px, 2vw, 38px) clamp(20px, 2.4vw, 52px)",
              width: "100%",
              maxWidth: "100%",
            }}
          >
            {activeNav === "search" ? (
              <SearchView />
            ) : activeNav === "liked" ? (
              <LikedView />
            ) : activeNav === "downloaded" ? (
              <DownloadedView />
            ) : activeNav === "library" ? (
              <LibraryView />
            ) : activeNav === "settings" ? (
              <SettingsView />
            ) : activeNav === "stats" ? (
              <StatsView />
            ) : activeNav === "playlist" && activePlaylist ? (
              <div
                style={{
                  maxWidth: "960px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "20px",
                }}
              >
                <header
                  className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                  style={{
                    padding: "clamp(16px, 2vw, 28px)",
                    borderRadius: "20px",
                    display: "flex",
                    alignItems: "center",
                    gap: "18px",
                    flexWrap: "wrap",
                  }}
                >
                  <div
                    style={{
                      width: 96,
                      height: 96,
                      borderRadius: 16,
                      background: "rgba(255,255,255,0.1)",
                      display: "grid",
                      placeItems: "center",
                      overflow: "hidden",
                      flexShrink: 0,
                    }}
                  >
                    {activePlaylist.tracks[0] ? (
                      <img
                        src={activePlaylist.tracks[0].coverUrl}
                        alt=""
                        style={{
                          width: "100%",
                          height: "100%",
                          objectFit: "cover",
                        }}
                      />
                    ) : (
                      <ListMusic size={36} />
                    )}
                  </div>
                  <div style={{ flex: 1, minWidth: "200px" }}>
                    <div
                      style={{
                        fontSize: "0.74rem",
                        opacity: 0.72,
                        textTransform: "uppercase",
                        letterSpacing: "0.08em",
                      }}
                    >
                      Playlist
                    </div>
                    <h1
                      style={{
                        fontSize: "clamp(1.5rem, 2.2vw, 2.3rem)",
                        marginBottom: "4px",
                      }}
                    >
                      {activePlaylist.name}
                    </h1>
                    <div style={{ fontSize: "0.85rem", opacity: 0.76 }}>
                      {activePlaylist.tracks.length} tracks
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                    <button
                      onClick={() => {
                        void audioEngine.unlock();
                        playPlaylist(activePlaylist.id, 0);
                      }}
                      disabled={activePlaylist.tracks.length === 0}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "10px 20px",
                        borderRadius: "999px",
                        border: "none",
                        background: "#ffffff",
                        color: "#0a0a0f",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      <Play size={16} fill="#0a0a0f" /> Play All
                    </button>
                    <button
                      onClick={() => void handleEnhancePlaylist(activePlaylist)}
                      disabled={enhancingPlaylistId !== null}
                      className={`btn-glass ${
                        enhancingPlaylistId === activePlaylist.id
                          ? "btn-glass-active"
                          : ""
                      }`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                        padding: "10px 16px",
                        borderRadius: "999px",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                      title="Auto-add fresh recommended tracks to this playlist"
                    >
                      {enhancingPlaylistId === activePlaylist.id ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        <Sparkles size={15} />
                      )}
                      {enhancingPlaylistId === activePlaylist.id
                        ? "Enhancing..."
                        : "Enhance"}
                    </button>
                    <button
                      onClick={() => {
                        deletePlaylist(activePlaylist.id);
                        setSelectedPlaylistId(null);
                        setActiveNav("home");
                        pushToast("Playlist deleted", "info");
                      }}
                      className="btn-glass"
                      aria-label="Delete playlist"
                      style={{
                        width: 38,
                        height: 38,
                        borderRadius: "50%",
                        color: "#ff8a9b",
                      }}
                      title="Delete playlist"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </header>

                {activePlaylist.tracks.length === 0 ? (
                  <div style={{ opacity: 0.76, fontSize: "0.92rem" }}>
                    This playlist is empty. Search or right-click any track and
                    choose <b>Add to Playlist</b>.
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px",
                    }}
                  >
                    {activePlaylist.tracks.map((t, idx) => (
                      <div
                        key={`${t.id}-${idx}`}
                        onClick={() => {
                          void audioEngine.unlock();
                          playPlaylist(activePlaylist.id, idx);
                        }}
                        className={iosLiquidGlass === false ? "glass-panel" : "glass-panel"}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "12px",
                          padding: "10px 14px",
                          borderRadius: "14px",
                          cursor: "pointer",
                        }}
                      >
                        <img
                          src={t.coverUrl}
                          alt=""
                          style={{
                            width: 44,
                            height: 44,
                            borderRadius: 10,
                            objectFit: "cover",
                          }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {t.title}
                          </div>
                          <div style={{ fontSize: "0.8rem", opacity: 0.74 }}>
                            {t.artist}
                          </div>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeTrackFromPlaylist(activePlaylist.id, t.id);
                          }}
                          className="btn-glass"
                          aria-label="Remove from playlist"
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 9,
                          }}
                          title="Remove from playlist"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <>
                <header style={{ marginBottom: "clamp(16px, 2vh, 28px)" }}>
                  <h1
                    style={{
                      fontSize: isMobile
                        ? "1.6rem"
                        : "clamp(1.6rem, 2.2vw, 2.6rem)",
                      marginBottom: "6px",
                    }}
                  >
                    Good Listening
                  </h1>
                  <p
                    style={{
                      opacity: 0.8,
                      fontSize: "clamp(0.84rem, 0.9vw, 1.05rem)",
                    }}
                  >
                    Right-click any track for quick actions. Press ? for
                    shortcuts.
                  </p>
                </header>

                <section style={{ marginBottom: "clamp(16px, 2vh, 26px)" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      gap: "10px",
                      marginBottom: "10px",
                      flexWrap: "wrap",
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "0.86rem",
                        opacity: 0.9,
                        fontWeight: 600,
                      }}
                    >
                      <Sparkles size={15} /> Made For You
                    </span>
                    <span style={{ fontSize: "0.72rem", opacity: 0.6 }}>
                      Daily mixes — new picks every day
                    </span>
                  </div>
                  <div
                    style={{
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                    }}
                  >
                    {dailyMixes.map((m) => (
                      <button
                        key={m.label}
                        onClick={() => startRadio(m.seed)}
                        disabled={radioLoading}
                        className="btn-glass"
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "9px 14px",
                          borderRadius: "999px",
                          cursor: "pointer",
                          fontSize: "0.82rem",
                          fontWeight: 600,
                          maxWidth: "100%",
                        }}
                      >
                        <Radio size={14} />
                        <span
                          style={{
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            maxWidth: "180px",
                          }}
                        >
                          {m.label}
                        </span>
                      </button>
                    ))}
                  </div>
                </section>

                <section
                  className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                  style={{
                    borderRadius: "clamp(14px, 1.3vw, 20px)",
                    padding: "clamp(12px, 1.2vw, 18px)",
                    marginBottom: "clamp(18px, 2vh, 28px)",
                    display: "flex",
                    gap: "10px",
                    alignItems: "center",
                    flexWrap: "wrap",
                  }}
                >
                  <Radio size={18} style={{ opacity: 0.9 }} />
                  <input
                    value={radioSeed}
                    onChange={(e) => setRadioSeed(e.target.value)}
                    placeholder="Start a Radio Mix from any artist / vibe (or leave blank to use current song)..."
                    style={{
                      flex: 1,
                      minWidth: "200px",
                      padding: "10px 12px",
                      borderRadius: "12px",
                      border: "1px solid rgba(255,255,255,0.2)",
                      background: "rgba(0,0,0,0.26)",
                      color: "white",
                      fontSize: "0.86rem",
                    }}
                  />
                  <button
                    onClick={() => startRadio()}
                    disabled={radioLoading}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "10px 16px",
                      borderRadius: "12px",
                      border: "none",
                      background: "#ffffff",
                      color: "#0a0a0f",
                      fontWeight: 700,
                      cursor: "pointer",
                      fontSize: "0.84rem",
                    }}
                  >
                    {radioLoading ? (
                      <Loader2 size={15} className="spin" />
                    ) : (
                      <Radio size={15} />
                    )}
                    Play Radio Mix
                  </button>
                  <button
                    onClick={handleSaveRadioAsPlaylist}
                    className="btn-glass"
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      padding: "10px 14px",
                      borderRadius: "12px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                    }}
                    title="Save current radio mix / queue as a Playlist"
                  >
                    <Save size={15} /> Save Mix
                  </button>
                </section>

                {recentlyPlayed.length > 0 && (
                  <section
                    style={{
                      marginBottom: "clamp(18px, 2.2vh, 30px)",
                    }}
                  >
                    <h3
                      style={{
                        marginBottom: "10px",
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        fontSize: "clamp(0.95rem, 1vw, 1.15rem)",
                        opacity: 0.94,
                      }}
                    >
                      <Clock size={15} /> Recently Played
                    </h3>
                    <div
                      style={{
                        display: "flex",
                        gap: "12px",
                        overflowX: "auto",
                        paddingBottom: "6px",
                      }}
                    >
                      {recentlyPlayed.map((track) => (
                        <button
                          key={`recent-${track.id}`}
                          onClick={() => {
                            void audioEngine.unlock();
                            usePlayerStore.getState().playTrackNow(track);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            setContextMenu({
                              track,
                              x: e.clientX,
                              y: e.clientY,
                            });
                          }}
                          className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                          style={{
                            flexShrink: 0,
                            width: "136px",
                            padding: "10px",
                            borderRadius: "14px",
                            color: "white",
                            cursor: "pointer",
                            textAlign: "left",
                            display: "flex",
                            flexDirection: "column",
                            gap: "8px",
                          }}
                        >
                          <img
                            src={track.coverUrl}
                            alt={track.title}
                            style={{
                              width: "100%",
                              aspectRatio: "1 / 1",
                              objectFit: "cover",
                              borderRadius: "10px",
                            }}
                          />
                          <div
                            style={{
                              fontSize: "0.8rem",
                              fontWeight: 700,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {track.title}
                          </div>
                          <div
                            style={{
                              fontSize: "0.72rem",
                              opacity: 0.72,
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {track.artist}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {currentTrack ? (
                  <motion.section
                    layout
                    className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                    style={{
                      borderRadius: "clamp(16px, 1.5vw, 24px)",
                      padding: "clamp(16px, 1.6vw, 26px)",
                      display: "flex",
                      flexDirection: isMobile ? "column" : "row",
                      alignItems: isMobile ? "flex-start" : "center",
                      gap: "clamp(14px, 1.5vw, 24px)",
                      marginBottom: "clamp(20px, 2.4vh, 34px)",
                    }}
                  >
                    <img
                      src={currentTrack.coverUrl}
                      alt={currentTrack.title}
                      onClick={() => setExpanded(true)}
                      style={{
                        width: "clamp(100px, 9vw, 168px)",
                        height: "clamp(100px, 9vw, 168px)",
                        borderRadius: "clamp(12px, 1.2vw, 20px)",
                        objectFit: "cover",
                        cursor: "pointer",
                        boxShadow: "0 12px 34px rgba(0,0,0,0.5)",
                        flexShrink: 0,
                      }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          fontSize: "0.78rem",
                          opacity: 0.72,
                          marginBottom: "4px",
                          letterSpacing: "0.06em",
                        }}
                      >
                        {isPlaying ? "PLAYING NOW" : "PAUSED"}
                      </div>
                      <h2
                        style={{
                          fontSize: "clamp(1.15rem, 1.6vw, 1.9rem)",
                          marginBottom: "4px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {currentTrack.title}
                      </h2>
                      <p
                        style={{
                          opacity: 0.8,
                          marginBottom: "14px",
                          fontSize: "clamp(0.85rem, 0.95vw, 1.12rem)",
                        }}
                      >
                        {currentTrack.artist}
                      </p>
                      <div
                        style={{
                          display: "flex",
                          gap: "10px",
                          alignItems: "center",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          onClick={() => {
                            void audioEngine.unlock();
                            setIsPlaying(!isPlaying);
                          }}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "8px",
                            padding: "0.65rem 1.25rem",
                            borderRadius: "999px",
                            border: "none",
                            background: "#ffffff",
                            color: "#0a0a0f",
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          <Play size={16} fill="#0a0a0f" />
                          {isPlaying ? "Pause" : "Play Now"}
                        </button>

                        <button
                          onClick={() => toggleFavorite(currentTrack)}
                          className={`btn-glass ${
                            favorites.includes(currentTrack.id)
                              ? "btn-glass-active"
                              : ""
                          }`}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "6px",
                            padding: "0.65rem 1rem",
                            borderRadius: "999px",
                            color: favorites.includes(currentTrack.id)
                              ? "#ff6b9d"
                              : "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <Heart
                            size={16}
                            fill={
                              favorites.includes(currentTrack.id)
                                ? "#ff6b9d"
                                : "none"
                            }
                          />
                          {favorites.includes(currentTrack.id)
                            ? "Loved"
                            : "Love"}
                        </button>
                      </div>
                    </div>
                  </motion.section>
                ) : (
                  <section
                    className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                    style={{
                      padding: "clamp(20px, 2vw, 32px)",
                      borderRadius: "clamp(16px, 1.5vw, 24px)",
                      textAlign: "center",
                      marginBottom: "clamp(20px, 2.4vh, 34px)",
                    }}
                  >
                    <h2 style={{ marginBottom: "8px", fontSize: "1.25rem" }}>
                      Ready when you are
                    </h2>
                    <p
                      style={{
                        opacity: 0.78,
                        fontSize: "0.9rem",
                        marginBottom: "16px",
                      }}
                    >
                      Pick a Quick Mix above, search any artist, or scan your
                      local folder.
                    </p>
                    <div
                      style={{
                        display: "flex",
                        gap: "10px",
                        justifyContent: "center",
                        flexWrap: "wrap",
                      }}
                    >
                      <button
                        onClick={() => setActiveNav("search")}
                        style={{
                          padding: "10px 18px",
                          borderRadius: "999px",
                          border: "none",
                          background: "#ffffff",
                          color: "#0a0a0f",
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Go to Search
                      </button>
                      <button
                        onClick={() => setActiveNav("library")}
                        className="btn-glass"
                        style={{
                          padding: "10px 18px",
                          borderRadius: "999px",
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Open Local Library
                      </button>
                    </div>
                  </section>
                )}

                {tracks.length > 0 && (
                  <section>
                    <h3
                      style={{
                        marginBottom: "14px",
                        fontSize: "clamp(0.95rem, 1vw, 1.2rem)",
                        opacity: 0.94,
                      }}
                    >
                      Your Queue / Tracks ({tracks.length})
                    </h3>
                    <motion.div
                      initial="hidden"
                      animate="show"
                      variants={{
                        hidden: {},
                        show: { transition: { staggerChildren: 0.05 } },
                      }}
                      style={{
                        display: "grid",
                        gridTemplateColumns:
                          "repeat(auto-fill, minmax(clamp(150px, 13vw, 240px), 1fr))",
                        gap: "clamp(12px, 1.2vw, 20px)",
                      }}
                    >
                      {tracks.map((track, index) => {
                        const active = index === currentIndex;
                        return (
                          <motion.button
                            key={track.id}
                            variants={{
                              hidden: { opacity: 0, y: 18 },
                              show: { opacity: 1, y: 0 },
                            }}
                            whileHover={{ y: -4 }}
                            onClick={() => {
                              void audioEngine.unlock();
                              setCurrentIndex(index);
                              setIsPlaying(true);
                            }}
                            onContextMenu={(e) => {
                              e.preventDefault();
                              setContextMenu({
                                track,
                                x: e.clientX,
                                y: e.clientY,
                              });
                            }}
                            className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
                            style={{
                              padding: "clamp(10px, 1vw, 16px)",
                              borderRadius: "clamp(14px, 1.2vw, 20px)",
                              border: active
                                ? "1px solid rgba(255,255,255,0.65)"
                                : undefined,
                              color: "white",
                              cursor: "pointer",
                              textAlign: "left",
                              display: "flex",
                              flexDirection: "column",
                              gap: "10px",
                            }}
                          >
                            <div style={{ position: "relative" }}>
                              <img
                                src={track.coverUrl}
                                alt={track.title}
                                style={{
                                  width: "100%",
                                  aspectRatio: "1 / 1",
                                  objectFit: "cover",
                                  borderRadius: "12px",
                                  display: "block",
                                }}
                              />
                              {active && (
                                <span
                                  style={{
                                    position: "absolute",
                                    right: "8px",
                                    bottom: "8px",
                                    background: "rgba(0,0,0,0.72)",
                                    padding: "5px 9px",
                                    borderRadius: "999px",
                                    fontSize: "0.7rem",
                                    fontWeight: 700,
                                  }}
                                >
                                  {isPlaying ? "♫" : "❚❚"}
                                </span>
                              )}
                            </div>
                            <div style={{ minWidth: 0, width: "100%" }}>
                              <div
                                style={{
                                  fontWeight: 700,
                                  fontSize: "clamp(0.82rem, 0.85vw, 1rem)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {track.title}
                              </div>
                              <div
                                style={{
                                  opacity: 0.78,
                                  fontSize:
                                    "clamp(0.72rem, 0.75vw, 0.85rem)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                {track.artist}
                              </div>
                            </div>
                          </motion.button>
                        );
                      })}
                    </motion.div>
                  </section>
                )}
              </>
            )}
          </main>
        </div>
      )}

      {!miniPlayerMode && (
        <PlayerBar
          onExpand={() => setExpanded(true)}
          hideMorph={expanded}
          onToggleDrawer={(tab) =>
            setDrawerTab((prev) => (prev === tab ? null : tab))
          }
        />
      )}

      <AnimatePresence>
        {expanded && currentTrack && !miniPlayerMode && (
          <NowPlayingModal
            onClose={() => setExpanded(false)}
            isMobile={isMobile}
            onToggleDrawer={(tab) =>
              setDrawerTab((prev) => (prev === tab ? null : tab))
            }
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {drawerTab && (
          <motion.div
            className="drawer-overlay"
            initial={{ x: 34 }}
            animate={{ x: 0 }}
            exit={{ x: 34 }}
            transition={{ type: "spring", stiffness: 300, damping: 28 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setDrawerTab(null);
            }}
          >
            <QueueEQDrawer
              tab={drawerTab}
              onTabChange={(t) => setDrawerTab(t)}
              onClose={() => setDrawerTab(null)}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {pickerTrack && (
        <PlaylistPickerModal
          track={pickerTrack}
          onClose={() => setPickerTrack(null)}
        />
      )}

      {contextMenu && (
        <TrackContextMenu
          track={contextMenu.track}
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onAddToPlaylist={(t) => setPickerTrack(t)}
          onRemove={() => {
            const idx = tracks.findIndex(
              (t) => t.id === contextMenu.track.id
            );
            if (idx >= 0) usePlayerStore.getState().removeFromQueue(idx);
          }}
        />
      )}

      <AnimatePresence>
        {shortcutsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShortcutsOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Keyboard shortcuts"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 110,
              background: "rgba(0,0,0,0.62)",
              display: "grid",
              placeItems: "center",
              padding: "18px",
            }}
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ scale: 0.94, y: 14 }}
              animate={{ scale: 1, y: 0 }}
              className={iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}
              style={{
                width: "100%",
                maxWidth: "460px",
                borderRadius: "22px",
                padding: "20px",
                display: "flex",
                flexDirection: "column",
                gap: "12px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                }}
              >
                <div style={{ fontWeight: 800, fontSize: "1.05rem" }}>
                  Keyboard Shortcuts
                </div>
                <button
                  onClick={() => setShortcutsOpen(false)}
                  className="btn-glass"
                  aria-label="Close shortcuts"
                  style={{ width: 30, height: 30, borderRadius: 8 }}
                >
                  <X size={15} />
                </button>
              </div>
              {[
                ["Space", "Play / Pause"],
                ["← / →", "Seek -5s / +5s"],
                ["Shift + ← / →", "Previous / Next Track"],
                ["↑ / ↓", "Volume Up / Down"],
                ["M", "Mute / Unmute"],
                ["F", "Fullscreen Now Playing"],
                ["Q", "Toggle Queue Drawer"],
                ["E", "Toggle Equalizer"],
                ["X", "Toggle Shuffle"],
                ["R", "Cycle Repeat (Off / All / One)"],
                ["S", "Your Sound Stats"],
                ["?", "Toggle Shortcuts Cheat Sheet"],
              ].map(([key, desc]) => (
                <div
                  key={key}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "7px 10px",
                    borderRadius: "10px",
                    background: "rgba(0,0,0,0.24)",
                    fontSize: "0.84rem",
                  }}
                >
                  <code
                    style={{
                      background: "rgba(255,255,255,0.14)",
                      padding: "2px 8px",
                      borderRadius: "6px",
                      fontWeight: 700,
                    }}
                  >
                    {key}
                  </code>
                  <span style={{ opacity: 0.86 }}>{desc}</span>
                </div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <PwaManager />
      <ToastHost />
    </>
  );
}