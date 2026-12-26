import { keepsPhoneCopies, startPhoneSync } from "./phoneStore";
import { useCallback, useEffect, useState, useLayoutEffect } from "react";
import { AnimatePresence } from "framer-motion";
import { useShallow } from "zustand/react/shallow";
import { Background } from "./Background";
import { PlayerBar } from "./components/PlayerBar";
import { NowPlayingModal } from "./components/NowPlayingModal";
import { Pages } from "./components/Pages";
import { Sidebar } from "./components/Sidebar";
import { MiniPlayer } from "./components/MiniPlayer";
import { ShortcutsSheet } from "./components/ShortcutsSheet";
import { useShortcuts } from "./useShortcuts";
import { CommandPalette } from "./components/CommandPalette";
import { FloatingPlayer } from "./components/FloatingPlayer";
import { JamPanel } from "./components/JamPanel";
import { PromptModal } from "./components/PromptModal";
import { SongVersion } from "./components/SongVersion";
import { SongTimes } from "./components/SongTimes";
import { BlendModal } from "./components/BlendModal";
import { GuessGame } from "./components/GuessGame";
import { Samples } from "./components/Samples";
import { CarMode } from "./components/CarMode";
import { BottomNav } from "./components/BottomNav";
import { HomeScreenHint } from "./components/AppleDevice";
import { IOS } from "./platform";
import { LockScreenLyrics } from "./components/LockScreenLyrics";
import { startScrobbling } from "./scrobble";
import { restoreAlarm } from "./alarm";
import { storageBlocked } from "./storageGuard";
import { startConnect } from "./connect";
import { useScrollMemory } from "./useScrollMemory";
import { startLongPress } from "./longPress";
import { RemotePanel } from "./components/RemotePanel";
import { startAndroidBridge } from "./android";
import { startSongAudio } from "./songAudio";
import { SongInfo } from "./components/SongInfo";
import { resumeJam } from "./jam";
import { DrawerHost } from "./components/DrawerHost";
import { PlaylistPickerModal } from "./components/PlaylistPickerModal";
import { useUiStore } from "./store/ui";
import { artistName } from "./store/blocking";
import { TrackContextMenu } from "./components/TrackContextMenu";
import { ToastHost } from "./components/ToastHost";
import { PwaManager } from "./components/PwaManager";
import { DevicePrompt } from "./components/Devices";
import { startAutoOffline, adoptDownloads, downloadOffline, removeOffline, finishPendingDownloads } from "./offline";
import { startAutoEpisodes } from "./autoEpisodes";
import { readRegistry } from "./profiles";
import { usePlayerStore } from "./store/player";
import { LYRIC_SCALE } from "./lyricSize";
import { tr } from "./i18n";
import { pushToast } from "./utils/toast";
import { audioEngine } from "./audio/audioEngine";

export default function App() {
  // Only what the frame around the pages shows: likes, playlists and play counts
  // are listened to by the parts that draw them.
  const {
    currentTrack, isPlaying, enableBeat, fluidSensitivity, backgroundStyle, compactMode, lyricSize,
    miniPlayerMode, glassClarity, iosLiquidGlass, glassBlur,
  } = usePlayerStore(
    useShallow((s) => ({
      currentTrack: s.tracks[s.currentIndex] ?? null,
      isPlaying: s.isPlaying,
      enableBeat: s.enableBeat,
      fluidSensitivity: s.fluidSensitivity,
      backgroundStyle: s.backgroundStyle,
      lyricSize: s.lyricSize,
      compactMode: s.compactMode,
      miniPlayerMode: s.miniPlayerMode,
      glassClarity: s.glassClarity,
      iosLiquidGlass: s.iosLiquidGlass,
      glassBlur: s.glassBlur,
    }))
  );

  const { ref: pageRef, onScroll: onPageScroll } = useScrollMemory();
  const [statusSlot, setStatusSlot] = useState<HTMLElement | null>(null);
  const expanded = useUiStore((s) => s.nowPlayingOpen);
  const pickerTrack = useUiStore((s) => s.pickerTrack);
  const { setNowPlayingOpen: setExpanded, pickPlaylist } = useUiStore.getState();
  const { toggleDrawer } = useUiStore.getState();
  const [isMobile, setIsMobile] = useState(
    typeof window !== "undefined" ? window.innerWidth < 900 : false
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useShortcuts(setShortcutsOpen);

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
    document.body.classList.toggle("clear-glass", glassBlur === false);
    document.body.classList.toggle("compact-mode", Boolean(compactMode));
    document.body.classList.toggle("ios", IOS);
    document.body.classList.toggle("ios-direct", audioEngine.direct);
    root.style.setProperty(
      "--fluid-sensitivity",
      String(fluidSensitivity ?? 1)
    );
    root.style.setProperty("--lyric-scale", String(LYRIC_SCALE[lyricSize]));
  }, [glassClarity, iosLiquidGlass, glassBlur, compactMode, fluidSensitivity, lyricSize]);

  useEffect(() => (IOS ? startLongPress() : undefined), []);

  // In full screen the app steps aside so the animation is clear behind the player.
  const hasTrack = Boolean(currentTrack);
  useLayoutEffect(() => {
    // The visualizer and the cover colours fill the screen by themselves.
    document.body.classList.toggle("immersive", expanded && hasTrack && !miniPlayerMode && backgroundStyle !== "classic");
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
  useEffect(() => void finishPendingDownloads(), []);
  useEffect(() => startPhoneSync(), []);
  useEffect(() => startAutoEpisodes(), []);
  // With one user, every file saved on this computer is in their downloads.
  useEffect(() => {
    if (readRegistry().list.length <= 1) void adoptDownloads();
  }, []);
  useEffect(() => void resumeJam(), []);
  useEffect(() => startAndroidBridge(), []);
  // On a device with its own copies, nothing is deleted unless you delete it.
  useEffect(() => startSongAudio({ save: downloadOffline, remove: keepsPhoneCopies() ? async () => true : removeOffline }), []);
  useEffect(() => startScrobbling(), []);
  useEffect(() => startConnect(), []);
  useEffect(() => restoreAlarm(), []);
  useEffect(() => {
    if (storageBlocked) {
      pushToast(tr("This browser is blocking storage, so nothing will be saved. Allow cookies to keep your music."), "warn");
    }
  }, []);
  // The tab and taskbar show what is playing.
  const nowTitle = currentTrack?.title;
  const nowArtist = currentTrack?.artist;
  useEffect(() => {
    document.title = isPlaying && nowTitle ? `${nowTitle} · ${artistName(nowArtist ?? "")}` : "Monkey Music";
  }, [isPlaying, nowTitle, nowArtist]);

  const showShortcuts = useCallback(() => setShortcutsOpen(true), [setShortcutsOpen]);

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
        <MiniPlayer />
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
          {!isMobile && <Sidebar onShowShortcuts={showShortcuts} />}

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
            <Pages isMobile={isMobile} />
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

      <DrawerHost />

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
      <SongTimes />

      <ShortcutsSheet open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <PwaManager slot={statusSlot} />
      <DevicePrompt />
      <LockScreenLyrics />
      {!miniPlayerMode && <HomeScreenHint />}
      {isMobile && !miniPlayerMode && <BottomNav />}
      <ToastHost />
    </>
  );
}