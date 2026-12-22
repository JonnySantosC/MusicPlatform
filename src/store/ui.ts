// What is on screen. Nothing here is saved.
import { create } from "zustand";
import type { Track } from "./player";

export type View =
  | "home"
  | "search"
  | "liked"
  | "downloaded"
  | "library"
  | "playlist"
  | "artist"
  | "stats"
  | "smart"
  | "settings";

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

interface UiState {
  view: View;
  playlistId: string | null;
  artist: string | null;
  nowPlayingOpen: boolean;
  menu: TrackMenu | null;
  /** Song waiting for the "add to playlist" window. */
  pickerTrack: Track | null;
  downloadJob: DownloadJob | null;

  go: (view: View) => void;
  openPlaylist: (playlistId: string) => void;
  openArtist: (artist: string) => void;
  setNowPlayingOpen: (open: boolean) => void;
  openMenu: (menu: TrackMenu) => void;
  closeMenu: () => void;
  pickPlaylist: (track: Track | null) => void;
  setDownloadJob: (job: DownloadJob | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  view: "home",
  playlistId: null,
  artist: null,
  nowPlayingOpen: false,
  menu: null,
  pickerTrack: null,
  downloadJob: null,

  go: (view) => set({ view, menu: null }),
  openPlaylist: (playlistId) => set({ view: "playlist", playlistId, menu: null, nowPlayingOpen: false }),
  openArtist: (artist) => set({ view: "artist", artist, menu: null, nowPlayingOpen: false }),
  setNowPlayingOpen: (nowPlayingOpen) => set({ nowPlayingOpen }),
  openMenu: (menu) => set({ menu }),
  closeMenu: () => set({ menu: null }),
  pickPlaylist: (pickerTrack) => set({ pickerTrack }),
  setDownloadJob: (downloadJob) => set({ downloadJob }),
}));
