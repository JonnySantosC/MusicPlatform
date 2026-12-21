import { create } from "zustand";

export interface Track {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  duration?: number;
  source?: "youtube" | "local" | "archive";
  cached?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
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

const REMOVED_DEMO_IDS = new Set(["sample-1mb", "sample-3mb", "sample-10mb"]);
const PERSIST_KEY = "aura-music-store-v10";
const LEGACY_KEY = "aura-music-store";
const MAX_HISTORY = 500;

function makePlaylistId() {
  return `pl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function filterDemoTracks(list: Track[]): Track[] {
  return list.filter((t) => t && !REMOVED_DEMO_IDS.has(t.id));
}

interface PlayerState {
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
  eqBands: number[];
  eqPreset: string;
  sleepEndsAt: number | null;
  sleepFadeSeconds: number;
  localFolder: string;
  offlineOnly: boolean;
  showSpectrum: boolean;
  showLyrics: boolean;
  showQueuePreview: boolean;
  iosLiquidGlass: boolean;
  glassClarity: number;
  compactMode: boolean;
  playbackRate: number;
  reverbMix: number;
  stereoPan: number;
  miniPlayerMode: boolean;
  preloadNext: boolean;
  restartEpoch: number;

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
  replaceQueueAndPlay: (list: Track[], startIndex?: number) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  setQueueOrder: (tracks: Track[]) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  toggleFavorite: (track: Track) => void;
  recordPlay: (track: Track) => void;
  createPlaylist: (name: string) => string;
  createPlaylistWithTracks: (name: string, list: Track[]) => string;
  renamePlaylist: (playlistId: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (playlistId: string, fromIndex: number, toIndex: number) => void;
  deletePlaylist: (playlistId: string) => void;
  playPlaylist: (playlistId: string, startIndex?: number) => void;
  setEQBand: (bandIndex: number, value: number) => void;
  applyEQPreset: (name: string) => void;
  startSleepTimer: (minutes: number) => void;
  clearSleepTimer: () => void;
  setSleepFadeSeconds: (sec: number) => void;
  setLocalFolder: (folder: string) => void;
  addLocalTracks: (newTracks: Track[]) => void;
  toggleOfflineOnly: () => void;
  exportData: () => string;
  importData: (json: string) => boolean;
  toggleShowSpectrum: () => void;
  toggleShowLyrics: () => void;
  toggleShowQueuePreview: () => void;
  toggleIosLiquidGlass: () => void;
  setGlassClarity: (v: number) => void;
  toggleCompactMode: () => void;
  setPlaybackRate: (rate: number) => void;
  setReverbMix: (mix: number) => void;
  setStereoPan: (pan: number) => void;
  toggleMiniPlayerMode: () => void;
  togglePreloadNext: () => void;
}

const PERSIST_KEYS: (keyof PlayerState)[] = [
  "tracks", "currentIndex", "volume", "enableBeat", "fluidSensitivity",
  "normalizeAudio", "crossfadeSeconds", "autoplayRadio", "shuffle",
  "smartShuffle", "repeat", "favorites", "favoriteTracks", "playlists",
  "playCounts", "playHistory", "recentlyPlayed", "eqBands", "eqPreset",
  "localFolder", "offlineOnly", "showSpectrum", "showLyrics",
  "showQueuePreview", "iosLiquidGlass", "glassClarity", "compactMode",
  "playbackRate", "reverbMix", "stereoPan", "preloadNext", "sleepFadeSeconds",
];

function pickPersistent(state: PlayerState) {
  const out: Record<string, unknown> = {};
  for (const k of PERSIST_KEYS) out[k as string] = state[k];
  return out as Partial<PlayerState>;
}

function sanitizeHistory(list: unknown): PlayHistoryEntry[] {
  if (!Array.isArray(list)) return [];
  const out: PlayHistoryEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const id = (item as { id?: unknown }).id;
    const at = (item as { at?: unknown }).at;
    if (typeof id === "string" && typeof at === "number" && !REMOVED_DEMO_IDS.has(id)) {
      out.push({ id, at });
    }
    if (out.length >= MAX_HISTORY) break;
  }
  return out;
}

function loadInitialPersisted(): Partial<PlayerState> {
  if (typeof window === "undefined") return {};
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PERSIST_KEY);
    if (!raw) raw = window.localStorage.getItem(LEGACY_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const data = parsed && parsed.state ? parsed.state : parsed;
    if (!data || typeof data !== "object") return {};

    const tracks = filterDemoTracks(data.tracks ?? []);
    const favorites: string[] = (data.favorites ?? []).filter(
      (id: string) => !REMOVED_DEMO_IDS.has(id)
    );
    const playlists: Playlist[] = (data.playlists ?? []).map((p: Playlist) => ({
      id: p.id || makePlaylistId(),
      name: p.name || "Playlist",
      tracks: filterDemoTracks(Array.isArray(p.tracks) ? p.tracks : []),
    }));

    let favoriteTracks: Track[] = Array.isArray(data.favoriteTracks)
      ? filterDemoTracks(data.favoriteTracks)
      : [];

    if (favoriteTracks.length === 0 && favorites.length > 0) {
      const map = new Map<string, Track>();
      [...tracks, ...playlists.flatMap((p) => p.tracks)].forEach((t) =>
        map.set(t.id, t)
      );
      favoriteTracks = favorites
        .map((id) => map.get(id))
        .filter((t): t is Track => Boolean(t));
    }

    return {
      ...data,
      tracks,
      favorites,
      favoriteTracks,
      playlists,
      playCounts: data.playCounts ?? {},
      playHistory: sanitizeHistory(data.playHistory),
      recentlyPlayed: filterDemoTracks(data.recentlyPlayed ?? []),
      eqBands: Array.isArray(data.eqBands) && data.eqBands.length === 10
        ? data.eqBands
        : [...EQ_PRESETS.Flat],
      eqPreset: data.eqPreset ?? "Flat",
      showSpectrum: data.showSpectrum ?? true,
      showLyrics: data.showLyrics ?? true,
      showQueuePreview: data.showQueuePreview ?? true,
      iosLiquidGlass: data.iosLiquidGlass ?? true,
      glassClarity: data.glassClarity ?? 78,
      compactMode: data.compactMode ?? false,
      playbackRate: data.playbackRate ?? 1,
      reverbMix: data.reverbMix ?? 0.14,
      stereoPan: data.stereoPan ?? 0,
      preloadNext: data.preloadNext ?? true,
      sleepFadeSeconds: data.sleepFadeSeconds ?? 5,
      crossfadeSeconds: data.crossfadeSeconds ?? 0,
      fluidSensitivity: data.fluidSensitivity ?? 1,
      autoplayRadio: data.autoplayRadio ?? true,
      smartShuffle: data.smartShuffle ?? true,
    };
  } catch {
    return {};
  }
}

/**
 * Smart Shuffle pick: weighted random that favors liked tracks and
 * frequently played tracks (Spotify-style "preferred" shuffle), while
 * still surprising you with the rest of the queue.
 */
function pickSmartShuffleIndex(state: {
  tracks: Track[];
  currentIndex: number;
  favorites: string[];
  playCounts: Record<string, { count: number }>;
}): number {
  const { tracks, currentIndex } = state;
  if (tracks.length <= 1) return currentIndex;

  const weights = tracks.map((t, i) => {
    if (i === currentIndex) return 0;
    const liked = state.favorites.includes(t.id) ? 3 : 1;
    const plays = Math.min(10, state.playCounts[t.id]?.count ?? 0);
    return liked * (1 + plays * 0.6);
  });

  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) {
    let n = currentIndex;
    while (n === currentIndex) n = Math.floor(Math.random() * tracks.length);
    return n;
  }

  let r = Math.random() * total;
  for (let i = 0; i < weights.length; i++) {
    if (i === currentIndex) continue;
    r -= weights[i];
    if (r <= 0) return i;
  }

  let n = currentIndex;
  while (n === currentIndex) n = Math.floor(Math.random() * tracks.length);
  return n;
}

const persisted = loadInitialPersisted();
const safeInitialIndex = Math.min(
  Math.max(0, persisted.currentIndex ?? 0),
  Math.max(0, (persisted.tracks?.length ?? 1) - 1)
);

export const usePlayerStore = create<PlayerState>((set, get) => ({
  tracks: persisted.tracks ?? [],
  currentIndex: safeInitialIndex,
  isPlaying: false,
  buffering: false,
  bufferingText: "",
  progress: 0,
  duration: 0,
  volume: persisted.volume ?? 0.8,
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
  eqBands: persisted.eqBands ?? [...EQ_PRESETS.Flat],
  eqPreset: persisted.eqPreset ?? "Flat",
  sleepEndsAt: null,
  sleepFadeSeconds: persisted.sleepFadeSeconds ?? 5,
  localFolder: persisted.localFolder ?? "",
  offlineOnly: persisted.offlineOnly ?? false,
  showSpectrum: persisted.showSpectrum ?? true,
  showLyrics: persisted.showLyrics ?? true,
  showQueuePreview: persisted.showQueuePreview ?? true,
  iosLiquidGlass: persisted.iosLiquidGlass ?? true,
  glassClarity: persisted.glassClarity ?? 78,
  compactMode: persisted.compactMode ?? false,
  playbackRate: persisted.playbackRate ?? 1,
  reverbMix: persisted.reverbMix ?? 0.14,
  stereoPan: persisted.stereoPan ?? 0,
  miniPlayerMode: false,
  preloadNext: persisted.preloadNext ?? true,
  restartEpoch: 0,

  setCurrentIndex: (index) => {
    const tracks = get().tracks;
    if (!tracks.length) return;
    const safe = ((index % tracks.length) + tracks.length) % tracks.length;
    set({ currentIndex: safe, progress: 0, isPlaying: true, buffering: true, bufferingText: "Loading track..." });
  },
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setBuffering: (buffering, text = "") => set({ buffering, bufferingText: text }),
  setProgress: (progress) => set({ progress }),
  setDuration: (duration) => set({ duration }),
  setVolume: (volume) => set({ volume }),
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
    const { tracks, currentIndex, shuffle, smartShuffle, repeat } = get();
    if (!tracks.length) return;
    if (repeat === "one") {
      set((s) => ({ progress: 0, restartEpoch: s.restartEpoch + 1 }));
      return;
    }
    if (shuffle && tracks.length > 1) {
      const n = smartShuffle
        ? pickSmartShuffleIndex({
            tracks,
            currentIndex,
            favorites: get().favorites,
            playCounts: get().playCounts,
          })
        : (() => {
            let k = currentIndex;
            while (k === currentIndex) k = Math.floor(Math.random() * tracks.length);
            return k;
          })();
      set({ currentIndex: n, progress: 0, isPlaying: true, buffering: true, bufferingText: "Loading track..." });
      return;
    }
    const next = currentIndex + 1;
    if (next >= tracks.length) {
      if (repeat === "all") {
        set({ currentIndex: 0, progress: 0, isPlaying: true, buffering: true, bufferingText: "Loading track..." });
      } else {
        set({ isPlaying: false, progress: 0, buffering: false });
      }
      return;
    }
    set({ currentIndex: next, progress: 0, isPlaying: true, buffering: true, bufferingText: "Loading track..." });
  },

  prevTrack: () => {
    const { progress, currentIndex, tracks } = get();
    if (!tracks.length) return;
    if (progress > 3) {
      set({ progress: 0, restartEpoch: get().restartEpoch + 1 });
      return;
    }
    const prev = ((currentIndex - 1) % tracks.length + tracks.length) % tracks.length;
    set({ currentIndex: prev, progress: 0, isPlaying: true, buffering: true, bufferingText: "Loading track..." });
  },

  playTrackNow: (track) => {
    const tracks = [...get().tracks];
    const idx = tracks.findIndex((t) => t.id === track.id);
    if (idx >= 0) {
      if (idx === get().currentIndex) {
        set((s) => ({
          isPlaying: true,
          progress: 0,
          restartEpoch: s.restartEpoch + 1,
          buffering: true,
          bufferingText: "Loading track...",
        }));
      } else {
        set({ currentIndex: idx, isPlaying: true, progress: 0, buffering: true, bufferingText: "Loading track..." });
      }
    } else {
      tracks.unshift(track);
      set({ tracks, currentIndex: 0, isPlaying: true, progress: 0, buffering: true, bufferingText: "Loading track..." });
    }
  },

  replaceQueueAndPlay: (list, startIndex = 0) => {
    if (!list.length) return;
    const safeIndex = Math.min(Math.max(0, startIndex), list.length - 1);
    set({ tracks: [...list], currentIndex: safeIndex, isPlaying: true, progress: 0, buffering: true, bufferingText: "Loading track..." });
  },

  playNext: (track) => {
    const { tracks, currentIndex } = get();
    const idx = tracks.findIndex((t) => t.id === track.id);
    const copy = [...tracks];
    if (idx >= 0) {
      const [moved] = copy.splice(idx, 1);
      copy.splice(Math.min(copy.length, currentIndex + 1), 0, moved);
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
      set({ tracks: [], currentIndex: 0, isPlaying: false, progress: 0, buffering: false });
      return;
    }
    const curId = tracks[get().currentIndex]?.id;
    tracks.splice(index, 1);
    const newIdx = tracks.findIndex((t) => t.id === curId);
    set({ tracks, currentIndex: newIdx >= 0 ? newIdx : 0 });
  },

  clearQueue: () => set({ tracks: [], currentIndex: 0, isPlaying: false, progress: 0, duration: 0, buffering: false }),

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

  recordPlay: (track) =>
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
        ...s.playHistory.filter((h) => !(h.id === track.id && Date.now() - h.at < 60000)),
      ].slice(0, MAX_HISTORY),
      recentlyPlayed: [track, ...s.recentlyPlayed.filter((t) => t.id !== track.id)].slice(0, 12),
    })),

  createPlaylist: (name) => {
    const id = makePlaylistId();
    set((s) => ({ playlists: [...s.playlists, { id, name, tracks: [] }] }));
    return id;
  },

  createPlaylistWithTracks: (name, list) => {
    const id = makePlaylistId();
    set((s) => ({ playlists: [...s.playlists, { id, name, tracks: [...list] }] }));
    return id;
  },

  renamePlaylist: (playlistId, name) => {
    const clean = name.trim();
    if (!clean) return;
    set((s) => ({
      playlists: s.playlists.map((p) => (p.id === playlistId ? { ...p, name: clean } : p)),
    }));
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

  playPlaylist: (playlistId, startIndex = 0) => {
    const pl = get().playlists.find((p) => p.id === playlistId);
    if (!pl || !pl.tracks.length) return;
    const safeIndex = Math.min(Math.max(0, startIndex), pl.tracks.length - 1);
    set({ tracks: [...pl.tracks], currentIndex: safeIndex, isPlaying: true, progress: 0, buffering: true, bufferingText: "Loading track..." });
  },

  setEQBand: (bandIndex, value) =>
    set((s) => {
      const next = [...s.eqBands];
      next[bandIndex] = value;
      return { eqBands: next, eqPreset: "Custom" };
    }),

  applyEQPreset: (name) => {
    const preset = EQ_PRESETS[name];
    if (preset) set({ eqBands: [...preset], eqPreset: name });
  },

  startSleepTimer: (minutes) => set({ sleepEndsAt: Date.now() + minutes * 60000 }),
  clearSleepTimer: () => set({ sleepEndsAt: null }),
  setSleepFadeSeconds: (sec) => set({ sleepFadeSeconds: Math.max(0, Math.min(20, sec)) }),
  setLocalFolder: (localFolder) => set({ localFolder }),

  addLocalTracks: (newTracks) =>
    set((s) => {
      const existingIds = new Set(s.tracks.map((t) => t.id));
      const additions = newTracks.filter((t) => !existingIds.has(t.id));
      if (additions.length === 0) return s;
      const merged = [...s.tracks, ...additions];
      const curId = s.tracks[s.currentIndex]?.id;
      const newIdx = curId ? merged.findIndex((t) => t.id === curId) : s.currentIndex;
      return { tracks: merged, currentIndex: newIdx >= 0 ? newIdx : 0 };
    }),

  toggleOfflineOnly: () => set((s) => ({ offlineOnly: !s.offlineOnly })),

  exportData: () => {
    const s = get();
    return JSON.stringify({ version: 10, ...pickPersistent(s) }, null, 2);
  },

  importData: (json) => {
    try {
      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== "object") return false;
      const data = parsed.state ? parsed.state : parsed;
      const patch: Partial<PlayerState> = {};
      for (const k of PERSIST_KEYS) {
        if (k in data) patch[k] = data[k];
      }
      if (Array.isArray(patch.tracks)) {
        patch.tracks = filterDemoTracks(patch.tracks);
      }
      if (Array.isArray(patch.recentlyPlayed)) {
        patch.recentlyPlayed = filterDemoTracks(patch.recentlyPlayed);
      }
      if (Array.isArray(patch.playHistory)) {
        patch.playHistory = sanitizeHistory(patch.playHistory);
      }
      if (Array.isArray(patch.playlists)) {
        patch.playlists = patch.playlists.map((p: Playlist) => ({
          ...p,
          id: p.id || makePlaylistId(),
          tracks: filterDemoTracks(Array.isArray(p.tracks) ? p.tracks : []),
        }));
      }
      if (Array.isArray(patch.favorites)) {
        patch.favorites = patch.favorites.filter((id: string) => !REMOVED_DEMO_IDS.has(id));
      }
      if (Array.isArray(patch.favoriteTracks)) {
        patch.favoriteTracks = filterDemoTracks(patch.favoriteTracks);
      }
      if (patch.playCounts && typeof patch.playCounts === "object") {
        for (const id of REMOVED_DEMO_IDS) delete (patch.playCounts as Record<string, unknown>)[id];
      }
      if (Array.isArray(patch.eqBands) && patch.eqBands.length !== 10) {
        delete patch.eqBands;
      }
      set(patch);
      return true;
    } catch {
      return false;
    }
  },

  toggleShowSpectrum: () => set((s) => ({ showSpectrum: !s.showSpectrum })),
  toggleShowLyrics: () => set((s) => ({ showLyrics: !s.showLyrics })),
  toggleShowQueuePreview: () => set((s) => ({ showQueuePreview: !s.showQueuePreview })),
  toggleIosLiquidGlass: () => set((s) => ({ iosLiquidGlass: !s.iosLiquidGlass })),
  setGlassClarity: (v) => set({ glassClarity: Math.max(0, Math.min(100, v)) }),
  toggleCompactMode: () => set((s) => ({ compactMode: !s.compactMode })),
  setPlaybackRate: (rate) => set({ playbackRate: Math.max(0.5, Math.min(2, rate)) }),
  setReverbMix: (mix) => set({ reverbMix: Math.max(0, Math.min(1, mix)) }),
  setStereoPan: (pan) => set({ stereoPan: Math.max(-1, Math.min(1, pan)) }),
  toggleMiniPlayerMode: () => set((s) => ({ miniPlayerMode: !s.miniPlayerMode })),
  togglePreloadNext: () => set((s) => ({ preloadNext: !s.preloadNext })),
}));

// Manual, throttled persistence that only saves when persisted fields change.
if (typeof window !== "undefined") {
  let saveTimer: number | null = null;
  let latestState = usePlayerStore.getState();
  let lastRefs = pickPersistent(latestState);

  const writeNow = () => {
    saveTimer = null;
    try {
      const snapshot = pickPersistent(latestState);
      window.localStorage.setItem(PERSIST_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore quota errors
    }
  };

  usePlayerStore.subscribe((state) => {
    latestState = state;
    const curRefs = pickPersistent(state);
    let changed = false;
    for (const k of PERSIST_KEYS) {
      if (curRefs[k] !== lastRefs[k]) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    lastRefs = curRefs;
    if (saveTimer === null) {
      saveTimer = window.setTimeout(writeNow, 350);
    }
  });

  window.addEventListener("beforeunload", () => {
    try {
      const snapshot = pickPersistent(usePlayerStore.getState());
      window.localStorage.setItem(PERSIST_KEY, JSON.stringify(snapshot));
    } catch {
      // ignore
    }
  });
}