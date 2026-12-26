import type { Trim } from "../trim";
import { shuffled, putBack } from "../utils/list";
import { withPlace, type Place } from "../places";
import type { HomeCard } from "../homeCards";
import type { Album } from "../discover";
import { speedKey } from "../speed";
import { freshShuffle, lastHeard, markHeard, rested, type Heard } from "../utils/heard";
import { create } from "zustand";
import type { FlowTune } from "../picking";
import { keepSaved, loadInitialPersisted, pickPersistent } from "./persist";
import {
  MAX_HISTORY,
  makePlaylistId,
  sanitizePersisted,
  uniqueById,
  MAX_EQ_NAME,
  MAX_EQ_PRESETS,
  MAX_LYRIC_OFFSET,
  MAX_PINS,
  MAX_SEARCHES,
  MAX_BOOKMARKS,
} from "./sanitize";
import { loadResume } from "../resume";
import { MOST_LISTS, type SmartList } from "../smartRules";
import type { Backdrop, ColorChoice, Intensity, Scene } from "../visualizer/options";
import type { LyricSize } from "../lyricSize";
import { lighter, type DataSaver } from "../dataSaver";
import { appleAddress, HANDHELD, IOS } from "../platform";
import { computerAway, heldHere, surelyNotHere } from "../computerAway";
import { uniqueSongs } from "../sameSong";
import { artistKey, artistName, isBlocked, type BlockedSong, type BlockList } from "./blocking";
import { tr } from "../i18n";

export interface Track {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  duration?: number;
  /** Shown on lossless files, such as "FLAC 24/96". */
  quality?: string;
  source?: "youtube" | "local" | "archive" | "radio" | "podcast";
  cached?: boolean;
}

export type QueueSnapshot = { tracks: Track[]; currentIndex: number };

export interface Bookmark {
  id: string;
  /** Seconds into the song or episode. */
  at: number;
  /** When it was saved. */
  made: number;
  track: Track;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
  /** The folder it is filed under, if any. */
  folder?: string;
  /** A picture chosen for it (a data: address). */
  cover?: string;
  about?: string;
  /** Its songs do not shape mixes and suggestions. */
  noTaste?: boolean;
  /** Its songs are saved for offline as they are added, on Wi-Fi. */
  keep?: boolean;
}

export interface EQPreset {
  name: string;
  bands: number[];
}

/** A favourite playlist or artist kept at the top of Home. */
export interface Pin {
  type: "playlist" | "artist";
  id: string;
}

export interface FollowedShow {
  id: string;
  title: string;
  author: string;
  artwork: string;
}

export interface PlayHistoryEntry {
  id: string;
  at: number;
}

export const EQ_PRESETS: Record<string, number[]> = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  "Bass Boost": [7, 6, 4.5, 2, 0, 0, 0, 0, 0, 0],
  Vocal: [-2, -1, 0, 2, 4, 4.5, 3, 1, 0, -1],
  Electronic: [5, 4, 1, -1, -2, 1, 3, 4, 5, 3],
  Rock: [4, 3, 1, -1, -2, 0, 2, 3, 4, 4],
  "Lo-Fi": [4, 5, 3, 1, -2, -3, -4, -5, -6, -7],
};

// Each user of this device has their own.

export interface PlayerState {
  tracks: Track[];
  currentIndex: number;
  isPlaying: boolean;
  buffering: boolean;
  bufferingText: string;
  progress: number;
  duration: number;
  volume: number;
  enableBeat: boolean;
  fluidSensitivity: number;
  normalizeAudio: boolean;
  crossfadeSeconds: number;
  autoplayRadio: boolean;
  shuffle: boolean;
  smartShuffle: boolean;
  repeat: "off" | "all" | "one";
  favorites: string[];
  favoriteTracks: Track[];
  playlists: Playlist[];
  playCounts: Record<string, { count: number; title: string; artist: string }>;
  playHistory: PlayHistoryEntry[];
  recentlyPlayed: Track[];
  songTrims: Record<string, Trim>;
  /** A part of one song played over and over; "to" is null until its end is marked. */
  loop: { id: string; from: number; to: number | null } | null;
  setLoop: (loop: PlayerState["loop"]) => void;
  /** Speed changes the pitch too, as on a record: "slowed" and "sped up". */
  pitchFollows: boolean;
  setVibe: (vibe: "slowed" | "sped" | null) => void;
  /** Music found by scanning: it stays whatever is in the queue. */
  localTracks: Track[];
  eqBands: number[];
  eqPreset: string;
  pins: Pin[];
  followedShows: FollowedShow[];
  /** Followed shows whose newest episodes download themselves. */
  autoEpisodes: string[];
  /** The episodes that did, which may be cleared away again. */
  autoSaved: string[];
  /** Smart Playlists made from the listener's own rules. */
  smartLists: SmartList[];
  /** Artists whose new releases are wanted, the last followed last. */
  followedArtists: string[];
  savedAlbums: Album[];
  /** What was played from lately, newest first. */
  recentPlaces: Place[];
  /** Home boxes this user has put away. */
  hiddenCards: HomeCard[];
  /** The animation behind the app. */
  backgroundStyle: "spiral" | "classic" | "off";
  visualScene: Scene;
  visualTint: ColorChoice;
  /** Which way My Flow leans. */
  flowTune: FlowTune;
  setFlowTune: (tune: FlowTune) => void;
  visualIntensity: Intensity;
  /** The line being sung, shown over the animation in "Visuals Only". */
  visualLyrics: boolean;
  recentSearches: string[];
  /** While on, nothing you play is remembered. Not saved. */
  privateSession: boolean;
  /** Turns the lead voice down so you can sing. Not saved. */
  singMode: boolean;
  /** Both channels in both ears (hearing loss in one ear, one earbud). */
  monoAudio: boolean;
  /** Songs and artists that shuffle, mixes and autoplay leave out. */
  blockedSongs: Record<string, BlockedSong>;
  blockedArtists: string[];
  /** Sounds the listener saved under their own names. */
  customEqPresets: EQPreset[];
  /** Seconds each song's synced lyrics are shifted; positive shows them sooner. */
  lyricVersions: Record<string, string>;
  lyricOffsets: Record<string, number>;
  sleepEndsAt: number | null;
  sleepFadeSeconds: number;
  localFolder: string;
  offlineOnly: boolean;
  showSpectrum: boolean;
  showLyrics: boolean;
  /** The words of the line being sung light up one by one. */
  wordLyrics: boolean;
  lyricSize: LyricSize;
  /** How much of the animation shows behind the app. */
  visualBackdrop: Backdrop;
  iosLiquidGlass: boolean;
  /** Off leaves the tab bar and player see-through instead of frosted. */
  glassBlur: boolean;
  glassClarity: number;
  compactMode: boolean;
  /** The seek bars show what is left of a song in place of its length. */
  showTimeLeft: boolean;
  /** The sidebar shows icons only. */
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  /** Music's speed; see speed.ts for the one in use. */
  playbackRate: number;
  /** A speed for each podcast and audiobook. */
  showSpeeds: Record<string, number>;
  reverbMix: number;
  stereoPan: number;
  miniPlayerMode: boolean;
  preloadNext: boolean;
  skipSilence: boolean;
  restartEpoch: number;
  /** Goes up each time a whole new list is started. */
  queueEpoch: number;
  /** Counts the songs and lists you have started yourself (see stillWanted). */
  pickEpoch: number;
  /** Songs saved for offline listening, so they keep their title and artwork. */
  offlineTracks: Record<string, Track>;
  autoOfflineLikes: boolean;
  /** Keep the most played songs saved, downloading only on Wi-Fi. */
  smartDownloads: boolean;
  /** Downloads you deleted yourself: Smart Downloads leaves them alone. */
  notKept: string[];
  dataSaver: DataSaver;
  /** iPhone and iPad: equalizer and beat visuals, at the cost of locked-screen playback. */
  iosEffects: boolean;
  setIosEffects: (on: boolean) => void;
  /** The line being sung shows on the lock screen and car displays. */
  lockLyrics: boolean;
  toggleLockLyrics: () => void;
  /** Jump over the talking in music videos. */
  skipTalking: boolean;
  /** A music video longer than its song plays the song's own audio. */
  songForVideos: boolean;
  /** Songs that do not shape mixes and suggestions. */
  tasteSkips: string[];
  /** Sleep timer option: pause when the current song finishes. */
  sleepAtTrackEnd: boolean;
  /** With the above: how many songs are still to finish before pausing. */
  sleepSongsLeft: number;
  /** Sleep timer option: pause when the chapter being heard ends. */
  sleepChapter: { id: string; starts: number[]; at: number } | null;
  /** `starts` are where the song's chapters begin. */
  sleepAfterChapter: (id: string, starts: number[]) => void;
  /** After a jump: the end of the chapter now being heard. */
  moveSleepChapter: (time: number) => void;
  /** The queue you had before this one, until the app closes. */
  lastQueue: LastQueue | null;
  restoreLastQueue: () => void;

  /** Saved moments, newest first. */
  bookmarks: Bookmark[];
  /** False when that moment is already saved. */
  addBookmark: (track: Track, at: number) => boolean;
  removeBookmark: (id: string) => void;
  markDownloaded: (track: Track) => void;
  unmarkDownloaded: (id: string) => void;
  toggleAutoOfflineLikes: () => void;
  toggleSmartDownloads: () => void;
  setDataSaver: (value: DataSaver) => void;
  toggleSkipTalking: () => void;
  toggleSongForVideos: () => void;
  sleepAfterTrack: (songs?: number) => void;
  setCurrentIndex: (index: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setBuffering: (buffering: boolean, text?: string) => void;
  setProgress: (progress: number) => void;
  setDuration: (duration: number) => void;
  setVolume: (volume: number) => void;
  toggleBeat: () => void;
  setFluidSensitivity: (v: number) => void;
  toggleNormalizeAudio: () => void;
  setCrossfadeSeconds: (sec: number) => void;
  toggleAutoplayRadio: () => void;
  toggleShuffle: () => void;
  toggleSmartShuffle: () => void;
  cycleRepeat: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  playTrackNow: (track: Track) => void;
  /** "byItself" is for what the app starts on its own, not on a press of yours. */
  replaceQueueAndPlay: (list: Track[], startIndex?: number, byItself?: boolean) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  setQueueOrder: (tracks: Track[]) => void;
  removeFromQueue: (index: number) => void;
  /** Puts a removed song back, without changing what is playing. */
  insertInQueue: (track: Track, index: number) => void;
  /** Undoes a removal from the queue without losing what has happened since. */
  undoQueueRemoval: (before: QueueSnapshot, after: QueueSnapshot) => void;
  /** Lines several songs up to play after the current one, in this order. */
  playNextMany: (list: Track[]) => void;
  removeFromQueueMany: (ids: Set<string>) => void;
  /** Deals the songs still to come again. */
  reshuffleUpNext: () => void;
  /** Puts another copy of a song everywhere the one that stopped working was. */
  replaceTrack: (oldId: string, next: Track) => void;
  addTracksToPlaylist: (playlistId: string, list: Track[]) => void;
  clearQueue: () => void;
  toggleFavorite: (track: Track) => void;
  recordPlay: (track: Track) => void;
  createPlaylist: (name: string) => string;
  createPlaylistWithTracks: (name: string, list: Track[]) => string;
  renamePlaylist: (playlistId: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  toggleTasteSkip: (trackId: string) => void;
  setPlaylistNoTaste: (playlistId: string, noTaste: boolean) => void;
  setPlaylistKeep: (playlistId: string, keep: boolean) => void;
  /** An empty string removes the picture or the description. */
  setPlaylistLook: (playlistId: string, look: { cover?: string; about?: string }) => void;
  /** An empty name takes the playlist out of its folder. */
  setPlaylistFolder: (playlistId: string, folder: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => void;
  deletePlaylist: (playlistId: string) => void;
  /** Puts a deleted playlist back where it was. */
  restorePlaylist: (playlist: Playlist, index: number) => void;
  /** Pins or unpins. Returns false when there is no room for another. */
  togglePin: (pin: Pin) => boolean;
  toggleFollow: (show: FollowedShow) => void;
  toggleAutoEpisodes: (showId: string) => void;
  noteAutoSaved: (id: string) => void;
  forgetAutoSaved: (id: string) => void;
  /** Adds a list, or changes the one with its id. */
  saveSmartList: (list: SmartList) => void;
  removeSmartList: (id: string) => void;
  toggleFollowArtist: (name: string) => void;
  toggleSavedAlbum: (album: Album) => void;
  toggleHomeCard: (id: HomeCard) => void;
  rememberPlace: (place: Place) => void;
  setBackgroundStyle: (style: "spiral" | "classic" | "off") => void;
  setVisuals: (patch: Partial<Pick<PlayerState, "visualScene" | "visualTint" | "visualIntensity" | "visualLyrics" | "visualBackdrop">>) => void;
  addSearch: (query: string) => void;
  clearSearches: () => void;
  togglePrivateSession: () => void;
  toggleSingMode: () => void;
  toggleMonoAudio: () => void;
  removeHistoryEntry: (entry: PlayHistoryEntry) => void;
  clearHistory: () => void;
  setPlaylistTracks: (playlistId: string, tracks: Track[]) => void;
  /** Queues a generated mix, leaving out blocked songs. False if none are left. */
  playMix: (list: Track[], byItself?: boolean) => boolean;
  blockSong: (track: Track, days?: number) => void;
  unblockSong: (id: string) => void;
  blockArtist: (artist: string) => void;
  unblockArtist: (artist: string) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  setEQBand: (bandIndex: number, value: number) => void;
  applyEQPreset: (name: string) => void;
  /** Saves the current bands. Returns why it could not, or null on success. */
  saveEQPreset: (name: string) => string | null;
  deleteEQPreset: (name: string) => void;
  /** "versionId" names the lyrics the adjustment was made on. */
  setLyricOffset: (trackId: string, seconds: number, versionId?: string) => void;
  /** Which of the found lyrics to show for a song. */
  setLyricVersion: (trackId: string, versionId: string) => void;
  startSleepTimer: (minutes: number) => void;
  /** More time on a running timer. */
  extendSleepTimer: (minutes: number) => void;
  clearSleepTimer: () => void;
  setSleepFadeSeconds: (sec: number) => void;
  setLocalFolder: (folder: string) => void;
  addLocalTracks: (newTracks: Track[]) => void;
  /** Your own start and stop time for a song; null plays it whole again. */
  setSongTrim: (trackId: string, trim: Trim | null) => void;
  /** Empties the list of scanned music. The files stay where they are. */
  forgetLocalTracks: () => void;
  toggleOfflineOnly: () => void;
  exportData: () => string;
  importData: (json: string) => boolean;
  toggleShowSpectrum: () => void;
  toggleShowLyrics: () => void;
  toggleWordLyrics: () => void;
  setLyricSize: (lyricSize: LyricSize) => void;
  toggleGlassBlur: () => void;
  toggleIosLiquidGlass: () => void;
  setGlassClarity: (v: number) => void;
  toggleCompactMode: () => void;
  toggleTimeLeft: () => void;
  setPlaybackRate: (rate: number) => void;
  setReverbMix: (mix: number) => void;
  setStereoPan: (pan: number) => void;
  toggleMiniPlayerMode: () => void;
  togglePreloadNext: () => void;
  toggleSkipSilence: () => void;
}

export const emptyLibrary = (): Partial<PlayerState> => ({
  favorites: [], favoriteTracks: [], playlists: [], playCounts: {}, playHistory: [],
  recentlyPlayed: [], localTracks: [], songTrims: {}, customEqPresets: [], blockedSongs: {}, blockedArtists: [], pins: [],
  followedShows: [], autoEpisodes: [], autoSaved: [], smartLists: [], followedArtists: [], savedAlbums: [], recentPlaces: [], showSpeeds: {}, lyricOffsets: {}, lyricVersions: {}, recentSearches: [], tasteSkips: [], bookmarks: [],
});

/** What was kept under one song's id, now under another's. */
function movedKey<T>(map: Record<string, T>, from: string, to: string): Record<string, T> {
  if (!(from in map)) return map;
  const { [from]: kept, ...rest } = map;
  return { ...rest, [to]: rest[to] ?? kept };
}

/** The plays of both uploads are plays of the one song. */
function movedCounts(counts: PlayerState["playCounts"], from: string, to: string): PlayerState["playCounts"] {
  if (!(from in counts)) return counts;
  const { [from]: old, ...rest } = counts;
  return { ...rest, [to]: { ...old, count: old.count + (rest[to]?.count ?? 0) } };
}

/**
 * How soon the same song again counts as the same listen: under a minute, and
 * less for very short tracks, which can really be heard twice in that time.
 */
const repeatWindow = (track: Track) =>
  Math.min(60_000, Math.max(5_000, (track.duration || 75) * 800));

/**
 * Smart Shuffle pick: weighted random that favors liked tracks and
 * frequently played tracks (Spotify-style "preferred" shuffle), while
 * still surprising you with the rest of the queue.
 */
type NextState = BlockList & {
  tracks: Track[];
  currentIndex: number;
  shuffle: boolean;
  smartShuffle: boolean;
  repeat: "off" | "all" | "one";
  favorites: string[];
  playCounts: Record<string, { count: number }>;
  playHistory?: Heard[];
  offlineTracks?: Record<string, unknown>;
  offlineOnly?: boolean;
};

/** True when nothing new can be fetched: no connection, or no computer to ask. */
export const noSignal = () =>
  computerAway() ||
  (typeof navigator !== "undefined" && navigator.onLine === false) ||
  (typeof window !== "undefined" && window.MonkeyAndroid?.isOnline?.() === false);

/** True when the song plays without fetching anything. */
export const savedHere = (state: Pick<NextState, "offlineTracks">, track: Track) =>
  // With the computer out of reach, only what this device holds itself.
  computerAway()
    ? Boolean(state.offlineTracks?.[track.id]) && heldHere(track.id)
    : track.source === "local" || Boolean(state.offlineTracks?.[track.id]);

/** Smart shuffle: liked and often-played songs come up more. */
function pickWeighted(pool: number[], state: NextState) {
  const weights = pool.map((i) => {
    const liked = state.favorites.includes(state.tracks[i].id) ? 3 : 1;
    const plays = Math.min(10, state.playCounts[state.tracks[i].id]?.count ?? 0);
    return liked * (1 + plays * 0.6);
  });
  let r = Math.random() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    r -= weights[i];
    if (r <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/**
 * The queue position that should play after the current one, or null when the
 * queue has ended. Blocked songs are passed over. Used by the Next button and
 * by crossfade, so both shuffle the same way.
 */
export function pickNextIndex(state: NextState): number | null {
  const { tracks, currentIndex, shuffle, smartShuffle, repeat } = state;
  if (!tracks.length) return null;
  // With no signal, or in Offline Only, only what is on the device can play,
  // if anything here is.
  const here = (i: number) => savedHere(state, tracks[i]);
  const onDevice =
    (state.offlineOnly || noSignal()) &&
    tracks.some((t, i) => i !== currentIndex && here(i) && !isBlocked(t, state));
  const allowed = (i: number) => !isBlocked(tracks[i], state) && (!onDevice || here(i));

  // A book is read in order, whatever shuffle says.
  if (shuffle && tracks.length > 1 && !tracks[currentIndex]?.id.startsWith("book-")) {
    const pool = tracks.map((_, i) => i).filter((i) => i !== currentIndex && allowed(i));
    if (!pool.length) return allowed(currentIndex) ? currentIndex : null;
    // Nothing comes round again until the rest have had their turn.
    const when = lastHeard(state.playHistory);
    const due = rested(pool, (i) => when(tracks[i].id));
    return smartShuffle
      ? pickWeighted(due, state)
      : due[Math.floor(Math.random() * due.length)];
  }

  for (let i = currentIndex + 1; i < tracks.length; i++) if (allowed(i)) return i;
  if (repeat !== "all") return null;
  for (let i = 0; i <= currentIndex && i < tracks.length; i++) if (allowed(i)) return i;
  return null;
}

/**
 * The same choice as pickNextIndex, made once and remembered until the queue,
 * the current song or the shuffle settings change. With shuffle on, this lets
 * the next song be fetched before it is needed.
 */
let chosen: { key: unknown[]; next: number | null } | null = null;

export function upNextIndex(state: NextState): number | null {
  const key = [
    state.tracks, state.currentIndex, state.shuffle, state.smartShuffle,
    state.repeat, state.blockedSongs, state.blockedArtists, noSignal(), state.offlineOnly,
  ];
  // A snooze can run out, so the remembered song is checked again.
  const stale =
    !chosen ||
    chosen.key.some((value, i) => value !== key[i]) ||
    (chosen.next !== null && isBlocked(state.tracks[chosen.next], state));
  if (stale) chosen = { key, next: pickNextIndex(state) };
  return chosen!.next;
}

/** Where to fetch a song from: the small version when data is being saved. */
export function songAddress(url: string): string {
  const address = lighter(url, usePlayerStore.getState().dataSaver);
  return straightThrough(IOS ? appleAddress(address) : address);
}

/**
 * A song with no copy on this device is marked so that the service worker
 * leaves it alone: passed through it, an iPhone can cut the music off once the
 * app is in the background.
 */
export function straightThrough(address: string): string {
  const [path, query = ""] = address.split("?");
  const asked = new URLSearchParams(query);
  const as = asked.get("as");
  const saved = path === "/api/discover/book/play" || path === "/api/discover/podcast/play";
  const id = path.startsWith("/api/stream/") ? path.slice("/api/stream/".length) : saved ? as : null;
  if (!id || id === "cleanup") return address;
  if (!surelyNotHere(decodeURIComponent(id)) || (as && !surelyNotHere(as))) return address;
  return `${address}${query ? "&" : "?"}live=1`;
}

/** For the Shuffle buttons: what you have just been hearing goes last. */
export function shuffleForPlay(list: Track[]): Track[] {
  return freshShuffle(list, lastHeard(usePlayerStore.getState().playHistory));
}

/** Move on right away when the song playing has just been blocked. */
function skipIfBlocked() {
  const s = usePlayerStore.getState();
  const current = s.tracks[s.currentIndex];
  if (!current || !s.isPlaying || !isBlocked(current, s)) return;
  const next = pickNextIndex({ ...s, repeat: s.repeat === "one" ? "off" : s.repeat });
  if (next === null || next === s.currentIndex) {
    usePlayerStore.setState({ isPlaying: false, progress: 0, buffering: false });
    return;
  }
  usePlayerStore.setState({
    currentIndex: next,
    progress: 0,
    isPlaying: true,
    buffering: true,
    bufferingText: tr("Loading..."),
  });
}

const persisted = loadInitialPersisted();
const safeInitialIndex = Math.min(
  Math.max(0, persisted.currentIndex ?? 0),
  Math.max(0, (persisted.tracks?.length ?? 1) - 1)
);

export interface LastQueue {
  tracks: Track[];
  currentIndex: number;
  progress: number;
}

/** The queue about to be replaced, kept so it can be brought back. */
function keepQueue(s: { tracks: Track[]; currentIndex: number; progress: number }, next: Track[]): { lastQueue?: LastQueue } {
  if (!s.tracks.length) return {};
  const ids = new Set(next.map((t) => t.id));
  // Another song of the same list picked is not a new queue.
  if (ids.size === s.tracks.length && s.tracks.every((t) => ids.has(t.id))) return {};
  return { lastQueue: { tracks: s.tracks, currentIndex: s.currentIndex, progress: s.progress } };
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  tracks: persisted.tracks ?? [],
  currentIndex: safeInitialIndex,
  isPlaying: false,
  buffering: false,
  bufferingText: "",
  // Where you left off in the song that was loaded.
  progress: loadResume(persisted.tracks?.[safeInitialIndex]?.id),
  duration: 0,
  // A phone has no volume bar here, so nothing may leave it turned down.
  volume: HANDHELD ? 1 : (persisted.volume ?? 0.8),
  enableBeat: persisted.enableBeat ?? true,
  fluidSensitivity: persisted.fluidSensitivity ?? 1,
  normalizeAudio: persisted.normalizeAudio ?? true,
  crossfadeSeconds: persisted.crossfadeSeconds ?? 0,
  autoplayRadio: persisted.autoplayRadio ?? true,
  shuffle: persisted.shuffle ?? false,
  smartShuffle: persisted.smartShuffle ?? true,
  repeat: persisted.repeat ?? "off",
  favorites: persisted.favorites ?? [],
  favoriteTracks: persisted.favoriteTracks ?? [],
  playlists: persisted.playlists ?? [],
  playCounts: persisted.playCounts ?? {},
  playHistory: persisted.playHistory ?? [],
  recentlyPlayed: persisted.recentlyPlayed ?? [],
  localTracks: persisted.localTracks ?? [],
  songTrims: persisted.songTrims ?? {},
  loop: null,
  setLoop: (loop) => set({ loop }),
  pitchFollows: persisted.pitchFollows ?? false,
  setVibe: (vibe) =>
    set(
      vibe === "slowed"
        ? { playbackRate: 0.85, reverbMix: 0.45, pitchFollows: true }
        : vibe === "sped"
          ? { playbackRate: 1.2, reverbMix: 0.14, pitchFollows: true }
          : { playbackRate: 1, reverbMix: 0.14, pitchFollows: false }
    ),
  eqBands: persisted.eqBands ?? [...EQ_PRESETS.Flat],
  eqPreset: persisted.eqPreset ?? "Flat",
  customEqPresets: persisted.customEqPresets ?? [],
  blockedSongs: persisted.blockedSongs ?? {},
  blockedArtists: persisted.blockedArtists ?? [],
  pins: persisted.pins ?? [],
  followedShows: persisted.followedShows ?? [],
  smartLists: persisted.smartLists ?? [],
  autoEpisodes: persisted.autoEpisodes ?? [],
  autoSaved: persisted.autoSaved ?? [],
  followedArtists: persisted.followedArtists ?? [],
  savedAlbums: persisted.savedAlbums ?? [],
  recentPlaces: persisted.recentPlaces ?? [],
  hiddenCards: persisted.hiddenCards ?? [],
  bookmarks: persisted.bookmarks ?? [],
  addBookmark: (track, at) => {
    const { bookmarks } = get();
    if (bookmarks.some((b) => b.track.id === track.id && Math.abs(b.at - at) < 3)) return false;
    const made = Date.now();
    set({ bookmarks: [{ id: `bm-${made}-${Math.random().toString(36).slice(2, 7)}`, at, made, track }, ...bookmarks].slice(0, MAX_BOOKMARKS) });
    return true;
  },
  removeBookmark: (id) => set((s) => ({ bookmarks: s.bookmarks.filter((b) => b.id !== id) })),
  tasteSkips: persisted.tasteSkips ?? [],
  backgroundStyle: persisted.backgroundStyle ?? "spiral",
  visualScene: persisted.visualScene ?? "funnel",
  visualTint: persisted.visualTint ?? "original",
  flowTune: persisted.flowTune ?? "balanced",
  setFlowTune: (flowTune) => set({ flowTune }),
  visualIntensity: persisted.visualIntensity ?? "normal",
  visualLyrics: persisted.visualLyrics ?? true,
  recentSearches: persisted.recentSearches ?? [],
  privateSession: false,
  singMode: false,
  monoAudio: persisted.monoAudio ?? false,
  lyricOffsets: persisted.lyricOffsets ?? {},
  lyricVersions: persisted.lyricVersions ?? {},
  sleepEndsAt: null,
  sleepFadeSeconds: persisted.sleepFadeSeconds ?? 5,
  localFolder: persisted.localFolder ?? "",
  offlineOnly: persisted.offlineOnly ?? false,
  showSpectrum: persisted.showSpectrum ?? true,
  showLyrics: persisted.showLyrics ?? true,
  wordLyrics: persisted.wordLyrics ?? true,
  lyricSize: persisted.lyricSize ?? "normal",
  visualBackdrop: persisted.visualBackdrop ?? "soft",
  iosLiquidGlass: persisted.iosLiquidGlass ?? true,
  glassBlur: persisted.glassBlur ?? true,
  glassClarity: persisted.glassClarity ?? 78,
  compactMode: persisted.compactMode ?? false,
  showTimeLeft: persisted.showTimeLeft ?? false,
  sidebarCollapsed: persisted.sidebarCollapsed ?? false,
  playbackRate: persisted.playbackRate ?? 1,
  showSpeeds: persisted.showSpeeds ?? {},
  reverbMix: persisted.reverbMix ?? 0.14,
  stereoPan: persisted.stereoPan ?? 0,
  miniPlayerMode: false,
  preloadNext: persisted.preloadNext ?? true,
  skipSilence: persisted.skipSilence ?? true,
  restartEpoch: 0,
  queueEpoch: 0,
  pickEpoch: 0,
  offlineTracks: persisted.offlineTracks ?? {},
  autoOfflineLikes: persisted.autoOfflineLikes ?? false,
  sleepAtTrackEnd: false,
  sleepSongsLeft: 0,
  lastQueue: null,
  restoreLastQueue: () =>
    set((s) => {
      const last = s.lastQueue;
      if (!last) return s;
      return {
        tracks: last.tracks, currentIndex: last.currentIndex, progress: last.progress,
        isPlaying: true, buffering: true, bufferingText: tr("Loading..."),
        queueEpoch: s.queueEpoch + 1, pickEpoch: s.pickEpoch + 1,
        // Pressing again goes back to the one being left.
        lastQueue: null, ...keepQueue(s, last.tracks),
      };
    }),

  markDownloaded: (track) =>
    set((s) => ({
      offlineTracks: { ...s.offlineTracks, [track.id]: track },
      notKept: s.notKept.includes(track.id) ? s.notKept.filter((id) => id !== track.id) : s.notKept,
    })),
  unmarkDownloaded: (id) =>
    set((s) => {
      const next = { ...s.offlineTracks };
      delete next[id];
      return { offlineTracks: next, notKept: [...s.notKept.filter((x) => x !== id), id].slice(-500) };
    }),
  toggleAutoOfflineLikes: () => set((s) => ({ autoOfflineLikes: !s.autoOfflineLikes })),
  smartDownloads: persisted.smartDownloads ?? false,
  notKept: persisted.notKept ?? [],
  dataSaver: persisted.dataSaver ?? "off",
  iosEffects: persisted.iosEffects ?? false,
  setIosEffects: (iosEffects) => set({ iosEffects }),
  lockLyrics: persisted.lockLyrics ?? false,
  toggleLockLyrics: () => set((s) => ({ lockLyrics: !s.lockLyrics })),
  toggleSmartDownloads: () => set((s) => ({ smartDownloads: !s.smartDownloads })),
  setDataSaver: (dataSaver) => set({ dataSaver }),
  skipTalking: persisted.skipTalking ?? false,
  toggleSkipTalking: () => set((s) => ({ skipTalking: !s.skipTalking })),
  songForVideos: persisted.songForVideos ?? true,
  toggleSongForVideos: () => set((s) => ({ songForVideos: !s.songForVideos })),
  sleepAfterTrack: (songs = 1) => set({ sleepAtTrackEnd: true, sleepSongsLeft: Math.max(1, Math.round(songs) || 1), sleepEndsAt: null, sleepChapter: null }),
  sleepChapter: null,
  sleepAfterChapter: (id, starts) =>
    set((s) => {
      const at = starts.find((start) => start > s.progress + 1);
      // The last chapter ends with the song.
      return at === undefined
        ? { sleepAtTrackEnd: true, sleepSongsLeft: 1, sleepEndsAt: null, sleepChapter: null }
        : { sleepChapter: { id, starts, at }, sleepAtTrackEnd: false, sleepSongsLeft: 0, sleepEndsAt: null };
    }),
  moveSleepChapter: (time) =>
    set((s) => {
      if (!s.sleepChapter) return {};
      const at = s.sleepChapter.starts.find((start) => start > time + 1);
      return at === undefined ? { sleepChapter: null, sleepAtTrackEnd: true, sleepSongsLeft: 1 } : { sleepChapter: { ...s.sleepChapter, at } };
    }),

  setCurrentIndex: (index) => {
    const tracks = get().tracks;
    if (!tracks.length) return;
    set((s) => ({ pickEpoch: s.pickEpoch + 1 }));
    const safe = ((index % tracks.length) + tracks.length) % tracks.length;
    if (safe === get().currentIndex) {
      // Picking the current song again starts it from the top.
      set((s) => ({ progress: 0, isPlaying: true, restartEpoch: s.restartEpoch + 1 }));
      return;
    }
    set({ currentIndex: safe, progress: 0, isPlaying: true, buffering: true, bufferingText: tr("Loading...") });
  },
  // With nothing queued there is nothing to play.
  setIsPlaying: (isPlaying) => set((s) => ({ isPlaying: isPlaying && s.tracks.length > 0 })),
  setBuffering: (buffering, text = "") => set({ buffering, bufferingText: text }),
  setProgress: (progress) => set({ progress }),
  setDuration: (duration) => set({ duration }),
  setVolume: (volume) => set({ volume: HANDHELD ? 1 : volume }),
  toggleBeat: () => set((s) => ({ enableBeat: !s.enableBeat })),
  setFluidSensitivity: (fluidSensitivity) =>
    set({ fluidSensitivity: Math.max(0.4, Math.min(2.2, fluidSensitivity)) }),
  toggleNormalizeAudio: () => set((s) => ({ normalizeAudio: !s.normalizeAudio })),
  setCrossfadeSeconds: (crossfadeSeconds) => set({ crossfadeSeconds }),
  toggleAutoplayRadio: () => set((s) => ({ autoplayRadio: !s.autoplayRadio })),
  toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
  toggleSmartShuffle: () => set((s) => ({ smartShuffle: !s.smartShuffle })),
  cycleRepeat: () =>
    set((s) => ({
      repeat: s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off",
    })),

  nextTrack: () => {
    const state = get();
    if (!state.tracks.length) return;
    // "Repeat one" repeats a song that finishes. Pressing Next still moves on,
    // and from the last song goes round to the first.
    const next = upNextIndex(state.repeat === "one" ? { ...state, repeat: "all" } : state);
    if (next === null) {
      set({ isPlaying: false, progress: 0, buffering: false });
      return;
    }
    // The only song there is: nothing would change, so start it again.
    if (next === state.currentIndex) {
      set((s) => ({ progress: 0, isPlaying: true, restartEpoch: s.restartEpoch + 1 }));
      return;
    }
    set({ currentIndex: next, progress: 0, isPlaying: true, buffering: true, bufferingText: tr("Loading...") });
  },

  prevTrack: () => {
    const { progress, currentIndex, tracks } = get();
    if (!tracks.length) return;
    if (progress > 3) {
      set({ progress: 0, restartEpoch: get().restartEpoch + 1 });
      return;
    }
    for (let step = 1; step <= tracks.length; step++) {
      // With repeat off there is nothing before the first song.
      if (currentIndex - step < 0 && get().repeat === "off") break;
      const prev = (((currentIndex - step) % tracks.length) + tracks.length) % tracks.length;
      if (isBlocked(tracks[prev], get())) continue;
      if (prev === currentIndex) break;
      set({ currentIndex: prev, progress: 0, isPlaying: true, buffering: true, bufferingText: tr("Loading...") });
      return;
    }
    // Nowhere to go back to: this one starts again.
    set((s) => ({ progress: 0, isPlaying: true, restartEpoch: s.restartEpoch + 1 }));
  },

  playTrackNow: (track) => {
    set((s) => ({ pickEpoch: s.pickEpoch + 1 }));
    const tracks = [...get().tracks];
    const idx = tracks.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      if (idx === get().currentIndex) {
        set((s) => ({
          isPlaying: true,
          progress: 0,
          restartEpoch: s.restartEpoch + 1,
          buffering: true,
          bufferingText: tr("Loading..."),
        }));
      } else {
        set({ currentIndex: idx, isPlaying: true, progress: 0, buffering: true, bufferingText: tr("Loading...") });
      }
    } else {
      // In after the song that was on: Previous goes back to it, and what was
      // coming up still comes up.
      const at = tracks.length ? Math.min(tracks.length, get().currentIndex + 1) : 0;
      tracks.splice(at, 0, track);
      set({ tracks, currentIndex: at, isPlaying: true, progress: 0, buffering: true, bufferingText: tr("Loading...") });
    }
  },

  replaceQueueAndPlay: (list, startIndex = 0, byItself = false) => {
    if (!list.length) return;
    const startId = list[Math.min(Math.max(0, startIndex), list.length - 1)].id;
    const tracks = uniqueById(list);
    const currentIndex = Math.max(0, tracks.findIndex((t) => t.id === startId));
    set((s) => ({ ...keepQueue(s, tracks), tracks, currentIndex, isPlaying: true, progress: 0, buffering: true, bufferingText: tr("Loading..."), queueEpoch: s.queueEpoch + 1, pickEpoch: s.pickEpoch + (byItself ? 0 : 1) }));
  },

  playNext: (track) => {
    const { tracks, currentIndex } = get();
    const idx = tracks.findIndex((t) => t.id === track.id);
    const copy = [...tracks];
    if (idx >= 0) {
      const [moved] = copy.splice(idx, 1);
      // Taking it from before (or at) the playing song moves that one down.
      const at = idx <= currentIndex ? currentIndex : currentIndex + 1;
      copy.splice(Math.min(copy.length, at), 0, moved);
      const curId = tracks[currentIndex]?.id;
      const newIdx = copy.findIndex((t) => t.id === curId);
      set({ tracks: copy, currentIndex: newIdx >= 0 ? newIdx : 0 });
    } else {
      copy.splice(Math.min(copy.length, currentIndex + 1), 0, track);
      set({ tracks: copy });
    }
  },

  addToQueue: (track) => {
    if (get().tracks.some((t) => t.id === track.id)) return;
    set({ tracks: [...get().tracks, track] });
  },

  reorderQueue: (fromIndex, toIndex) => {
    const tracks = [...get().tracks];
    if (fromIndex < 0 || toIndex < 0 || fromIndex >= tracks.length || toIndex >= tracks.length) return;
    const curId = tracks[get().currentIndex]?.id;
    const [moved] = tracks.splice(fromIndex, 1);
    tracks.splice(toIndex, 0, moved);
    const newIdx = tracks.findIndex((t) => t.id === curId);
    set({ tracks, currentIndex: newIdx >= 0 ? newIdx : 0 });
  },

  setQueueOrder: (nextTracks) => {
    const curId = get().tracks[get().currentIndex]?.id;
    const idx = nextTracks.findIndex((t) => t.id === curId);
    set({ tracks: [...nextTracks], currentIndex: idx >= 0 ? idx : 0 });
  },

  removeFromQueue: (index) => {
    const tracks = [...get().tracks];
    if (tracks.length <= 1) {
      set((s) => ({ tracks: [], currentIndex: 0, isPlaying: false, progress: 0, duration: 0, buffering: false, pickEpoch: s.pickEpoch + 1 }));
      return;
    }
    const { currentIndex, repeat, isPlaying } = get();
    if (index < 0 || index >= tracks.length) return;
    const curId = tracks[currentIndex]?.id;
    tracks.splice(index, 1);
    if (index !== currentIndex) {
      set({ tracks, currentIndex: Math.max(0, tracks.findIndex((t) => t.id === curId)) });
      return;
    }
    // The song playing was removed: the one after it moves into its place.
    const atEnd = index >= tracks.length;
    set({
      tracks,
      currentIndex: !atEnd ? index : repeat === "all" ? 0 : tracks.length - 1,
      progress: 0,
      isPlaying: isPlaying && (!atEnd || repeat === "all"),
      buffering: false,
    });
  },

  playNextMany: (list) => {
    const { tracks, currentIndex } = get();
    const current = tracks[currentIndex];
    const moving = uniqueById(list).filter((t) => t.id !== current?.id);
    if (!moving.length) return;
    if (!current) {
      set({ tracks: moving, currentIndex: 0 });
      return;
    }
    const ids = new Set(moving.map((t) => t.id));
    const rest = tracks.filter((t) => !ids.has(t.id));
    const at = rest.findIndex((t) => t.id === current.id);
    set({ tracks: [...rest.slice(0, at + 1), ...moving, ...rest.slice(at + 1)], currentIndex: at });
  },

  removeFromQueueMany: (ids) => {
    const { tracks, currentIndex, repeat, isPlaying } = get();
    const kept = tracks.filter((t) => !ids.has(t.id));
    if (kept.length === tracks.length) return;
    const current = tracks[currentIndex];
    if (current && !ids.has(current.id)) {
      set({ tracks: kept, currentIndex: kept.findIndex((t) => t.id === current.id) });
      return;
    }
    // The song playing goes too: carry on with the next one that stays.
    const index = tracks.slice(0, currentIndex).filter((t) => !ids.has(t.id)).length;
    const atEnd = index >= kept.length;
    set({
      tracks: kept,
      currentIndex: !atEnd ? index : repeat === "all" ? 0 : Math.max(0, kept.length - 1),
      progress: 0,
      isPlaying: isPlaying && kept.length > 0 && (!atEnd || repeat === "all"),
      buffering: false,
      ...(!kept.length && { duration: 0, pickEpoch: get().pickEpoch + 1 }),
    });
  },

  reshuffleUpNext: () => {
    const { tracks, currentIndex } = get();
    set({ tracks: [...tracks.slice(0, currentIndex + 1), ...shuffled(tracks.slice(currentIndex + 1))] });
  },

  replaceTrack: (oldId, next) =>
    set((s) => {
      const swap = (list: Track[]) =>
        list.some((t) => t.id === oldId) ? uniqueById(list.map((t) => (t.id === oldId ? next : t))) : list;
      const tracks = swap(s.tracks);
      const current = s.tracks[s.currentIndex]?.id;
      const at = tracks.findIndex((t) => t.id === (current === oldId ? next.id : current));
      // Where a song starts and ends, and how its words are nudged, hold for
      // the other copy only when it is as long, so the same recording.
      const lost = [s.tracks, s.favoriteTracks, s.recentlyPlayed, ...s.playlists.map((p) => p.tracks)]
        .flat()
        .find((t) => t.id === oldId);
      const sameTiming = Boolean(lost?.duration && next.duration) && Math.abs(lost!.duration! - next.duration!) <= 2;
      return {
        tracks,
        currentIndex: at >= 0 ? at : s.currentIndex,
        playlists: s.playlists.map((p) => {
          const songs = swap(p.tracks);
          return songs === p.tracks ? p : { ...p, tracks: songs };
        }),
        favoriteTracks: swap(s.favoriteTracks),
        favorites: s.favorites.includes(oldId) ? [...new Set(s.favorites.map((id) => (id === oldId ? next.id : id)))] : s.favorites,
        recentlyPlayed: swap(s.recentlyPlayed),
        bookmarks: s.bookmarks.some((b) => b.track.id === oldId)
          ? s.bookmarks.map((b) => (b.track.id === oldId ? { ...b, track: next } : b))
          : s.bookmarks,
        playHistory: s.playHistory.some((h) => h.id === oldId)
          ? s.playHistory.map((h) => (h.id === oldId ? { ...h, id: next.id } : h))
          : s.playHistory,
        playCounts: movedCounts(s.playCounts, oldId, next.id),
        blockedSongs: movedKey(s.blockedSongs, oldId, next.id),
        lyricVersions: movedKey(s.lyricVersions, oldId, next.id),
        ...(sameTiming && {
          songTrims: movedKey(s.songTrims, oldId, next.id),
          lyricOffsets: movedKey(s.lyricOffsets, oldId, next.id),
        }),
      };
    }),

  addTracksToPlaylist: (playlistId, list) =>
    set((s) => ({
      playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, tracks: uniqueById([...p.tracks, ...list]) } : p)),
    })),

  undoQueueRemoval: (before, after) => {
    const { tracks, currentIndex } = get();
    // Nothing has happened since: put everything back as it was.
    if (tracks === after.tracks && currentIndex === after.currentIndex) {
      set({ tracks: before.tracks, currentIndex: before.currentIndex });
      return;
    }
    const current = tracks[currentIndex]?.id;
    const next = putBack(tracks, before.tracks);
    set({ tracks: next, currentIndex: current ? next.findIndex((t) => t.id === current) : before.currentIndex });
  },

  insertInQueue: (track, index) => {
    const { tracks, currentIndex } = get();
    if (tracks.some((t) => t.id === track.id)) return;
    const next = [...tracks];
    next.splice(index, 0, track);
    const current = tracks[currentIndex]?.id;
    set({ tracks: next, currentIndex: Math.max(0, next.findIndex((t) => t.id === current)) });
  },

  clearQueue: () =>
    set((s) => ({ ...keepQueue(s, []), tracks: [], currentIndex: 0, isPlaying: false, progress: 0, duration: 0, buffering: false, pickEpoch: s.pickEpoch + 1 })),

  toggleFavorite: (track) =>
    set((s) => {
      const exists = s.favorites.includes(track.id);
      if (exists) {
        return {
          favorites: s.favorites.filter((id) => id !== track.id),
          favoriteTracks: s.favoriteTracks.filter((t) => t.id !== track.id),
        };
      }
      const alreadyStored = s.favoriteTracks.some((t) => t.id === track.id);
      return {
        favorites: [...s.favorites, track.id],
        favoriteTracks: alreadyStored ? s.favoriteTracks : [track, ...s.favoriteTracks],
      };
    }),

  togglePin: (pin) => {
    // A deleted playlist keeps its pin (undo brings both back) until the room is needed.
    const { playlists } = get();
    const pins = get().pins.filter((p) => p.type !== "playlist" || p.id === pin.id || playlists.some((l) => l.id === p.id));
    const without = pins.filter((p) => !(p.type === pin.type && p.id === pin.id));
    if (without.length < pins.length) set({ pins: without });
    else if (pins.length >= MAX_PINS) return false;
    else set({ pins: [...pins, pin] });
    return true;
  },
  setVisuals: (patch) => set(patch),
  setBackgroundStyle: (backgroundStyle) => set({ backgroundStyle }),
  saveSmartList: (list) =>
    set((s) => ({
      smartLists: s.smartLists.some((l) => l.id === list.id)
        ? s.smartLists.map((l) => (l.id === list.id ? list : l))
        : [...s.smartLists, list].slice(-MOST_LISTS),
    })),
  removeSmartList: (id) => set((s) => ({ smartLists: s.smartLists.filter((l) => l.id !== id) })),
  toggleAutoEpisodes: (showId) =>
    set((s) =>
      s.autoEpisodes.includes(showId)
        ? // Its episodes stay, as ordinary downloads.
          { autoEpisodes: s.autoEpisodes.filter((id) => id !== showId), autoSaved: s.autoSaved.filter((id) => !id.startsWith(`pod-${showId}-`)) }
        : { autoEpisodes: [...s.autoEpisodes, showId].slice(-100) }
    ),
  noteAutoSaved: (id) => set((s) => ({ autoSaved: [...s.autoSaved.filter((x) => x !== id), id].slice(-500) })),
  forgetAutoSaved: (id) => set((s) => ({ autoSaved: s.autoSaved.filter((x) => x !== id) })),
  toggleFollow: (show) => {
    const followed = get().followedShows.some((f) => f.id === show.id);
    if (followed && get().autoEpisodes.includes(show.id)) get().toggleAutoEpisodes(show.id);
    set((s) => ({
      followedShows: followed ? s.followedShows.filter((f) => f.id !== show.id) : [...s.followedShows, show].slice(-100),
    }));
  },
  toggleFollowArtist: (artist) =>
    set((s) => {
      const key = artistKey(artist);
      const name = artistName(artist);
      if (!key) return s;
      return s.followedArtists.some((a) => artistKey(a) === key)
        ? { followedArtists: s.followedArtists.filter((a) => artistKey(a) !== key) }
        : { followedArtists: [...s.followedArtists, name].slice(-200) };
    }),
  toggleSavedAlbum: ({ id, title, artist, artwork, year, songs }) =>
    set((s) => ({
      savedAlbums: s.savedAlbums.some((a) => a.id === id)
        ? s.savedAlbums.filter((a) => a.id !== id)
        : [...s.savedAlbums, { id, title, artist, artwork, year, songs }].slice(-300),
    })),
  rememberPlace: (place) => {
    if (get().privateSession) return;
    set((s) => ({ recentPlaces: withPlace(s.recentPlaces, place) }));
  },
  addSearch: (query) => {
    const clean = query.trim().slice(0, 100);
    if (!clean || get().privateSession) return;
    set((s) => ({
      recentSearches: [
        clean,
        ...s.recentSearches.filter((q) => q.toLowerCase() !== clean.toLowerCase()),
      ].slice(0, MAX_SEARCHES),
    }));
  },
  clearSearches: () => set({ recentSearches: [] }),
  togglePrivateSession: () => set((s) => ({ privateSession: !s.privateSession })),
  toggleSingMode: () => set((s) => ({ singMode: !s.singMode })),
  toggleMonoAudio: () => set((s) => ({ monoAudio: !s.monoAudio })),
  removeHistoryEntry: (entry) =>
    set((s) => ({
      playHistory: s.playHistory.filter((h) => !(h.id === entry.id && h.at === entry.at)),
    })),
  clearHistory: () => set({ playHistory: [], recentlyPlayed: [] }),

  recordPlay: (track) => {
    // Radio and podcasts would drown out your music statistics.
    if (get().privateSession || track.source === "radio" || track.source === "podcast") return;
    set((s) => ({
      playCounts: {
        ...s.playCounts,
        [track.id]: {
          count: (s.playCounts[track.id]?.count ?? 0) + 1,
          title: track.title,
          artist: track.artist,
        },
      },
      playHistory: [
        { id: track.id, at: Date.now() },
        ...s.playHistory.filter((h) => !(h.id === track.id && Date.now() - h.at < repeatWindow(track))),
      ].slice(0, MAX_HISTORY),
      recentlyPlayed: [track, ...s.recentlyPlayed.filter((t) => t.id !== track.id)].slice(0, 12),
    }));
  },

  createPlaylist: (name) => {
    const id = makePlaylistId();
    set((s) => ({ playlists: [...s.playlists, { id, name, tracks: [] }] }));
    return id;
  },

  createPlaylistWithTracks: (name, list) => {
    const id = makePlaylistId();
    set((s) => ({ playlists: [...s.playlists, { id, name, tracks: uniqueById(list) }] }));
    return id;
  },

  renamePlaylist: (playlistId, name) => {
    const clean = name.trim();
    if (!clean) return;
    set((s) => ({
      playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, name: clean } : p)),
    }));
  },

  toggleTasteSkip: (trackId) =>
    set((s) => ({
      tasteSkips: s.tasteSkips.includes(trackId) ? s.tasteSkips.filter((id) => id !== trackId) : [...s.tasteSkips, trackId].slice(-2000),
    })),

  setPlaylistNoTaste: (playlistId, noTaste) =>
    set((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, noTaste: noTaste || undefined } : p)) })),

  setPlaylistKeep: (playlistId, keep) =>
    set((s) => {
      // Asking for it again brings back downloads removed earlier.
      const ids = new Set(keep ? s.playlists.find((p) => p.id === playlistId)?.tracks.map((t) => t.id) : []);
      return {
        playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, keep: keep || undefined } : p)),
        notKept: s.notKept.filter((id) => !ids.has(id)),
      };
    }),

  setPlaylistLook: (playlistId, look) =>
    set((s) => ({
      playlists: s.playlists.map((p) => {
        if (p.id !== playlistId) return p;
        const next = { ...p };
        if (look.cover !== undefined) next.cover = look.cover || undefined;
        if (look.about !== undefined) next.about = look.about.trim().slice(0, 300) || undefined;
        return next;
      }),
    })),

  setPlaylistFolder: (playlistId, folder) => {
    const clean = folder.trim().slice(0, 40) || undefined;
    set((s) => ({ playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, folder: clean } : p)) }));
  },

  addTrackToPlaylist: (playlistId, track) =>
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId && !p.tracks.some((t) => t.id === track.id)
          ? { ...p, tracks: [...p.tracks, track] }
          : p
      ),
    })),

  removeTrackFromPlaylist: (playlistId, trackId) =>
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
      ),
    })),

  reorderPlaylistTracks: (playlistId, fromIndex, toIndex) =>
    set((s) => ({
      playlists: s.playlists.map((p) => {
        if (p.id !== playlistId) return p;
        const copy = [...p.tracks];
        if (fromIndex < 0 || toIndex < 0 || fromIndex >= copy.length || toIndex >= copy.length) return p;
        const [moved] = copy.splice(fromIndex, 1);
        copy.splice(toIndex, 0, moved);
        return { ...p, tracks: copy };
      }),
    })),

  deletePlaylist: (playlistId) =>
    set((s) => ({ playlists: s.playlists.filter((p) => p.id !== playlistId) })),

  restorePlaylist: (playlist, index) =>
    set((s) => {
      if (s.playlists.some((p) => p.id === playlist.id)) return s;
      const playlists = [...s.playlists];
      playlists.splice(index, 0, playlist);
      return { playlists };
    }),

  setPlaylistTracks: (playlistId, tracks) =>
    set((s) => ({
      playlists: s.playlists.map((p) =>
        p.id === playlistId ? { ...p, tracks: uniqueById(tracks) } : p
      ),
    })),

  playMix: (list, byItself = false) => {
    const allowed = uniqueSongs(list.filter((t) => !isBlocked(t, get())));
    if (!allowed.length) return false;
    get().replaceQueueAndPlay(allowed, 0, byItself);
    return true;
  },

  blockSong: (track, days) => {
    set((s) => ({
      blockedSongs: {
        ...s.blockedSongs,
        [track.id]: {
          title: track.title,
          artist: track.artist,
          until: days ? Date.now() + days * 24 * 60 * 60 * 1000 : null,
        },
      },
    }));
    skipIfBlocked();
  },
  unblockSong: (id) =>
    set((s) => {
      const blockedSongs = { ...s.blockedSongs };
      delete blockedSongs[id];
      return { blockedSongs };
    }),
  blockArtist: (artist) => {
    const name = artistName(artist);
    if (!name) return;
    set((s) => ({
      blockedArtists: [
        ...s.blockedArtists.filter((a) => artistKey(a) !== artistKey(name)),
        name,
      ],
    }));
    skipIfBlocked();
  },
  unblockArtist: (artist) =>
    set((s) => ({
      blockedArtists: s.blockedArtists.filter((a) => artistKey(a) !== artistKey(artist)),
    })),

  playPlaylist: (playlistId, startIndex = 0) => {
    const pl = get().playlists.find((p) => p.id === playlistId);
    if (!pl || !pl.tracks.length) return;
    const safeIndex = Math.min(Math.max(0, startIndex), pl.tracks.length - 1);
    set((s) => ({ ...keepQueue(s, pl.tracks), tracks: [...pl.tracks], currentIndex: safeIndex, isPlaying: true, progress: 0, buffering: true, bufferingText: tr("Loading..."), queueEpoch: s.queueEpoch + 1, pickEpoch: s.pickEpoch + 1 }));
  },

  setEQBand: (bandIndex, value) =>
    set((s) => {
      const next = [...s.eqBands];
      next[bandIndex] = value;
      return { eqBands: next, eqPreset: "Custom" };
    }),

  applyEQPreset: (name) => {
    const preset = EQ_PRESETS[name] ?? get().customEqPresets.find((p) => p.name === name)?.bands;
    if (preset) set({ eqBands: [...preset], eqPreset: name });
  },

  saveEQPreset: (rawName) => {
    const name = rawName.trim().slice(0, MAX_EQ_NAME);
    if (!name) return tr("Type a name first.");
    const lower = name.toLowerCase();
    const reserved = ["custom", ...Object.keys(EQ_PRESETS).map((n) => n.toLowerCase())];
    if (reserved.includes(lower)) return tr("That name is taken by a built-in preset.");
    const others = get().customEqPresets.filter((p) => p.name.toLowerCase() !== lower);
    if (others.length >= MAX_EQ_PRESETS) return tr("Delete a saved sound first (20 is the most).");
    set({
      customEqPresets: [...others, { name, bands: [...get().eqBands] }],
      eqPreset: name,
    });
    return null;
  },

  deleteEQPreset: (name) =>
    set((s) => ({
      customEqPresets: s.customEqPresets.filter((p) => p.name !== name),
      eqPreset: s.eqPreset === name ? "Custom" : s.eqPreset,
    })),

  setLyricVersion: (trackId, versionId) =>
    set((s) => {
      // Another version has its own timing, so an old adjustment no longer applies.
      const lyricOffsets = { ...s.lyricOffsets };
      delete lyricOffsets[trackId];
      return { lyricVersions: { ...s.lyricVersions, [trackId]: versionId }, lyricOffsets };
    }),
  setLyricOffset: (trackId, seconds, versionId) =>
    set((s) => {
      const lyricOffsets = { ...s.lyricOffsets };
      const value = Math.round(Math.max(-MAX_LYRIC_OFFSET, Math.min(MAX_LYRIC_OFFSET, seconds)) * 10) / 10;
      if (value) lyricOffsets[trackId] = value;
      else delete lyricOffsets[trackId];
      return { lyricOffsets, ...(versionId && { lyricVersions: { ...s.lyricVersions, [trackId]: versionId } }) };
    }),

  startSleepTimer: (minutes) =>
    set({ sleepEndsAt: Date.now() + minutes * 60000, sleepAtTrackEnd: false, sleepSongsLeft: 0, sleepChapter: null }),
  extendSleepTimer: (minutes) => set((s) => (s.sleepEndsAt ? { sleepEndsAt: Math.max(Date.now(), s.sleepEndsAt) + minutes * 60000 } : {})),
  clearSleepTimer: () => set({ sleepEndsAt: null, sleepAtTrackEnd: false, sleepSongsLeft: 0, sleepChapter: null }),
  setSleepFadeSeconds: (sec) => set({ sleepFadeSeconds: Math.max(0, Math.min(20, sec)) }),
  setLocalFolder: (localFolder) => set({ localFolder }),

  addLocalTracks: (newTracks) =>
    set((s) => {
      // Scanned again, a song takes its new details and keeps its place.
      const fresh = new Map(newTracks.map((t) => [t.id, t]));
      const kept = s.localTracks.map((t) => fresh.get(t.id) ?? t);
      const have = new Set(kept.map((t) => t.id));
      const localTracks = [...kept, ...[...fresh.values()].filter((t) => !have.has(t.id))];
      const queued = new Set(s.tracks.map((t) => t.id));
      const additions = newTracks.filter((t) => !queued.has(t.id));
      if (additions.length === 0) return { localTracks };
      const merged = [...s.tracks, ...additions];
      const curId = s.tracks[s.currentIndex]?.id;
      const newIdx = curId ? merged.findIndex((t) => t.id === curId) : s.currentIndex;
      return { localTracks, tracks: merged, currentIndex: newIdx >= 0 ? newIdx : 0 };
    }),
  forgetLocalTracks: () => set({ localTracks: [] }),
  setSongTrim: (trackId, trim) =>
    set((s) => {
      const songTrims = { ...s.songTrims };
      if (trim) songTrims[trackId] = trim;
      else delete songTrims[trackId];
      return { songTrims };
    }),

  toggleOfflineOnly: () => set((s) => ({ offlineOnly: !s.offlineOnly })),

  exportData: () => {
    const s = get();
    return JSON.stringify({ version: 10, ...pickPersistent(s) }, null, 2);
  },

  importData: (json) => {
    try {
      const parsed = JSON.parse(json);
      const found = sanitizePersisted(parsed?.state ?? parsed) as Partial<PlayerState>;
      // A file with nothing we recognise is not an Monkey Music backup.
      if (!found.tracks && !found.playlists && !found.favorites && !found.playCounts) {
        return false;
      }
      // Restoring means the library becomes what the backup holds, not a mix
      // of the two. Settings the file does not mention stay as they are.
      // Backups made before scanned music was listed keep the list as it is.
      const patch: Partial<PlayerState> = { ...emptyLibrary(), localTracks: get().localTracks, ...found };
      // What is already downloaded here stays listed: a restore deletes no song.
      if (found.offlineTracks) patch.offlineTracks = { ...found.offlineTracks, ...get().offlineTracks };
      const tracks = patch.tracks ?? get().tracks;
      const index = patch.currentIndex ?? get().currentIndex;
      patch.currentIndex = Math.min(Math.max(0, index), Math.max(0, tracks.length - 1));
      set(patch);
      return true;
    } catch {
      return false;
    }
  },

  toggleShowSpectrum: () => set((s) => ({ showSpectrum: !s.showSpectrum })),
  toggleShowLyrics: () => set((s) => ({ showLyrics: !s.showLyrics })),
  toggleWordLyrics: () => set((s) => ({ wordLyrics: !s.wordLyrics })),
  setLyricSize: (lyricSize) => set({ lyricSize }),
  toggleIosLiquidGlass: () => set((s) => ({ iosLiquidGlass: !s.iosLiquidGlass })),
  toggleGlassBlur: () => set((s) => ({ glassBlur: !s.glassBlur })),
  setGlassClarity: (v) => set({ glassClarity: Math.max(0, Math.min(100, v)) }),
  toggleCompactMode: () => set((s) => ({ compactMode: !s.compactMode })),
  toggleTimeLeft: () => set((s) => ({ showTimeLeft: !s.showTimeLeft })),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  toggleHomeCard: (id) =>
    set((s) => ({
      hiddenCards: s.hiddenCards.includes(id) ? s.hiddenCards.filter((c) => c !== id) : [...s.hiddenCards, id],
    })),
  setPlaybackRate: (rate) =>
    set((s) => {
      const value = Math.max(0.5, Math.min(2, rate));
      const key = speedKey(s.tracks[s.currentIndex]);
      // A speed chosen by itself keeps the voice as it is.
      if (key === null) return { playbackRate: value, pitchFollows: false };
      const rest = { ...s.showSpeeds };
      delete rest[key];
      return { showSpeeds: Object.fromEntries([...Object.entries(rest), [key, value]].slice(-200)) };
    }),
  setReverbMix: (mix) => set({ reverbMix: Math.max(0, Math.min(1, mix)) }),
  setStereoPan: (pan) => set({ stereoPan: Math.max(-1, Math.min(1, pan)) }),
  toggleMiniPlayerMode: () => set((s) => ({ miniPlayerMode: !s.miniPlayerMode })),
  togglePreloadNext: () => set((s) => ({ preloadNext: !s.preloadNext })),
  toggleSkipSilence: () => set((s) => ({ skipSilence: !s.skipSilence })),
}));

// Every song that comes up has had its turn, even one skipped straight away.
let turnOf = "";
usePlayerStore.subscribe((state) => {
  const id = state.isPlaying ? state.tracks[state.currentIndex]?.id : undefined;
  if (id && id !== turnOf) markHeard((turnOf = id));
});

keepSaved(usePlayerStore);
