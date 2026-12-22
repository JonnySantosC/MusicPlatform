// Read-only views over everything the player has seen. Used by Smart Playlists
// and the Downloaded page.
import type { PlayHistoryEntry, Playlist, Track } from "./player";

export interface LibrarySource {
  tracks: Track[];
  favorites: string[];
  favoriteTracks: Track[];
  playlists: Playlist[];
  recentlyPlayed: Track[];
  offlineTracks: Record<string, Track>;
  playCounts: Record<string, { count: number; title: string; artist: string }>;
  playHistory: PlayHistoryEntry[];
}

/** Rebuild a YouTube track from its id when only play stats remain. */
export function youtubeTrack(id: string, title = id, artist = "Unknown Artist"): Track {
  return {
    id,
    title,
    artist,
    coverUrl: `/api/cover/${id}`,
    audioUrl: `/api/stream/${id}`,
    source: "youtube",
  };
}

const isYoutubeId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);

/** Every song we can still play, keyed by id. */
export function knownTracks(lib: LibrarySource): Map<string, Track> {
  const map = new Map<string, Track>();
  for (const [id, info] of Object.entries(lib.playCounts)) {
    if (isYoutubeId(id)) map.set(id, youtubeTrack(id, info.title, info.artist));
  }
  const groups = [
    Object.values(lib.offlineTracks),
    ...lib.playlists.map((p) => p.tracks),
    lib.favoriteTracks,
    lib.recentlyPlayed,
    lib.tracks,
  ];
  for (const group of groups) for (const t of group) map.set(t.id, t);
  return map;
}

export interface SmartPlaylist {
  id: "on-repeat" | "rediscover" | "recently-liked" | "never-played";
  name: string;
  description: string;
  tracks: Track[];
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
const LIMIT = 50;

/** Apple Music style lists that update themselves from your listening. */
export function smartPlaylists(lib: LibrarySource, now: number): SmartPlaylist[] {
  const known = knownTracks(lib);
  const pick = (ids: string[]) =>
    ids.map((id) => known.get(id)).filter((t): t is Track => Boolean(t)).slice(0, LIMIT);

  const recentCounts = new Map<string, number>();
  for (const h of lib.playHistory) {
    if (now - h.at < MONTH) recentCounts.set(h.id, (recentCounts.get(h.id) ?? 0) + 1);
  }
  const playedRecently = new Set(recentCounts.keys());

  return [
    {
      id: "on-repeat",
      name: "On Repeat",
      description: "Played most in the last 30 days",
      tracks: pick(
        [...recentCounts.entries()]
          .filter(([, count]) => count > 1)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id)
      ),
    },
    {
      id: "rediscover",
      name: "Rediscover",
      description: "Liked songs you have not played for a month",
      tracks: pick(lib.favorites.filter((id) => !playedRecently.has(id))),
    },
    {
      id: "recently-liked",
      name: "Recently Liked",
      description: "Your newest hearts",
      // Likes are appended as you add them, so the newest are at the end.
      tracks: pick([...lib.favorites].reverse()),
    },
    {
      id: "never-played",
      name: "Never Played",
      description: "Saved in your library but not heard yet",
      tracks: pick([...known.keys()].filter((id) => !lib.playCounts[id])),
    },
  ];
}
