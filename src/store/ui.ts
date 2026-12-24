// What is on screen. Nothing here is saved.
import { create } from "zustand";
import { crossfade } from "../transition";
import type { Track } from "./player";

export type View =
  | "home"
  | "search"
  | "liked"
  | "downloaded"
  | "library"
  | "playlists"
  | "playlist"
  | "artist"
  | "discover"
  | "album"
  | "stats"
  | "smart"
  | "settings";

export type SoundTab = "overview" | "history" | "recap";
export type DrawerTab = "queue" | "eq" | "fx";
export type DiscoverTab = "charts" | "new" | "radio" | "podcasts" | "books";

/** The last search, so leaving the page and coming back keeps the results. */
export interface SearchState {
  query: string;
  source: "youtube" | "archive";
  results: Track[];
  /** What the results answer, to tell when the box has moved on. */
  asked?: string;
  /** Internet Archive: only offer FLAC files. */
  lossless?: boolean;
  /** How fetching the next results is going. Kept here so leaving the page does not lose it. */
  more?: "loading" | "failed";
  /** Where the next results come from, while there are more. */
  next?: string;
}

export interface TrackMenu {
  track: Track;
  x: number;
  y: number;
  /** Set when the song was opened from the queue or from a playlist. */
  queueIndex?: number;
  playlistId?: string;
}

export interface DownloadJob {
  /** What is being downloaded, e.g. a playlist id. */
  key: string;
  done: number;
  total: number;
  failed: number;
}

/** What the computer is playing, as a phone using its link sees it. */
export interface RemotePlayer {
  song: Track | null;
  playing: boolean;
  position: number;
  duration: number;
  volume: number;
  rate: number;
  /** False until the page on the computer has been clicked once. */
  ready: boolean;
  /** The songs waiting after this one; told only while the window is open. */
  queue?: { id: string; title: string; artist: string }[];
  /** When this phone heard it, to move the clock on until the next news. */
  heard: number;
}

interface UiState {
  /** Set only on a device using the computer's link; "player" is null while Monkey Music is closed there. */
  remote: { player: RemotePlayer | null } | null;
  setRemote: (remote: UiState["remote"]) => void;
  /** The radio box on Home, kept while you look at other pages. */
  homeSeed: string;
  setHomeSeed: (seed: string) => void;
  homeSeedBusy: boolean;
  setHomeSeedBusy: (busy: boolean) => void;
  remoteOpen: boolean;
  setRemoteOpen: (open: boolean) => void;
  view: View;
  playlistId: string | null;
  artist: string | null;
  nowPlayingOpen: boolean;
  menu: TrackMenu | null;
  /** Song waiting for the "add to playlist" window. */
  pickerTrack: Track | null;
  downloadJob: DownloadJob | null;
  soundTab: SoundTab;
  drawerTab: DrawerTab | null;
  paletteOpen: boolean;
  search: SearchState;
  /** Bumped to ask the search page to run `search.query` again. */
  searchRequest: number;
  discoverTab: DiscoverTab;
  albumId: string | null;
  /** Podcast whose episodes are shown. */
  showId: string | null;
  /** The floating mini player's window, while it is open. */
  pipWindow: Window | null;
  /** The running Jam, with the newest guest songs first. */
  jam: { url: string; added: { name: string; title: string }[] } | null;
  jamOpen: boolean;
  /** The song whose other uploads are being offered. */
  songVersionFor: Track | null;
  setSongVersionFor: (track: Track | null) => void;
  /** The song whose start and stop times are being set. */
  timesFor: Track | null;
  setTimesFor: (track: Track | null) => void;
  djOn: boolean;
  /** When the wake-up alarm goes off, or null. */
  alarmAt: number | null;
  promptOpen: boolean;
  /** The Blend window, with a code that was shared to the app. */
  blend: { code: string } | null;
  /** A shared playlist's message, waiting to be imported. */
  sharedList: string | null;
  setSharedList: (message: string | null) => void;
  /** "Guess the Song" is showing. */
  gameOpen: boolean;
  /** The feed of clips is showing. */
  samplesOpen: boolean;
  carOpen: boolean;
  /** Full screen shows the song's video instead of its cover. */
  videoOn: boolean;
  setVideoOn: (on: boolean) => void;
  /** Song whose credits window is open. */
  infoTrack: Track | null;

  go: (view: View) => void;
  openPlaylist: (playlistId: string) => void;
  openArtist: (artist: string) => void;
  setNowPlayingOpen: (open: boolean) => void;
  openMenu: (menu: TrackMenu) => void;
  closeMenu: () => void;
  pickPlaylist: (track: Track | null) => void;
  setDownloadJob: (job: DownloadJob | null) => void;
  openSound: (tab: SoundTab) => void;
  openDiscover: (tab: DiscoverTab, showId?: string | null) => void;
  openAlbum: (albumId: string) => void;
  setDrawer: (tab: DrawerTab | null) => void;
  toggleDrawer: (tab: DrawerTab) => void;
  setPaletteOpen: (open: boolean) => void;
  setSearch: (patch: Partial<SearchState>) => void;
  searchFor: (query: string) => void;
  setPipWindow: (win: Window | null) => void;
  setJam: (jam: UiState["jam"]) => void;
  addJamSong: (song: { name: string; title: string }) => void;
  setJamOpen: (open: boolean) => void;
  setDjOn: (on: boolean) => void;
  setAlarm: (at: number | null) => void;
  setPromptOpen: (open: boolean) => void;
  showInfo: (track: Track | null) => void;
  setBlend: (blend: UiState["blend"]) => void;
  setGameOpen: (open: boolean) => void;
  setSamplesOpen: (open: boolean) => void;
  setCarOpen: (open: boolean) => void;
}

/** The things that decide which screen is showing. */
const SCREEN = ["view", "playlistId", "artist", "albumId", "showId", "soundTab", "discoverTab", "nowPlayingOpen"] as const;

export const useUiStore = create<UiState>((set, get) => {
  /** Applies a change, cross-fading if it shows a different screen. */
  const show = (patch: Partial<UiState>) => {
    const now = get();
    if (SCREEN.some((key) => key in patch && patch[key] !== now[key])) crossfade(() => set(patch));
    else set(patch);
  };
  return {
  view: "home",
  playlistId: null,
  artist: null,
  nowPlayingOpen: false,
  menu: null,
  pickerTrack: null,
  downloadJob: null,
  soundTab: "overview",
  drawerTab: null,
  paletteOpen: false,
  search: { query: "", source: "youtube", results: [] },
  searchRequest: 0,
  discoverTab: "charts",
  albumId: null,
  showId: null,

  openDiscover: (discoverTab, showId = null) =>
    show({ view: "discover", discoverTab, showId, menu: null, nowPlayingOpen: false }),
  openAlbum: (albumId) => show({ view: "album", albumId, menu: null, nowPlayingOpen: false }),
  pipWindow: null,
  jam: null,
  jamOpen: false,
  songVersionFor: null,
  timesFor: null,
  djOn: false,
  alarmAt: null,
  setAlarm: (alarmAt) => set({ alarmAt }),
  promptOpen: false,
  infoTrack: null,

  setDjOn: (djOn) => set({ djOn }),
  setPromptOpen: (promptOpen) => set({ promptOpen, menu: null }),
  showInfo: (infoTrack) => set({ infoTrack, menu: null }),
  blend: null,
  sharedList: null,
  setSharedList: (sharedList) => set({ sharedList }),
  gameOpen: false,
  samplesOpen: false,
  carOpen: false,
  remote: null,
  // Looked at often: unchanged news does not redraw anything.
  // News of a player always differs (it says when it was heard), so only "still
  // nobody there" is worth skipping.
  setRemote: (remote) =>
    set((s) => (remote && s.remote && !remote.player && !s.remote.player ? s : remote === s.remote ? s : { remote })),
  homeSeed: "",
  setHomeSeed: (homeSeed) => set({ homeSeed }),
  homeSeedBusy: false,
  setHomeSeedBusy: (homeSeedBusy) => set({ homeSeedBusy }),
  remoteOpen: false,
  setRemoteOpen: (remoteOpen) => set({ remoteOpen, menu: null }),
  videoOn: false,
  setVideoOn: (videoOn) => set({ videoOn }),
  setBlend: (blend) => set({ blend, menu: null }),
  setGameOpen: (gameOpen) => set({ gameOpen, menu: null }),
  setSamplesOpen: (samplesOpen) => set({ samplesOpen, menu: null }),
  setCarOpen: (carOpen) => set({ carOpen, menu: null }),

  setJam: (jam) => set({ jam }),
  addJamSong: (song) =>
    set((s) => (s.jam ? { jam: { ...s.jam, added: [song, ...s.jam.added].slice(0, 20) } } : s)),
  setJamOpen: (jamOpen) => set({ jamOpen, menu: null }),
  setSongVersionFor: (songVersionFor) => set({ songVersionFor, menu: null }),
  setTimesFor: (timesFor) => set({ timesFor, menu: null }),

  setPipWindow: (pipWindow) => set({ pipWindow }),

  openSound: (soundTab) => show({ view: "stats", soundTab, menu: null, nowPlayingOpen: false }),
  setDrawer: (drawerTab) => set({ drawerTab }),
  toggleDrawer: (tab) => set((s) => ({ drawerTab: s.drawerTab === tab ? null : tab })),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen, menu: null }),
  setSearch: (patch) => set((s) => ({ search: { ...s.search, ...patch } })),
  searchFor: (query) =>
    show({
      view: "search",
      menu: null,
      nowPlayingOpen: false,
      search: { query, source: "youtube", results: [] },
      searchRequest: get().searchRequest + 1,
    }),

  go: (view) => show({ view, menu: null }),
  openPlaylist: (playlistId) => show({ view: "playlist", playlistId, menu: null, nowPlayingOpen: false }),
  openArtist: (artist) => show({ view: "artist", artist, menu: null, nowPlayingOpen: false }),
  setNowPlayingOpen: (nowPlayingOpen) => show({ nowPlayingOpen }),
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  pickPlaylist: (pickerTrack) => set({ pickerTrack }),
  setDownloadJob: (downloadJob) => set({ downloadJob }),
};
});
