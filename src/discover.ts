// What the Discover page plays directly: radio stations and podcast episodes.
import type { Track } from "./store/player";
import { scoped } from "./profiles";
import { tr } from "./i18n";
import { fetchWithin } from "./utils/apiFetch";

export interface Album {
  id: string;
  title: string;
  artist: string;
  artwork: string;
  year: string | null;
  songs: number;
  releaseDate?: string;
}

/** The album a song is on, or null when none is known. */
export async function findAlbum(title: string, artist: string): Promise<string | null> {
  const res = await fetchWithin(30_000, `/api/discover/song-album?title=${encodeURIComponent(title)}&artist=${encodeURIComponent(artist)}`);
  if (!res.ok) throw new Error(tr("lookup failed"));
  const data = await res.json();
  return typeof data.id === "string" ? data.id : null;
}

export interface Station {
  id: string;
  name: string;
  country: string;
  tags: string;
  quality: string;
  icon: string;
}

export interface Show {
  id: string;
  title: string;
  author: string;
  artwork: string;
}

export interface Episode {
  guid: string;
  title: string;
  date: string | null;
  duration: number;
  description: string;
}

export const stationTrack = (s: Station): Track => ({
  id: `radio-${s.id}`,
  title: s.name,
  artist: [s.country, s.tags].filter(Boolean).join(" · ") || tr("Live radio"),
  coverUrl: s.icon || "/icon-512.png",
  audioUrl: `/api/discover/radio/play?id=${encodeURIComponent(s.id)}`,
  source: "radio",
});

/** A short stable code for an episode's long identifier. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

export const episodeTrack = (show: Show, e: Episode): Track => {
  const id = `pod-${show.id}-${hash(e.guid)}`;
  return {
    id,
    title: e.title,
    artist: show.title,
    coverUrl: show.artwork,
    // "as": its name among the downloads, so a saved copy is found.
    audioUrl: `/api/discover/podcast/play?id=${show.id}&guid=${encodeURIComponent(e.guid)}&as=${id}`,
    duration: e.duration || undefined,
    source: "podcast",
  };
};

/** Where you stopped in each episode. Kept apart from the library. */
const KEY = scoped("monkey-podcast-progress");

export function loadProgress(): Record<string, number> {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/** -1 marks an episode as finished. */
export function saveProgress(id: string, position: number) {
  try {
    const all = loadProgress();
    delete all[id];
    all[id] = position;
    // Keep the most recent few hundred.
    const entries = Object.entries(all).slice(-300);
    window.localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // storage full: only the position is lost
  }
}
