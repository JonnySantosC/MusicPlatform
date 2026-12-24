import { tr } from "./i18n";

const QUICK_MIXES = [
  { label: tr("Synthwave"), seed: "synthwave retrowave mix" },
  { label: tr("Lo-Fi Study"), seed: "lofi hip hop chill beats" },
  { label: tr("Electronic"), seed: "electronic dance music mix" },
  { label: tr("Jazz Cafe"), seed: "smooth jazz cafe music" },
];

/**
 * Deterministic "Made For You" daily mixes. The picks rotate every day
 * (dayIndex seed) and the first two slots are personalized from your
 * most-played artists, like Apple Music's auto-generated stations.
 */
export function getDailyMixes(playCounts: Record<string, { artist: string; count: number }>, favoriteArtists: string[]): Array<{ label: string; seed: string }> {
  // Your own midnight, not London's.
  const dayIndex = Math.floor((Date.now() - new Date().getTimezoneOffset() * 60_000) / 86_400_000);

  const artistPlays = new Map<string, number>();
  for (const entry of Object.values(playCounts)) {
    if (!entry?.artist) continue;
    artistPlays.set(entry.artist, (artistPlays.get(entry.artist) ?? 0) + (entry.count || 1));
  }
  const topArtists = [...artistPlays.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name)
    .slice(0, 2);

  const pool = topArtists.length >= 1 ? topArtists : favoriteArtists.slice(0, 2);
  const artistMixes = pool.map((artist) => ({
    label: tr("More {artist}", { artist }),
    seed: `${artist} mix`,
  }));

  const genres = QUICK_MIXES;
  const genreMixes = [0, 1, 2].map(
    (offset) => genres[(dayIndex + offset) % genres.length]
  );

  return [...artistMixes, ...genreMixes].slice(0, 4);
}
