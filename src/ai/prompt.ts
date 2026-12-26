// Turns a sentence such as "chill 90s hip hop for studying" into search
// queries. Runs entirely in the app: no account and no AI service.

const MOODS = [
  "chill", "relaxing", "calm", "happy", "sad", "melancholy", "romantic", "angry", "energetic",
  "upbeat", "dreamy", "dark", "nostalgic", "feel good", "sleepy", "focus", "epic", "mellow",
];
const ACTIVITIES = [
  "study", "studying", "workout", "gym", "running", "party", "sleep", "sleeping", "driving",
  "road trip", "cooking", "cleaning", "gaming", "work", "dinner", "wedding", "beach", "morning",
  "night", "rainy day", "summer", "christmas", "meditation", "yoga",
];
const GENRES = [
  "hip hop", "r&b", "rock", "pop", "jazz", "blues", "country", "reggaeton", "reggae", "latin",
  "salsa", "bachata", "cumbia", "merengue", "house", "techno", "trance", "edm", "electronic",
  "lofi", "lo-fi", "classical", "metal", "punk", "indie", "folk", "soul", "funk", "disco",
  "gospel", "k-pop", "kpop", "afrobeats", "synthwave", "ambient", "piano", "acoustic",
  "regional mexicano", "corridos", "trap", "drill", "soundtrack",
];

export interface ParsedPrompt {
  queries: string[];
  /** Words or names to keep out. */
  exclude: string[];
  count: number;
}

const has = (text: string, word: string) =>
  new RegExp(`(^|[^\\p{L}])${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\p{L}])`, "u").test(text);

export function parsePrompt(prompt: string, favouriteArtists: string[] = []): ParsedPrompt {
  // "hip-hop" and "hip hop" are one genre.
  const whole = prompt.toLowerCase().trim().slice(0, 300).replace(/hip-hop/g, "hip hop");
  let text = whole;

  const exclude: string[] = [];
  // After "by" or "like", "no" is part of a name: "songs by No Doubt".
  text = text.replace(/(?<!\b(?:by|like|similar to) )\b(?:no|without|except)\s+([\p{L}\d&' -]+?)(?=,|\.|;|$| but | and )/gu, (_, what) => {
    exclude.push(what.trim());
    return " ";
  });

  const countMatch = /\b(\d{1,2})\s*(songs|tracks)\b/.exec(text);
  const count = countMatch ? Math.min(50, Math.max(5, Number(countMatch[1]))) : 20;
  if (countMatch) text = text.replace(countMatch[0], " ");

  const artists: string[] = [];
  text = text.replace(/\b(?:like|by|similar to)\s+([^,.;]+?)(?=,|\.|;|$| for | with )/g, (_, names) => {
    artists.push(...names.split(/\s+and\s+|\s*&\s*|\s*\+\s*/).map((n: string) => n.trim()).filter(Boolean));
    return " ";
  });

  const decade = /\b(?:(19|20)?(\d0))'?s\b/.exec(text);
  const era = decade ? `${decade[1] ?? (Number(decade[2]) <= 20 ? "20" : "19")}${decade[2]}s` : "";

  const genres = GENRES.filter((g) => has(text, g)).filter((g, _, all) => !all.some((o) => o !== g && o.includes(g)));
  const moods = MOODS.filter((m) => has(text, m));
  const activities = ACTIVITIES.filter((a) => has(text, a));
  if (/my (taste|favou?rites)|for me/.test(text)) artists.push(...favouriteArtists.slice(0, 3));

  const queries: string[] = artists.slice(0, 4).map((a) => `${a} songs`);
  const style = [moods[0], era, genres[0]].filter(Boolean).join(" ");
  if (style) queries.push(`${style} songs`);
  for (const genre of genres.slice(1, 3)) queries.push([era, genre, "hits"].filter(Boolean).join(" "));
  for (const activity of activities.slice(0, 2)) {
    queries.push([genres[0], activity, "music"].filter(Boolean).join(" "));
  }
  // Nothing recognised: search for the words themselves.
  const rest = text.replace(/\b(songs?|music|playlist|some|me|a|an|the|for|of|make|give|with)\b/g, " ").replace(/\s+/g, " ").trim();
  if (!queries.length && rest) queries.push(`${rest} songs`, rest);
  // Nothing at all beside what was to be left out: it was a name, "No Doubt".
  if (!queries.length && exclude.length) {
    const name = whole.replace(/\b(songs?|music|playlist|some|me|make|give)\b/g, " ").replace(/\s+/g, " ").trim();
    exclude.length = 0;
    if (name) queries.push(`${name} songs`, name);
  }
  return { queries: [...new Set(queries)].slice(0, 6), exclude, count };
}
