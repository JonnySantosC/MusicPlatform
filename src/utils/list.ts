export function shuffled<T>(list: T[]): T[] {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** "1 hr 12 min", or "" when no lengths are known. */
export function totalTime(tracks: { duration?: number }[]) {
  const minutes = Math.round(tracks.reduce((sum, t) => sum + (t.duration ?? 0), 0) / 60);
  if (!minutes) return "";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60} min`;
}

export type SongSort = "custom" | "title" | "artist" | "duration";

/** The songs matching what was typed, in the chosen order. */
export function arrange<T extends { title: string; artist: string; duration?: number }>(songs: T[], query: string, sort: SongSort) {
  const q = query.trim().toLowerCase();
  const found = q ? songs.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(q)) : songs;
  if (sort === "custom") return found;
  return [...found].sort((a, b) =>
    sort === "duration" ? (a.duration ?? 0) - (b.duration ?? 0) : a[sort].localeCompare(b[sort])
  );
}
