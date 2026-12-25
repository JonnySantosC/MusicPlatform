import { tr } from "./i18n";
import { artistKey, artistName } from "./store/blocking";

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

  // One artist however a video spells them: "Adele", "adele", "Adele - Topic".
  const artistPlays = new Map<string, { name: string; count: number }>();
  for (const entry of Object.values(playCounts)) {
    if (!entry?.artist) continue;
    const key = artistKey(entry.artist);
    const found = artistPlays.get(key) ?? { name: artistName(entry.artist), count: 0 };
    found.count += entry.count || 1;
    artistPlays.set(key, found);
  }
  const topArtists = [...artistPlays.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 2)
    .map((a) => a.name);
  const liked = [...new Map(favoriteArtists.map((a) => [artistKey(a), artistName(a)])).values()];

  const pool = topArtists.length >= 1 ? topArtists : liked.slice(0, 2);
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
