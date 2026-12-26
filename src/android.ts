// Links the web app to the Android app around it: lock screen controls, the
// back button, saving files and the DJ's voice. Does nothing in a browser.
import { playSound, soundName, useAmbient } from "./ambient";
import { settle } from "./transition";
import { onLyricLine, shownAs } from "./nowShowing";
import { usePlayerStore } from "./store/player";
import { useUiStore } from "./store/ui";
import { artistName } from "./store/blocking";
import { audioEngine } from "./audio/audioEngine";
import { videoLink } from "./links";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

export interface AndroidBridge {
  /** True on mobile data or a hotspot that counts it. */
  isMetered?(): boolean;
  isOnline?(): boolean;
  log(message: string): void;
  updateNowPlaying(json: string): void;
  speak(text: string): void;
  setLanguage?(language: string): void;
  /** Room the navigation bar takes under the page, in pixels. */
  bottomInset?(): number;
  /** Opens the phone's voice box; the words come back to monkeyHeard. */
  voiceSearch?(language: string): void;
  stopSpeaking(): void;
  requestMusicPermission(): void;
  saveFile(name: string, mime: string, base64: string): boolean;
  shareText?(text: string): void;
  keepAwake?(on: boolean): void;
}

declare global {
  interface Window {
    /** Provided by the Android app. */
    MonkeyAndroid?: AndroidBridge;
    monkeyMedia?: (command: string) => void;
    monkeyShare?: (text: string) => void;
    /** A shortcut from the app's icon. */
    monkeyGo?: (page: string) => void;
    monkeyBack?: () => boolean;
    monkeyMusicPermission?: (granted: boolean) => void;
    monkeySelfTest?: () => Promise<void>;
    /** The app says the navigation bar's height has changed. */
    monkeyInsets?: (bottom: number) => void;
    /** Set while the app is waiting for what was said. */
    monkeyHeard?: (text: string | null) => void;
    /** The phone's voice finished a line. */
    monkeySpoke?: () => void;
  }
}

export const isAndroidApp = () => typeof window !== "undefined" && Boolean(window.MonkeyAndroid);

/** Play, pause, next and so on, from the lock screen or a headset. */
export function handleMedia(command: string) {
  const state = usePlayerStore.getState();
  // "Pause" on a background sound stops it.
  if (command === "pause" && useAmbient.getState().sound) playSound(null);
  if (command === "play" || command === "pause") {
    void audioEngine.unlock();
    state.setIsPlaying(command === "play");
  } else if (command === "next") state.nextTrack();
  else if (command === "prev") state.prevTrack();
  else if (command === "like") {
    // The heart on the lock screen and in the notification.
    const track = state.tracks[state.currentIndex];
    if (track) state.toggleFavorite(track);
  }
  else if (command.startsWith("seek:")) audioEngine.seek(Number(command.slice(5)));
  else if (command.startsWith("skip:")) audioEngine.skip(Number(command.slice(5)));
}

/** Closes whatever is on top. Returns false when there is nothing to close. */
export function goBack() {
  settle();
  const ui = useUiStore.getState();
  if (ui.carOpen) ui.setCarOpen(false);
  else if (ui.menu) ui.closeMenu();
  else if (ui.paletteOpen) ui.setPaletteOpen(false);
  else if (ui.infoTrack) ui.showInfo(null);
  else if (ui.promptOpen) ui.setPromptOpen(false);
  else if (ui.blend) ui.setBlend(null);
  else if (ui.gameOpen) ui.setGameOpen(false);
  else if (ui.samplesOpen) ui.setSamplesOpen(false);
  else if (ui.jamOpen) ui.setJamOpen(false);
  else if (ui.remoteOpen) ui.setRemoteOpen(false);
  else if (ui.pickerTrack) ui.pickPlaylist(null);
  else if (ui.drawerTab) ui.setDrawer(null);
  else if (ui.nowPlayingOpen) ui.setNowPlayingOpen(false);
  // On a phone, back from a playlist returns to the list of them.
  else if (ui.view === "playlist" && document.body.classList.contains("has-bottom-nav")) ui.go("playlists");
  else if (ui.view !== "home") ui.go("home");
  else return false;
  return true;
}

/**
 * In the Android app the page runs to the bottom edge of the screen, under the
 * navigation bar. The app keeps the other edges clear itself.
 */
export function applyInsets(bottom: number) {
  const root = document.documentElement.style;
  root.setProperty("--safe-bottom", `${Math.max(0, bottom) || 0}px`);
  for (const edge of ["top", "left", "right"]) root.setProperty(`--safe-${edge}`, "0px");
  document.body.classList.add("android-edge");
}

// Before anything is drawn.
if (typeof window !== "undefined" && window.MonkeyAndroid?.bottomInset) {
  window.monkeyInsets = applyInsets;
  applyInsets(window.MonkeyAndroid.bottomInset());
}

/** A song shared from another app, such as YouTube, or a Blend code. */
export async function playShared(text: string) {
  // Only opens the window: nothing is blended until you press the button.
  if (/MONKEY-BLEND:/.test(text)) return useUiStore.getState().setBlend({ code: text });
  // A shared playlist waits in the import box until you press Import.
  if (/MONKEY-LIST:/.test(text)) {
    useUiStore.getState().setSharedList(text);
    useUiStore.getState().go("playlists");
    return pushToast(tr("Press Import to add the shared playlist."), "info");
  }
  const link = videoLink(text);
  if (!link) return pushToast(tr("Monkey Music can only open links to a YouTube song."), "warn");
  try {
    const res = await fetch(`/api/search?q=${encodeURIComponent(link)}`);
    const track = res.ok ? (await res.json()).results?.[0] : null;
    if (!track) throw new Error("nothing");
    void audioEngine.unlock();
    usePlayerStore.getState().playTrackNow(track);
  } catch {
    pushToast(tr("Could not open that link."), "warn");
  }
}

function report() {
  const state = usePlayerStore.getState();
  const track = state.tracks[state.currentIndex];
  // A background sound on its own keeps the app awake, and has a stop button.
  const { sound } = useAmbient.getState();
  if (sound && !state.isPlaying) {
    return window.MonkeyAndroid!.updateNowPlaying(
      JSON.stringify({ title: soundName(sound), artist: "Monkey Music", cover: "", playing: true, position: 0, duration: 0 })
    );
  }
  if (!track) {
    return window.MonkeyAndroid!.updateNowPlaying(
      JSON.stringify({ title: "Monkey Music", artist: "", cover: "", playing: false, position: 0, duration: 0 })
    );
  }
  window.MonkeyAndroid!.updateNowPlaying(
    JSON.stringify({
      // With lyrics on the lock screen, the line being sung.
      ...shownAs({ title: track.title, artist: artistName(track.artist) }),
      cover: track.coverUrl,
      playing: state.isPlaying,
      position: state.progress,
      duration: state.duration || track.duration || 0,
      // Podcasts and books get 15 and 30 second buttons on the lock screen.
      spoken: track.source === "podcast",
      // Songs get a heart there too.
      likable: track.source !== "podcast" && track.source !== "radio",
      liked: state.favorites.includes(track.id),
    })
  );
}

/** Where the bottom bar sits, so a gap under it shows in the test's log. */
function layout() {
  const box = (query: string) => {
    const r = document.querySelector(query)?.getBoundingClientRect();
    return r ? `${Math.round(r.top)}-${Math.round(r.bottom)}` : "none";
  };
  const probe = document.body.appendChild(document.createElement("div"));
  probe.style.cssText = "position:absolute;padding-bottom:env(safe-area-inset-bottom);padding-top:env(safe-area-inset-top)";
  const { paddingTop, paddingBottom } = getComputedStyle(probe);
  probe.remove();
  const tab = document.querySelector(".bottom-nav button");
  const safe = document.documentElement.style.getPropertyValue("--safe-bottom") || "none";
  return `layout height=${window.innerHeight} screen=${window.screen.height} env=${paddingTop}/${paddingBottom} safe=${safe} nav=${box(".bottom-nav")} tab=${tab ? Math.round(tab.getBoundingClientRect().bottom) : "none"} player=${box("footer")}`;
}

/** A quick check, run by the automated tests on an emulator. */
async function selfTest() {
  const log = (text: string) => window.MonkeyAndroid!.log(`SELFTEST ${text}`);
  try {
    log("started");
    log(layout());
    const res = await fetch("/api/search?q=beethoven%20symphony");
    const data = await res.json();
    log(`search ${res.status} ${data.results?.length ?? data.error}`);
    if (!data.results?.length) return;
    // First the stream by itself: the download and serving are Android's part.
    const stream = await fetch(`/api/stream/${data.results[0].id}`, { headers: { Range: "bytes=0-65535" } });
    const bytes = (await stream.arrayBuffer()).byteLength;
    log(`stream ${stream.status} ${bytes} bytes ${stream.headers.get("content-type")}`);
    const again = await fetch("/api/search?q=mozart");
    log(`search-after-update ${again.status}`);
    log("asking to play");
    usePlayerStore.getState().playTrackNow(data.results[0]);
    for (let i = 0; i < 24; i++) {
      await new Promise((r) => setTimeout(r, 5000));
      const { progress, isPlaying } = usePlayerStore.getState();
      log(`playing=${isPlaying} at=${progress.toFixed(1)}`);
      if (progress > 3) return log("PLAYBACK_OK");
    }
  } catch (err) {
    log(`failed ${String(err)}`);
  }
}

export function startAndroidBridge() {
  if (!isAndroidApp()) return () => {};
  window.monkeyMedia = handleMedia;
  window.monkeyBack = goBack;
  window.monkeyShare = (text) => void playShared(text);
  window.monkeyGo = (page) => {
    if (page !== "search" && page !== "liked" && page !== "discover" && page !== "playlists") return;
    useUiStore.getState().setNowPlayingOpen(false);
    useUiStore.getState().go(page);
  };
  window.monkeySelfTest = selfTest;
  window.MonkeyAndroid!.log("APP_READY");

  let last = "";
  let reportedAt = 0;
  let seen = 0;
  const unsubscribe = usePlayerStore.subscribe((state) => {
    const track = state.tracks[state.currentIndex];
    const key = `${track?.id}|${state.isPlaying}|${state.duration > 0}|${state.favorites.includes(track?.id ?? "")}`;
    // Also refresh the position now and then, and at once after a jump either way.
    const jumped = state.progress < seen - 0.5 || state.progress > seen + 2;
    seen = state.progress;
    if (key !== last || jumped || Math.abs(state.progress - reportedAt) > 5) {
      last = key;
      reportedAt = state.progress;
      report();
    }
  });
  const unline = onLyricLine(report);
  const unsound = useAmbient.subscribe((s, before) => s.sound !== before.sound && report());
  return () => {
    unsubscribe();
    unline();
    unsound();
    delete window.monkeyMedia;
    delete window.monkeyBack;
    delete window.monkeyShare;
    delete window.monkeyGo;
    delete window.monkeySelfTest;
  };
}
