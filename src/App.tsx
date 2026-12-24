import { useCallback, useEffect, useMemo, useState, useLayoutEffect, type ReactNode } from "react";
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
  Settings,
  Download,
  Minimize2,
  Maximize2,
  Save,
  Keyboard,
  EyeOff,
  PanelLeftClose,
  PanelLeftOpen,
  TrendingUp,
  Wand2,
  X,
  Users,
  Compass,
  Monitor,
} from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { Background } from "./Background";
import { QueueGrid } from "./components/QueueGrid";
import { PlayerBar } from "./components/PlayerBar";
import { NowPlayingModal } from "./components/NowPlayingModal";
import { SearchView } from "./components/SearchView";
import { LibraryView } from "./components/LibraryView";
import { LikedView } from "./components/LikedView";
import { HomeShelves } from "./components/HomeShelves";
import { PlaylistsView } from "./components/PlaylistsView";
import { CommandPalette } from "./components/CommandPalette";
import { FloatingPlayer } from "./components/FloatingPlayer";
import { JamPanel } from "./components/JamPanel";
import { PromptModal } from "./components/PromptModal";
import { SongVersion } from "./components/SongVersion";
import { BlendModal } from "./components/BlendModal";
import { GuessGame } from "./components/GuessGame";
import { Samples } from "./components/Samples";
import { PlaylistFolders } from "./components/PlaylistFolders";
import { CarMode } from "./components/CarMode";
import { BottomNav } from "./components/BottomNav";
import { HomeScreenHint } from "./components/AppleDevice";
import { IOS } from "./platform";
import { LockScreenLyrics } from "./components/LockScreenLyrics";
import { startScrobbling } from "./scrobble";
import { restoreAlarm } from "./alarm";
import { bookmarkNow } from "./bookmarks";
import { startConnect } from "./connect";
import { useScrollMemory } from "./useScrollMemory";
import { startLongPress } from "./longPress";
import { greeting } from "./homeCards";
import { profileId, readRegistry } from "./profiles";
import { RemoteCard, RemotePanel } from "./components/RemotePanel";
import { isAndroidApp, startAndroidBridge } from "./android";
import { startSongAudio } from "./songAudio";
import { SongInfo } from "./components/SongInfo";
import { resumeJam } from "./jam";
import { QueueEQDrawer } from "./components/QueueEQDrawer";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";
import { PlaylistView } from "./components/PlaylistView";
import { ArtistLink, MoreButton } from "./components/SongActions";
import { songMenu } from "./songMenu";
import { useUiStore } from "./store/ui";
import { artistName } from "./store/blocking";
import { startRadio as playRadio } from "./radio";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { ToastHost } from "./components/ToastHost";
import { PwaManager } from "./components/PwaManager";
import { AlbumView, ArtistView, DiscoverView, DownloadedView, PageLoader, SettingsView, SmartPlaylistsView, SoundView } from "./components/LazyPages";
import { startAutoOffline, downloadOffline, removeOffline } from "./offline";
import { usePlayerStore } from "./store/player";
import { audioEngine } from "./audio/audioEngine";
import { pushToast } from "./utils/toast";
import { tr, trn, locale } from "./i18n";

type SideTool = false | null | { name: string; hint?: string; icon: ReactNode; run: () => void; on?: boolean; wide?: boolean };

const QUICK_MIXES = [
  { label: tr("Synthwave"), seed: "synthwave retrowave mix" },
  { label: tr("Lo-Fi Study"), seed: "lofi hip hop chill beats" },
  { label: tr("Electronic"), seed: "electronic dance music mix" },
  { label: tr("Jazz Cafe"), seed: "smooth jazz cafe music" },
];

/**
 * Deterministic "Made For You" daily mixes. The picks rotate every day
 * (dayIndex seed) and the first two slots are personalized from your
 * most-played artists, like Apple Music's auto-generated stations.
 */
function getDailyMixes(playCounts: Record<string, { artist: string; count: number }>, favoriteArtists: string[]): Array<{ label: string; seed: string }> {
  // Your own midnight, not London's.
  const dayIndex = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);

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
    label: tr("More {artist}", { artist }),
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
    backgroundStyle,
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
    toggleFavorite,
    createPlaylist,
    createPlaylistWithTracks,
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
      backgroundStyle: s.backgroundStyle,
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
      toggleFavorite: s.toggleFavorite,
      createPlaylist: s.createPlaylist,
      createPlaylistWithTracks: s.createPlaylistWithTracks,
      toggleMiniPlayerMode: s.toggleMiniPlayerMode,
      nextTrack: s.nextTrack,
      prevTrack: s.prevTrack,
    }))
  );

  const activeNav = useUiStore((s) => s.view);
  const { ref: pageRef, onScroll: onPageScroll } = useScrollMemory();
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  // Read again on each visit, so a new name or a new time of day shows.
  const hello = useMemo(
    () => greeting(new Date(), activeNav === "home" ? readRegistry().list.find((p) => p.id === profileId)?.name : undefined),
    [activeNav]
  );
  const selectedPlaylistId = useUiStore((s) => s.playlistId);
  const expanded = useUiStore((s) => s.nowPlayingOpen);
  const pickerTrack = useUiStore((s) => s.pickerTrack);
  const { go: setActiveNav, openPlaylist, setNowPlayingOpen: setExpanded, pickPlaylist } = useUiStore.getState();
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [newPlaylistTitle, setNewPlaylistTitle] = useState("");
  const drawerTab = useUiStore((s) => s.drawerTab);
  const { setDrawer: setDrawerTab, toggleDrawer, setPaletteOpen } = useUiStore.getState();
  const privateSession = usePlayerStore((s) => s.privateSession);
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 900 : false
  );
  const sidebarCollapsed = usePlayerStore((s) => s.sidebarCollapsed);
  const rail = !isMobile && sidebarCollapsed;
  const [radioLoading, setRadioLoading] = useState(false);
  const [radioSeed, setRadioSeed] = useState("");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const currentTrack = tracks[currentIndex] ?? null;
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
    document.body.classList.toggle("ios", IOS);
    document.body.classList.toggle("ios-direct", audioEngine.direct);
    root.style.setProperty(
      "--fluid-sensitivity",
      String(fluidSensitivity ?? 1)
    );
  }, [glassClarity, iosLiquidGlass, compactMode, fluidSensitivity]);

  useEffect(() => (IOS ? startLongPress() : undefined), []);

  // In full screen the app steps aside so the animation is clear behind the player.
  const hasTrack = Boolean(currentTrack);
  useLayoutEffect(() => {
    document.body.classList.toggle("immersive", expanded && hasTrack && !miniPlayerMode && backgroundStyle === "spiral");
  }, [expanded, hasTrack, miniPlayerMode, backgroundStyle]);

  // The installed app's right-click shortcuts open a page directly.
  useEffect(() => {
    const go = new URLSearchParams(window.location.search).get("go");
    if (go !== "search" && go !== "liked" && go !== "library" && go !== "discover") return;
    useUiStore.getState().go(go);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 900);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => startAutoOffline(), []);
  useEffect(() => void resumeJam(), []);
  useEffect(() => startAndroidBridge(), []);
  useEffect(() => startSongAudio({ save: downloadOffline, remove: removeOffline }), []);
  useEffect(() => startScrobbling(), []);
  useEffect(() => startConnect(), []);
  useEffect(() => restoreAlarm(), []);
  const jamRunning = useUiStore((s) => s.jam !== null);
  // A phone or tablet using the computer's link: it can control the computer.
  const remote = useUiStore((s) => s.remote !== null);

  // The tab and taskbar show what is playing.
  const nowTitle = tracks[currentIndex]?.title;
  const nowArtist = tracks[currentIndex]?.artist;
  useEffect(() => {
    document.title = isPlaying && nowTitle ? `${nowTitle} · ${artistName(nowArtist ?? "")}` : "Monkey Music";
  }, [isPlaying, nowTitle, nowArtist]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K works everywhere, also while typing.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        if (!e.repeat) usePlayerStore.getState().toggleSidebar();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const ui = useUiStore.getState();
        // Under another window it would open out of sight and swallow the keys.
        if (ui.paletteOpen) ui.setPaletteOpen(false);
        else if (!document.querySelector('[aria-modal="true"]')) ui.setPaletteOpen(true);
        return;
      }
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

      // A held key must not flick a switch over and over; seeking and volume
      // (the plain arrows) are the ones meant to repeat.
      if (e.repeat && (!e.code.startsWith("Arrow") || e.shiftKey)) {
        if (e.code === "Space") e.preventDefault();
        return;
      }
      // Letters stay quiet behind an open window ("?" still closes the help).
      if (e.key.length === 1 && e.key !== " " && e.key !== "?" && document.querySelector('[aria-modal="true"]')) {
        return;
      }
      // Nor do space and the arrows reach the player behind one. (Car mode is the player.)
      if ((e.code === "Space" || e.code.startsWith("Arrow")) && document.querySelector('[aria-modal="true"]:not(.car-mode)')) {
        return;
      }

      const s = usePlayerStore.getState();
      if (e.key === "?") {
        e.preventDefault();
        // Closes always; opens only when it would not be hidden under another window.
        setShortcutsOpen((open) => !open && !document.querySelector('[aria-modal="true"]'));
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
        audioEngine.seek(s.duration ? Math.min(s.duration, s.progress + 5) : s.progress + 5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        audioEngine.seek(Math.max(0, s.progress - 5));
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        s.setVolume(Math.min(1, s.volume + 0.05));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        s.setVolume(Math.max(0, s.volume - 0.05));
      } else if (e.key.toLowerCase() === "l") {
        const track = s.tracks[s.currentIndex];
        if (track) s.toggleFavorite(track);
      } else if (e.key.toLowerCase() === "m") {
        s.setVolume(s.volume > 0 ? 0 : 0.8);
      } else if (e.key.toLowerCase() === "f") {
        const open = useUiStore.getState().nowPlayingOpen;
        if (open || s.tracks[s.currentIndex]) setExpanded(!open);
      } else if (e.key.toLowerCase() === "e") {
        useUiStore.getState().toggleDrawer("eq");
      } else if (e.key.toLowerCase() === "q") {
        useUiStore.getState().toggleDrawer("queue");
      } else if (e.key.toLowerCase() === "x") {
        s.toggleShuffle();
      } else if (e.key.toLowerCase() === "b") {
        bookmarkNow();
      } else if (e.key.toLowerCase() === "r") {
        s.cycleRepeat();
      } else if (e.key.toLowerCase() === "s") {
        useUiStore.getState().go("stats");
      } else if (e.key === "Escape") {
        useUiStore.getState().setDrawer(null);
        useUiStore.getState().closeMenu();
        setShortcutsOpen(false);
      }
    };
    // Escape leaves the full-screen player when nothing is open on top of it.
    // Heard before anything else, so that the same press cannot first close a
    // window and then the player under it.
    const onEscape = (e: KeyboardEvent) => {
      const { nowPlayingOpen, drawerTab, menu } = useUiStore.getState();
      if (e.key !== "Escape" || e.repeat || !nowPlayingOpen || drawerTab || menu) return;
      if (document.querySelector('[aria-modal="true"], [role="menu"], .visuals-only')) return;
      setExpanded(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keydown", onEscape, true);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", onEscape, true);
    };
  }, [setExpanded]);

  const showShortcuts = useCallback(() => setShortcutsOpen(true), [setShortcutsOpen]);

  async function startRadio(customSeed?: string) {
    const seed =
      customSeed?.trim() ||
      radioSeed.trim() ||
      (currentTrack
        ? `${currentTrack.title} ${currentTrack.artist}`
        : "chill synthwave electronic");
    setRadioLoading(true);
    await playRadio(seed, `"${customSeed?.trim() || radioSeed.trim() || currentTrack?.title || tr("your mix")}"`);
    setRadioLoading(false);
  }

  function handleSaveRadioAsPlaylist() {
    if (tracks.length === 0) {
      pushToast(tr("Queue is empty — start a mix or play a song first"), "warn");
      return;
    }
    const label =
      radioSeed.trim() ||
      (currentTrack
        ? tr("Mix: {title}", { title: currentTrack.title })
        : tr("Radio Mix {time}", { time: new Date().toLocaleTimeString(locale()) }));
    const id = createPlaylistWithTracks(label, tracks);
    openPlaylist(id);
    pushToast(tr("Saved {n} tracks to playlist \"{label}\"", { n: tracks.length, label }), "success");
  }

  function handleCreateSidebarPlaylist(e: React.SyntheticEvent) {
    e.preventDefault();
    const clean = newPlaylistTitle.trim();
    if (!clean) return;
    const id = createPlaylist(clean);
    setNewPlaylistTitle("");
    setCreatingPlaylist(false);
    openPlaylist(id);
    pushToast(tr("Playlist \"{clean}\" created", { clean }), "success");
  }

  const fullScreen = expanded && Boolean(currentTrack) && !miniPlayerMode;
  return (
    <>
      <Background
        coverUrl={currentTrack?.coverUrl}
        isPlaying={isPlaying}
        enableBeat={enableBeat}
        fluidSensitivity={fluidSensitivity}
        isMobileLayout={isMobile}
        style={backgroundStyle}
        full={fullScreen}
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
                {tr("Monkey Mini Player")}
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
                <Maximize2 size={14} /> {tr("Full App")}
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
                    aria-label={tr("Previous track")}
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
                    aria-label={isPlaying ? tr("Pause") : tr("Play")}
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
                    aria-label={tr("Next track")}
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
                {tr("No track playing. Exit mini player to pick a song.")}
              </div>
            )}
          </motion.div>
        </div>
      ) : (
        <div
          className={`app-layout ${compactMode ? "compact-mode" : ""}`}
          style={{
            position: "relative",
            zIndex: 1,
            display: "flex",
            flexDirection: isMobile ? "column" : "row",
            height: "100dvh",
            paddingBottom: isMobile ? "150px" : "clamp(86px, 11vh, 122px)",
            width: "100%",
          }}
        >
          {!isMobile && (
          <aside
            className={`sidebar ${rail ? "sidebar-rail" : ""} ${iosLiquidGlass === false ? "glass-panel" : "liquid-glass-ios"}`}
            style={{
              width: isMobile ? "auto" : rail ? 68 : "clamp(215px, 15vw, 305px)",
              margin: isMobile
                ? "10px 12px 0"
                : "clamp(12px, 1vw, 22px) 0 0 clamp(12px, 1vw, 22px)",
              borderRadius: isMobile ? "16px" : "clamp(16px, 1.3vw, 24px)",
              padding: isMobile
                ? "10px 12px"
                : rail
                ? "14px 8px"
                : "clamp(14px, 1.3vw, 24px) clamp(10px, 1vw, 18px)",
              display: "flex",
              flexDirection: isMobile ? "row" : "column",
              alignItems: isMobile ? "center" : "stretch",
              gap: isMobile ? "6px" : "4px",
              flexShrink: 0,
              overflowY: "auto",
              overflowX: isMobile ? "auto" : "hidden",
            }}
          >
            <div className="side-head" style={{ marginRight: isMobile ? "auto" : 0 }}>
              {!rail && <div className="side-brand" translate="no">Monkey Music</div>}
              {!isMobile && (
                <button
                  className="btn-glass side-toggle"
                  onClick={() => usePlayerStore.getState().toggleSidebar()}
                  aria-label={rail ? tr("Expand sidebar") : tr("Collapse sidebar")}
                  aria-expanded={!rail}
                  title={`${rail ? tr("Expand sidebar") : tr("Collapse sidebar")} (Ctrl+B)`}
                >
                  {rail ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
                </button>
              )}
            </div>

            {[
              { id: "home", label: tr("Home"), icon: Home },
              { id: "search", label: tr("Search"), icon: Search },
              { id: "discover", label: tr("Discover"), icon: Compass },
              { id: "liked", label: tr("Liked Music"), icon: Heart },
              { id: "downloaded", label: tr("Downloaded"), icon: Download },
              { id: "library", label: tr("Library"), icon: Library },
              // The full list is below when the sidebar is open.
              ...(rail ? [{ id: "playlists", label: tr("Playlists"), icon: ListMusic }] : []),
              { id: "smart", label: tr("Smart Playlists"), icon: Wand2 },
              { id: "stats", label: tr("Your Sound"), icon: TrendingUp },
              { id: "settings", label: tr("Settings"), icon: Settings },
            ].map(({ id, label, icon: Icon }) => {
              const active = activeNav === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveNav(id as Parameters<typeof setActiveNav>[0])}
                  className={`side-item btn-glass ${active ? "btn-glass-active" : ""}`}
                  aria-label={rail ? label : undefined}
                  aria-current={active ? "page" : undefined}
                  title={rail ? label : undefined}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: rail ? "center" : "flex-start",
                    flexShrink: 0,
                    gap: isMobile ? "6px" : "11px",
                    padding: isMobile
                      ? "8px 10px"
                      : rail
                      ? "8px 0"
                      : "clamp(6px, 0.55vw, 9px) 12px",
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
                  {!rail && label}
                </button>
              );
            })}

            <div className="side-tools">
              {(
                [
                  // Folded, the Search icon is enough, and "?" still shows the shortcuts.
                  !rail && { name: tr("Quick Search"), hint: tr("Quick search (Ctrl+K)"), icon: <Search size={14} />, run: () => setPaletteOpen(true), wide: true },
                  remote && { name: tr("Computer"), icon: <Monitor size={14} />, run: () => useUiStore.getState().setRemoteOpen(true) },
                  // A Jam is started on the computer itself.
                  !isAndroidApp() && !remote && {
                    name: jamRunning ? tr("Jam On") : tr("Jam"), hint: tr("Let friends on your Wi-Fi add songs"), icon: <Users size={14} />,
                    run: () => useUiStore.getState().setJamOpen(true), on: jamRunning,
                  },
                  privateSession && {
                    name: tr("Private Session"), hint: tr("Nothing you play is remembered. Click to turn off."), icon: <EyeOff size={14} />,
                    run: () => usePlayerStore.getState().togglePrivateSession(), on: true, wide: true,
                  },
                  !isMobile && { name: tr("Mini"), hint: tr("Switch to compact Mini-Player Widget"), icon: <Minimize2 size={14} />, run: toggleMiniPlayerMode },
                  !isMobile && !rail && { name: tr("Keys"), hint: tr("Keyboard Shortcuts (?)"), icon: <Keyboard size={14} />, run: () => setShortcutsOpen(true) },
                ] as SideTool[]
              ).map(
                (tool) =>
                  tool && (
                    <button
                      key={tool.name}
                      className={`btn-glass side-tool ${tool.wide ? "side-tool-wide" : ""} ${tool.on ? "btn-glass-active" : ""}`}
                      onClick={tool.run}
                      aria-label={rail ? tool.name : undefined}
                      title={rail ? tool.name : tool.hint}
                    >
                      {tool.icon}
                      {!rail && <span>{tool.name}</span>}
                    </button>
                  )
              )}
            </div>

            {!isMobile && (
              <div
                className="side-playlists"
              >
                <div className="side-playlists-head">
                  <span
                    className="side-label"
                    style={{
                      fontSize: "0.72rem",
                      letterSpacing: "0.1em",
                      textTransform: "uppercase",
                      opacity: 0.68,
                      fontWeight: 700,
                    }}
                  >
                    {tr("Playlists")}
                  </span>
                  <button
                    onClick={() => {
                      // Naming one needs room to type.
                      if (rail) usePlayerStore.getState().toggleSidebar();
                      setCreatingPlaylist((v) => rail || !v);
                    }}
                    className="btn-glass"
                    aria-label={tr("Create playlist")}
                    style={{
                      width: "28px",
                      height: "28px",
                      flexShrink: 0,
                      borderRadius: "7px",
                    }}
                    title={tr("Create playlist")}
                  >
                    <Plus size={14} />
                  </button>
                </div>

                {creatingPlaylist && !rail && (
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
                      placeholder={tr("Playlist name...")}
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
                      {tr("Add")}
                    </button>
                  </form>
                )}

                <div className="side-list">
                  {rail ? (
                    playlists.map((pl) => {
                      const cover = pl.cover ?? pl.tracks[0]?.coverUrl;
                      return (
                        <button
                          key={pl.id}
                          onClick={() => openPlaylist(pl.id)}
                          className={`btn-glass side-cover ${activeNav === "playlist" && selectedPlaylistId === pl.id ? "btn-glass-active" : ""}`}
                          aria-label={pl.name}
                          title={pl.name}
                        >
                          {cover ? <img src={cover} alt="" /> : <ListMusic size={16} />}
                        </button>
                      );
                    })
                  ) : playlists.length === 0 ? (
                    <div
                      style={{
                        fontSize: "0.74rem",
                        opacity: 0.62,
                        padding: "4px 8px",
                      }}
                    >
                      {tr("No playlists yet. Click + above or save from any track.")}
                    </div>
                  ) : (
                    <PlaylistFolders
                      playlists={playlists}
                      item={(pl) => {
                      const active =
                        activeNav === "playlist" &&
                        selectedPlaylistId === pl.id;
                      const cover = pl.cover ?? pl.tracks[0]?.coverUrl;
                      return (
                        <button
                          key={pl.id}
                          onClick={() => openPlaylist(pl.id)}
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
                            flexShrink: 0,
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
                                width: 38,
                                height: 38,
                                borderRadius: 6,
                                objectFit: "cover",
                                flexShrink: 0,
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 38,
                                height: 38,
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
                              {trn(pl.tracks.length, "{n} song", "{n} songs")}
                            </div>
                          </div>
                        </button>
                      );
                    }}
                    />
                  )}
                </div>
              </div>
            )}
          </aside>
          )}

          <main
            ref={pageRef}
            onScroll={onPageScroll}
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              padding: isMobile ? "18px 16px" : "clamp(18px, 2vw, 38px) clamp(20px, 2.4vw, 52px)",
              width: "100%",
              maxWidth: "100%",
            }}
          >
            <div ref={setStatusSlot} />
            <PageLoader key={activeNav}>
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
              <SoundView />
            ) : activeNav === "smart" ? (
              <SmartPlaylistsView />
            ) : activeNav === "playlists" ? (
              <PlaylistsView />
            ) : activeNav === "playlist" ? (
              <PlaylistView />
            ) : activeNav === "discover" ? (
              <DiscoverView />
            ) : activeNav === "album" ? (
              <AlbumView />
            ) : activeNav === "artist" ? (
              <ArtistView />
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
                    {hello}
                  </h1>
                  <p
                    style={{
                      opacity: 0.8,
                      fontSize: "clamp(0.84rem, 0.9vw, 1.05rem)",
                    }}
                  >
                    {isMobile
                      ? tr("Tap a song to play it, or ⋯ for more.")
                      : tr("Right-click any track for quick actions. Press ? for shortcuts.")}
                  </p>
                </header>

                <RemoteCard />
                <HomeShelves />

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
                      <Sparkles size={15} /> {tr("Made For You")}
                    </span>
                    <span style={{ fontSize: "0.72rem", opacity: 0.6 }}>
                      {tr("Daily mixes — new picks every day")}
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
                    placeholder={tr("Start a Radio Mix from any artist / vibe (or leave blank to use current song)...")}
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
                    {tr("Play Radio Mix")}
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
                    title={tr("Save current radio mix / queue as a Playlist")}
                  >
                    <Save size={15} /> {tr("Save Mix")}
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
                      <Clock size={15} /> {tr("Recently Played")}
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
                          {...songMenu(track)}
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
                  <section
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
                        {isPlaying ? tr("PLAYING NOW") : tr("PAUSED")}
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
                        <ArtistLink artist={currentTrack.artist} />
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
                          {isPlaying ? <Pause size={16} fill="#0a0a0f" /> : <Play size={16} fill="#0a0a0f" />}
                          {isPlaying ? tr("Pause") : tr("Play Now")}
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
                            ? tr("Loved")
                            : tr("Love")}
                        </button>
                        <MoreButton track={currentTrack} size={38} />
                      </div>
                    </div>
                  </section>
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
                      {tr("Ready when you are")}
                    </h2>
                    <p
                      style={{
                        opacity: 0.78,
                        fontSize: "0.9rem",
                        marginBottom: "16px",
                      }}
                    >
                      {tr("Pick a Quick Mix above, search any artist, or scan your local folder.")}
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
                        {tr("Go to Search")}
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
                        {tr("Open Local Library")}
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
                      {tr("Your Queue ({n})", { n: tracks.length })}
                    </h3>
                    <QueueGrid />
                  </section>
                )}
              </>
            )}
            </PageLoader>
          </main>
        </div>
      )}

      {!miniPlayerMode && (
        <PlayerBar
          onExpand={() => setExpanded(true)}
          onToggleDrawer={toggleDrawer}
        />
      )}

      <AnimatePresence>
        {expanded && currentTrack && !miniPlayerMode && (
          <NowPlayingModal
            onClose={() => setExpanded(false)}
            isMobile={isMobile}
            onToggleDrawer={toggleDrawer}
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
          onClose={() => pickPlaylist(null)}
        />
      )}

      <TrackContextMenu />
      <CommandPalette onShowShortcuts={showShortcuts} />
      <FloatingPlayer />
      <JamPanel />
      <RemotePanel />
      <PromptModal />
      <BlendModal />
      <GuessGame />
      <Samples />
      <CarMode />
      <SongInfo />
      <SongVersion />

      <AnimatePresence>
        {shortcutsOpen && (
          // Only the shade fades here: fading the whole layer would switch the
          // card's frosted glass off until the end.
          <motion.div
            initial={{ backgroundColor: "rgba(0,0,0,0)" }}
            animate={{ backgroundColor: "rgba(0,0,0,0.62)" }}
            exit={{ backgroundColor: "rgba(0,0,0,0)" }}
            onClick={() => setShortcutsOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={tr("Keyboard shortcuts")}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 110,
              display: "grid",
              placeItems: "center",
              padding: "18px",
            }}
          >
            <motion.div
              onClick={(e) => e.stopPropagation()}
              initial={{ opacity: 0, scale: 0.94, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96 }}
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
                  {tr("Keyboard Shortcuts")}
                </div>
                <button
                  onClick={() => setShortcutsOpen(false)}
                  className="btn-glass"
                  aria-label={tr("Close shortcuts")}
                  style={{ width: 30, height: 30, borderRadius: 8 }}
                >
                  <X size={15} />
                </button>
              </div>
              {[
                [tr("Space"), tr("Play / Pause")],
                ["← / →", tr("Seek -5s / +5s")],
                ["Shift + ← / →", tr("Previous / Next Track")],
                ["↑ / ↓", tr("Volume Up / Down")],
                ["M", tr("Mute / Unmute")],
                ["L", tr("Like the Current Song")],
                ["F", tr("Fullscreen Now Playing")],
                ["V", tr("Visuals Only, in full screen")],
                ["Esc", tr("Close a window, then leave full screen")],
                ["Q", tr("Toggle Queue Drawer")],
                ["E", tr("Toggle Equalizer")],
                ["X", tr("Toggle Shuffle")],
                ["B", tr("Bookmark this moment")],
                ["R", tr("Cycle Repeat (Off / All / One)")],
                ["S", tr("Your Sound Stats")],
                ["Ctrl / ⌘ + K", tr("Quick Search")],
                ["Ctrl / ⌘ + B", tr("Collapse or expand the sidebar")],
                ["?", tr("Toggle Shortcuts Cheat Sheet")],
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

      <PwaManager slot={statusSlot} />
      <LockScreenLyrics />
      {!miniPlayerMode && <HomeScreenHint />}
      {isMobile && !miniPlayerMode && <BottomNav />}
      <ToastHost />
    </>
  );
}