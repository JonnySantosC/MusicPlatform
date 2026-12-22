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
