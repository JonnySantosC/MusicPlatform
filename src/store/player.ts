import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface Track {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  audioUrl: string;
  duration?: number;
  source?: "youtube" | "local" | "archive";
}

export interface Playlist {
  id: string;
  name: string;
  tracks: Track[];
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
  repeat: "off" | "all" | "one";
  favorites: string[];
  playlists: Playlist[];
  playCounts: Record<string, { count: number; title: string; artist: string }>;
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
  cycleRepeat: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  playTrackNow: (track: Track) => void;
  replaceQueueAndPlay: (list: Track[], startIndex?: number) => void;
  playNext: (track: Track) => void;
  addToQueue: (track: Track) => void;
  reorderQueue: (fromIndex: number, toIndex: number) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  toggleFavorite: (trackId: string) => void;
  recordPlay: (track: Track) => void;
  createPlaylist: (name: string) => string;
  createPlaylistWithTracks: (name: string, list: Track[]) => string;
  renamePlaylist: (playlistId: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  reorderPlaylistTracks: (
    playlistId: string,
    fromIndex: number,
    toIndex: number
  ) => void;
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

export const usePlayerStore = create<PlayerState>()(
  persist(
    (set, get) => ({
      tracks: [] as Track[],
      currentIndex: 0,
      isPlaying: false,
      buffering: false,
      bufferingText: "",
      progress: 0,
      duration: 0,
      volume: 0.8,
      enableBeat: true,
      fluidSensitivity: 1,
      normalizeAudio: true,
      crossfadeSeconds: 0,
      autoplayRadio: true,
      shuffle: false,
      repeat: "off" as "off" | "all" | "one",
      favorites: [] as string[],
      playlists: [] as Playlist[],
      playCounts: {} as Record<
        string,
        { count: number; title: string; artist: string }
      >,
      recentlyPlayed: [] as Track[],
      eqBands: [...EQ_PRESETS.Flat],
      eqPreset: "Flat",
      sleepEndsAt: null,
      sleepFadeSeconds: 5,
      localFolder: "",
      offlineOnly: false,
      showSpectrum: true,
      showLyrics: true,
      showQueuePreview: true,
      iosLiquidGlass: true,
      glassClarity: 78,
      compactMode: false,
      playbackRate: 1,
      reverbMix: 0.14,
      stereoPan: 0,
      miniPlayerMode: false,
      preloadNext: true,

      setCurrentIndex: (index) => {
        const tracks = get().tracks;
        if (!tracks.length) return;
        const safe = ((index % tracks.length) + tracks.length) % tracks.length;
        set({
          currentIndex: safe,
          progress: 0,
          isPlaying: true,
          buffering: true,
          bufferingText: "Loading track...",
        });
      },
      setIsPlaying: (isPlaying) => set({ isPlaying }),
      setBuffering: (buffering, text = "") =>
        set({ buffering, bufferingText: text }),
      setProgress: (progress) => set({ progress }),
      setDuration: (duration) => set({ duration }),
      setVolume: (volume) => set({ volume }),
      toggleBeat: () => set((s) => ({ enableBeat: !s.enableBeat })),
      setFluidSensitivity: (fluidSensitivity) =>
        set({
          fluidSensitivity: Math.max(0.4, Math.min(2.2, fluidSensitivity)),
        }),
      toggleNormalizeAudio: () =>
        set((s) => ({ normalizeAudio: !s.normalizeAudio })),
      setCrossfadeSeconds: (crossfadeSeconds) => set({ crossfadeSeconds }),
      toggleAutoplayRadio: () =>
        set((s) => ({ autoplayRadio: !s.autoplayRadio })),
      toggleShuffle: () => set((s) => ({ shuffle: !s.shuffle })),
      cycleRepeat: () =>
        set((s) => ({
          repeat:
            s.repeat === "off" ? "all" : s.repeat === "all" ? "one" : "off",
        })),

      nextTrack: () => {
        const { tracks, currentIndex, shuffle, repeat } = get();
        if (!tracks.length) return;
        if (repeat === "one") {
          set({ progress: 0 });
          return;
        }
        if (shuffle && tracks.length > 1) {
          let n = currentIndex;
          while (n === currentIndex) {
            n = Math.floor(Math.random() * tracks.length);
          }
          set({
            currentIndex: n,
            progress: 0,
            isPlaying: true,
            buffering: true,
            bufferingText: "Loading track...",
          });
          return;
        }
        const next = currentIndex + 1;
        if (next >= tracks.length) {
          if (repeat === "all") {
            set({
              currentIndex: 0,
              progress: 0,
              isPlaying: true,
              buffering: true,
              bufferingText: "Loading track...",
            });
          } else {
            set({ isPlaying: false, progress: 0, buffering: false });
          }
          return;
        }
        set({
          currentIndex: next,
          progress: 0,
          isPlaying: true,
          buffering: true,
          bufferingText: "Loading track...",
        });
      },

      prevTrack: () => {
        const { progress, currentIndex, tracks } = get();
        if (!tracks.length) return;
        if (progress > 3) {
          set({ progress: 0 });
          return;
        }
        const prev =
          ((currentIndex - 1) % tracks.length + tracks.length) % tracks.length;
        set({
          currentIndex: prev,
          progress: 0,
          isPlaying: true,
          buffering: true,
          bufferingText: "Loading track...",
        });
      },

      playTrackNow: (track) => {
        const tracks = [...get().tracks];
        const idx = tracks.findIndex((t) => t.id === track.id);
        if (idx >= 0) {
          set({
            currentIndex: idx,
            isPlaying: true,
            progress: 0,
            buffering: true,
            bufferingText: "Loading track...",
          });
        } else {
          tracks.unshift(track);
          set({
            tracks,
            currentIndex: 0,
            isPlaying: true,
            progress: 0,
            buffering: true,
            bufferingText: "Loading track...",
          });
        }
        get().recordPlay(track);
      },

      replaceQueueAndPlay: (list, startIndex = 0) => {
        if (!list.length) return;
        set({
          tracks: [...list],
          currentIndex: startIndex,
          isPlaying: true,
          progress: 0,
          buffering: true,
          bufferingText: "Loading track...",
        });
        get().recordPlay(list[startIndex]);
      },

      playNext: (track) => {
        const { tracks, currentIndex } = get();
        const idx = tracks.findIndex((t) => t.id === track.id);
        const copy = [...tracks];
        if (idx >= 0) {
          const [moved] = copy.splice(idx, 1);
          copy.splice(Math.min(copy.length, currentIndex + 1), 0, moved);
          const curId = tracks[currentIndex]?.id;
          set({
            tracks: copy,
            currentIndex: Math.max(0, copy.findIndex((t) => t.id === curId)),
          });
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
        const curId = tracks[get().currentIndex]?.id;
        const [moved] = tracks.splice(fromIndex, 1);
        tracks.splice(toIndex, 0, moved);
        const newIdx = tracks.findIndex((t) => t.id === curId);
        set({ tracks, currentIndex: newIdx >= 0 ? newIdx : 0 });
      },

      removeFromQueue: (index) => {
        const tracks = [...get().tracks];
        if (tracks.length <= 1) {
          set({
            tracks: [],
            currentIndex: 0,
            isPlaying: false,
            progress: 0,
            buffering: false,
          });
          return;
        }
        const curId = tracks[get().currentIndex]?.id;
        tracks.splice(index, 1);
        const newIdx = tracks.findIndex((t) => t.id === curId);
        set({ tracks, currentIndex: newIdx >= 0 ? newIdx : 0 });
      },

      clearQueue: () =>
        set({
          tracks: [],
          currentIndex: 0,
          isPlaying: false,
          progress: 0,
          duration: 0,
          buffering: false,
        }),

      toggleFavorite: (trackId) =>
        set((s) => ({
          favorites: s.favorites.includes(trackId)
            ? s.favorites.filter((id) => id !== trackId)
            : [...s.favorites, trackId],
        })),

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
          recentlyPlayed: [
            track,
            ...s.recentlyPlayed.filter((t) => t.id !== track.id),
          ].slice(0, 12),
        })),

      createPlaylist: (name) => {
        const id = `pl-${Date.now()}`;
        set((s) => ({ playlists: [...s.playlists, { id, name, tracks: [] }] }));
        return id;
      },

      createPlaylistWithTracks: (name, list) => {
        const id = `pl-${Date.now()}`;
        set((s) => ({
          playlists: [...s.playlists, { id, name, tracks: [...list] }],
        }));
        return id;
      },

      renamePlaylist: (playlistId, name) => {
        const clean = name.trim();
        if (!clean) return;
        set((s) => ({
          playlists: s.playlists.map((p) =>
            p.id === playlistId ? { ...p, name: clean } : p
          ),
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
            p.id === playlistId
              ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) }
              : p
          ),
        })),

      reorderPlaylistTracks: (playlistId, fromIndex, toIndex) =>
        set((s) => ({
          playlists: s.playlists.map((p) => {
            if (p.id !== playlistId) return p;
            const copy = [...p.tracks];
            const [moved] = copy.splice(fromIndex, 1);
            copy.splice(toIndex, 0, moved);
            return { ...p, tracks: copy };
          }),
        })),

      deletePlaylist: (playlistId) =>
        set((s) => ({
          playlists: s.playlists.filter((p) => p.id !== playlistId),
        })),

      playPlaylist: (playlistId, startIndex = 0) => {
        const pl = get().playlists.find((p) => p.id === playlistId);
        if (!pl || !pl.tracks.length) return;
        set({
          tracks: [...pl.tracks],
          currentIndex: startIndex,
          isPlaying: true,
          progress: 0,
          buffering: true,
          bufferingText: "Loading track...",
        });
        get().recordPlay(pl.tracks[startIndex]);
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

      startSleepTimer: (minutes) =>
        set({ sleepEndsAt: Date.now() + minutes * 60000 }),
      clearSleepTimer: () => set({ sleepEndsAt: null }),
      setSleepFadeSeconds: (sec) =>
        set({ sleepFadeSeconds: Math.max(0, Math.min(20, sec)) }),
      setLocalFolder: (localFolder) => set({ localFolder }),
      addLocalTracks: (newTracks) =>
        set((s) => ({
          tracks: [
            ...newTracks,
            ...s.tracks.filter((t) => t.source !== "local"),
          ],
          currentIndex: 0,
        })),
      toggleOfflineOnly: () => set((s) => ({ offlineOnly: !s.offlineOnly })),

      exportData: () => {
        const s = get();
        return JSON.stringify(
          {
            version: 9,
            favorites: s.favorites,
            playlists: s.playlists,
            playCounts: s.playCounts,
            recentlyPlayed: s.recentlyPlayed,
            eqBands: s.eqBands,
            eqPreset: s.eqPreset,
            volume: s.volume,
            fluidSensitivity: s.fluidSensitivity,
            crossfadeSeconds: s.crossfadeSeconds,
            showSpectrum: s.showSpectrum,
            showLyrics: s.showLyrics,
            showQueuePreview: s.showQueuePreview,
            iosLiquidGlass: s.iosLiquidGlass,
            glassClarity: s.glassClarity,
            compactMode: s.compactMode,
            reverbMix: s.reverbMix,
            stereoPan: s.stereoPan,
          },
          null,
          2
        );
      },

      importData: (json) => {
        try {
          const parsed = JSON.parse(json);
          set((s) => ({
            favorites: Array.isArray(parsed.favorites)
              ? parsed.favorites
              : s.favorites,
            playlists: Array.isArray(parsed.playlists)
              ? parsed.playlists
              : s.playlists,
            playCounts:
              parsed.playCounts && typeof parsed.playCounts === "object"
                ? parsed.playCounts
                : s.playCounts,
            recentlyPlayed: Array.isArray(parsed.recentlyPlayed)
              ? parsed.recentlyPlayed
              : s.recentlyPlayed,
            eqBands: Array.isArray(parsed.eqBands)
              ? parsed.eqBands
              : s.eqBands,
            eqPreset: parsed.eqPreset ?? s.eqPreset,
            volume:
              typeof parsed.volume === "number" ? parsed.volume : s.volume,
            fluidSensitivity:
              typeof parsed.fluidSensitivity === "number"
                ? parsed.fluidSensitivity
                : s.fluidSensitivity,
            crossfadeSeconds:
              typeof parsed.crossfadeSeconds === "number"
                ? parsed.crossfadeSeconds
                : s.crossfadeSeconds,
          }));
          return true;
        } catch {
          return false;
        }
      },

      toggleShowSpectrum: () => set((s) => ({ showSpectrum: !s.showSpectrum })),
      toggleShowLyrics: () => set((s) => ({ showLyrics: !s.showLyrics })),
      toggleShowQueuePreview: () =>
        set((s) => ({ showQueuePreview: !s.showQueuePreview })),
      toggleIosLiquidGlass: () =>
        set((s) => ({ iosLiquidGlass: !s.iosLiquidGlass })),
      setGlassClarity: (v) =>
        set({ glassClarity: Math.max(0, Math.min(100, v)) }),
      toggleCompactMode: () => set((s) => ({ compactMode: !s.compactMode })),
      setPlaybackRate: (rate) =>
        set({ playbackRate: Math.max(0.5, Math.min(2, rate)) }),
      setReverbMix: (mix) => set({ reverbMix: Math.max(0, Math.min(1, mix)) }),
      setStereoPan: (pan) => set({ stereoPan: Math.max(-1, Math.min(1, pan)) }),
      toggleMiniPlayerMode: () =>
        set((s) => ({ miniPlayerMode: !s.miniPlayerMode })),
      togglePreloadNext: () => set((s) => ({ preloadNext: !s.preloadNext })),
    }),
    {
      name: "aura-music-store",
      version: 9,
      migrate: (persisted: any) => {
        if (!persisted || typeof persisted !== "object") return persisted;
        return {
          ...persisted,
          tracks: (persisted.tracks ?? []).filter(
            (t: Track) => t && !REMOVED_DEMO_IDS.has(t.id)
          ),
          favorites: (persisted.favorites ?? []).filter(
            (id: string) => !REMOVED_DEMO_IDS.has(id)
          ),
          recentlyPlayed: persisted.recentlyPlayed ?? [],
          fluidSensitivity: persisted.fluidSensitivity ?? 1,
          autoplayRadio: persisted.autoplayRadio ?? true,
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
          sleepFadeSeconds: persisted.sleepFadeSeconds ?? 5,
          buffering: false,
          bufferingText: "",
          currentIndex: 0,
        };
      },
    }
  )
);