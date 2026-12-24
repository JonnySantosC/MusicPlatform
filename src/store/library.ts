// Read-only views over everything the player has seen. Used by Smart Playlists
// and the Downloaded page.
import type { PlayHistoryEntry, Playlist, Track } from "./player";
import { artistKey, artistName } from "./blocking";
import { tr, trn, locale } from "../i18n";

export interface LibrarySource {
  tracks: Track[];
  favorites: string[];
  favoriteTracks: Track[];
  playlists: Playlist[];
  recentlyPlayed: Track[];
  offlineTracks: Record<string, Track>;
  playCounts: Record<string, { count: number; title: string; artist: string }>;
  playHistory: PlayHistoryEntry[];
  tasteSkips?: string[];
  localTracks?: Track[];
}

/** Songs left out of recommendations, by themselves or with their playlist. */
export function leftOut(lib: Pick<LibrarySource, "playlists" | "tasteSkips">): Set<string> {
  return new Set([...(lib.tasteSkips ?? []), ...lib.playlists.filter((p) => p.noTaste).flatMap((p) => p.tracks.map((t) => t.id))]);
}

/** The library as mixes and suggestions should see it. */
export function tasteLibrary<T extends LibrarySource>(lib: T): T {
  const out = leftOut(lib);
  if (!out.size) return lib;
  const kept = <X extends { id: string }>(list: X[]) => list.filter((item) => !out.has(item.id));
  return {
    ...lib,
    playCounts: Object.fromEntries(Object.entries(lib.playCounts).filter(([id]) => !out.has(id))),
    playHistory: kept(lib.playHistory),
    recentlyPlayed: kept(lib.recentlyPlayed),
    favorites: lib.favorites.filter((id) => !out.has(id)),
    favoriteTracks: kept(lib.favoriteTracks),
  };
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
    lib.localTracks ?? [],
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
  /** "on-repeat", "rediscover", ..., or "replay-2026-03" for a month. */
  id: string;
  name: string;
  description: string;
  tracks: Track[];
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
const LIMIT = 50;

/** A month needs this many different songs before it is worth a list. */
const REPLAY_FEWEST = 3;
const REPLAY_MONTHS = 6;
const REPLAY_SONGS = 25;

/** Apple Music style Replay: the most played songs of each recent month. */
export function replayLists(lib: LibrarySource, now: number): SmartPlaylist[] {
  const known = knownTracks(lib);
  const out = leftOut(lib);
  const months = new Map<string, { at: number; counts: Map<string, number> }>();
  for (const h of lib.playHistory) {
    if (h.at > now || out.has(h.id) || !known.has(h.id)) continue;
    const date = new Date(h.at);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
    let month = months.get(key);
    if (!month) months.set(key, (month = { at: h.at, counts: new Map() }));
    month.counts.set(h.id, (month.counts.get(h.id) ?? 0) + 1);
  }
  return [...months.entries()]
    .filter(([, month]) => month.counts.size >= REPLAY_FEWEST)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, REPLAY_MONTHS)
    .map(([key, month]) => ({
      id: `replay-${key}`,
      name: tr("Replay: {when}", { when: new Date(month.at).toLocaleDateString(locale(), { month: "long", year: "numeric" }) }),
      description: trn(
        [...month.counts.values()].reduce((a, b) => a + b, 0),
        "{n} play that month",
        "{n} plays that month"
      ),
      tracks: [...month.counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, REPLAY_SONGS)
        .map(([id]) => known.get(id)!),
    }));
}

/**
 * Single songs for right now: what you play around this hour, what you have been
 * playing lately and what you like, leaving out what you have only just heard.
 */
export function quickPicks(lib: LibrarySource, now: number, limit = 12): Track[] {
  const out = leftOut(lib);
  const part = dayPart(now);
  const score = new Map<string, number>();
  const add = (id: string, points: number) => score.set(id, (score.get(id) ?? 0) + points);
  const justHeard = new Set<string>();
  for (const h of lib.playHistory) {
    const age = now - h.at;
    if (age < 0 || age >= MONTH) continue;
    if (age < 60 * 60 * 1000) justHeard.add(h.id);
    add(h.id, dayPart(h.at) === part ? 3 : 1);
  }
  for (const id of lib.favorites) add(id, 2);
  const known = knownTracks(lib);
  return [...score.entries()]
    .filter(([id]) => !out.has(id) && !justHeard.has(id))
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => known.get(id))
    .filter((t): t is Track => Boolean(t) && t!.source !== "radio" && t!.source !== "podcast")
    .slice(0, limit);
}

/** Ids played between three and seven weeks ago, the most played first. */
export function aboutAMonthAgo(history: PlayHistoryEntry[], now: number): string[] {
  const day = 86_400_000;
  const counts = new Map<string, number>();
  for (const h of history) {
    const age = now - h.at;
    if (age >= 21 * day && age < 49 * day) counts.set(h.id, (counts.get(h.id) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

/** Apple Music style lists that update themselves from your listening. */
export function smartPlaylists(lib: LibrarySource, now: number, allowed: (track: Track) => boolean = () => true): SmartPlaylist[] {
  const known = knownTracks(lib);
  const pick = (ids: string[]) =>
    ids.map((id) => known.get(id)).filter((t): t is Track => Boolean(t) && allowed(t!)).slice(0, LIMIT);

  const out = leftOut(lib);
  const recentCounts = new Map<string, number>();
  for (const h of lib.playHistory) {
    if (now - h.at < MONTH) recentCounts.set(h.id, (recentCounts.get(h.id) ?? 0) + 1);
  }
  const playedRecently = new Set(recentCounts.keys());
  const earlierCounts = new Map<string, number>();
  for (const h of lib.playHistory) {
    if (now - h.at >= MONTH) earlierCounts.set(h.id, (earlierCounts.get(h.id) ?? 0) + 1);
  }

  return [
    {
      id: "on-repeat",
      name: tr("On Repeat"),
      description: tr("Played most in the last 30 days"),
      tracks: pick(
        [...recentCounts.entries()]
          .filter(([id, count]) => count > 1 && !out.has(id))
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id)
      ),
    },
    {
      id: "repeat-rewind",
      name: tr("Repeat Rewind"),
      description: tr("Once on repeat, not heard this month"),
      tracks: pick(
        [...earlierCounts.entries()]
          .filter(([id, count]) => count >= 3 && !playedRecently.has(id) && !out.has(id))
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id)
      ),
    },
    {
      id: "month-ago",
      name: tr("A Month Ago"),
      description: tr("What you were playing about a month back"),
      tracks: pick(aboutAMonthAgo(lib.playHistory, now).filter((id) => !out.has(id))),
    },
    {
      id: "rediscover",
      name: tr("Rediscover"),
      description: tr("Liked songs you have not played for a month"),
      tracks: pick(lib.favorites.filter((id) => !playedRecently.has(id) && !out.has(id))),
    },
    {
      id: "recently-liked",
      name: tr("Recently Liked"),
      description: tr("Your newest hearts"),
      // Likes are appended as you add them, so the newest are at the end.
      tracks: pick([...lib.favorites].reverse()),
    },
    {
      id: "never-played",
      name: tr("Never Played"),
      description: tr("Saved in your library but not heard yet"),
      tracks: pick([...known.keys()].filter((id) => !lib.playCounts[id])),
    },
    ...replayLists(lib, now).map((list) => ({ ...list, tracks: list.tracks.filter(allowed) })),
  ];
}

export type DayPart = "morning" | "afternoon" | "evening" | "night";

export function dayPart(time: number): DayPart {
  const hour = new Date(time).getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  return hour >= 17 && hour < 22 ? "evening" : "night";
}

/** "Tuesday evening", as it is said. */
export const dayName = (now: number, part: DayPart) => {
  const day = new Date(now).toLocaleDateString(locale(), { weekday: "long" });
  const names = { morning: tr("{day} morning", { day }), afternoon: tr("{day} afternoon", { day }), evening: tr("{day} evening", { day }), night: tr("{day} night", { day }) };
  return names[part];
};

/** Spotify-style "daylist": what you usually play around this time of day. */
export function daylist(all: LibrarySource, now: number) {
  const lib = tasteLibrary(all);
  const part = dayPart(now);
  const counts = new Map<string, number>();
  for (const h of lib.playHistory) {
    if (dayPart(h.at) === part) counts.set(h.id, (counts.get(h.id) ?? 0) + 1);
  }
  const known = knownTracks(all);
  const usual = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const ids = [...new Set([...usual, ...[...lib.favorites].reverse()])];
  return {
    name: dayName(now, part),
    part,
    tracks: ids.map((id) => known.get(id)).filter((t): t is Track => Boolean(t)).slice(0, 30),
  };
}

/** Artists you play most, then artists you like, newest likes first. */
export function topArtists(all: LibrarySource, limit: number): string[] {
  const lib = tasteLibrary(all);
  const plays = new Map<string, { name: string; count: number }>();
  const add = (artist: string, count: number) => {
    const key = artistKey(artist);
    if (!key || key === "unknown artist") return;
    const entry = plays.get(key) ?? { name: artistName(artist), count: 0 };
    entry.count += count;
    plays.set(key, entry);
  };
  for (const info of Object.values(lib.playCounts)) add(info.artist, info.count);
  // Already newest first, and ties keep the order they were added in.
  for (const track of lib.favoriteTracks) add(track.artist, 1);
  return [...plays.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, limit)
    .map((a) => a.name);
}

const TYPICAL_SONG_SECONDS = 210;

/** A Wrapped / Replay style summary of everything played since `since`. */
export function recap(all: LibrarySource, since: number) {
  const lib = tasteLibrary(all);
  const known = knownTracks(all);
  const songCounts = new Map<string, number>();
  const days = new Map<string, number>();
  const parts: Record<DayPart, number> = { morning: 0, afternoon: 0, evening: 0, night: 0 };

  if (since <= 0) {
    // "All time" uses the play counts, which are never trimmed.
    for (const [id, info] of Object.entries(lib.playCounts)) songCounts.set(id, info.count);
  }
  for (const h of lib.playHistory) {
    if (h.at < since) continue;
    if (since > 0) songCounts.set(h.id, (songCounts.get(h.id) ?? 0) + 1);
    const day = new Date(h.at).toDateString();
    days.set(day, (days.get(day) ?? 0) + 1);
    parts[dayPart(h.at)] += 1;
  }

  let plays = 0;
  let seconds = 0;
  const artists = new Map<string, { name: string; plays: number }>();
  const songs = [...songCounts.entries()].map(([id, count]) => {
    const info = lib.playCounts[id];
    const track = known.get(id) ?? null;
    const title = track?.title ?? info?.title ?? tr("Unknown song");
    const artist = track?.artist ?? info?.artist ?? "Unknown Artist";
    plays += count;
    seconds += count * (track?.duration || TYPICAL_SONG_SECONDS);
    const key = artistKey(artist);
    const entry = artists.get(key) ?? { name: artistName(artist), plays: 0 };
    entry.plays += count;
    artists.set(key, entry);
    return { id, title, artist: artistName(artist), plays: count, track };
  });

  const busiest = [...days.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
  const favouritePart = (Object.keys(parts) as DayPart[]).sort((a, b) => parts[b] - parts[a])[0];

  return {
    plays,
    minutes: Math.round(seconds / 60),
    songCount: songs.length,
    artistCount: artists.size,
    songs: songs.sort((a, b) => b.plays - a.plays).slice(0, 25),
    artists: [...artists.values()].sort((a, b) => b.plays - a.plays).slice(0, 5),
    busiest: busiest ? { day: busiest[0], plays: busiest[1] } : null,
    favouritePart: parts[favouritePart] ? favouritePart : null,
  };
}
