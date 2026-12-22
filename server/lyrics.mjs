// Choosing the right lyrics for the song that is actually playing: same title,
// same artist, and the same length, because timing from another edit of a song
// does not line up with the singer.

/** Words in brackets that describe the video, not the song. */
const NOISE = /official|video|audio|lyrics?|letra|visuali[sz]er|remaster|\b4k\b|\bhd\b|\bmv\b|m\/v|color coded|sub(titulado| español)|explicit/i;
/** Words that mean a different recording, with different timing. */
const EDITS = ["remix", "live", "acoustic", "instrumental", "karaoke", "sped up", "slowed", "nightcore", "demo"];
/** Seconds two lengths may differ and still share their timing. */
const SAME_LENGTH = 3;

export function cleanTitle(raw) {
  return String(raw)
    .replace(/[([{【][^)\]}】]*[)\]}】]/g, (group) => (NOISE.test(group) || /\b(feat|ft)\b\.?/i.test(group) ? " " : group))
    .replace(/\s\|.*$/, "")
    .replace(/\s(feat|ft)\.?\s[^-–—([{]*/i, " ")
    .replace(/\s[-–—]\s(official|remaster)[^-–—]*$/i, "")
    .replace(/["“”]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function cleanArtist(raw) {
  return String(raw)
    .replace(/\s*-\s*topic$/i, "")
    .replace(/vevo$/i, "")
    .replace(/\s*\bofficial\b\s*/i, " ")
    .trim();
}

/** Video titles are often "Artist - Song"; channel names often are not the artist. */
export function songFrom(rawArtist, rawTitle) {
  const artist = cleanArtist(rawArtist);
  // K-pop style: Artist 'Song' Official MV
  const quoted = /\bMV\b|M\/V/i.test(rawTitle) && /^(.+?)\s['‘"“「『](.{2,}?)['’"”」』](?=\s|$)/.exec(rawTitle);
  if (quoted) return { artist: quoted[1].replace(/\([^)]*\)/g, "").trim(), title: quoted[2].trim(), channel: artist };
  const title = cleanTitle(rawTitle);
  const split = /^(.+?)\s[-–—]\s(.+)$/.exec(title);
  if (!split || split[2].trim().length < 2) return { artist, title, channel: artist };
  return { artist: split[1].trim(), title: split[2].trim(), channel: artist };
}

export const plain = (s) =>
  String(s ?? "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const bare = (s) => plain(String(s ?? "").replace(/[([{][^)\]}]*[)\]}]/g, " "));
const has = (text, words) => ` ${text} `.includes(` ${words} `);

/** How well a title fits, from 0 (another song) to 3. */
function titleFit(found, wanted) {
  const a = bare(found);
  const b = bare(wanted);
  if (!a || !b) return 0;
  if (a === b) return 3;
  if (Math.min(a.length, b.length) >= 4 && (has(a, b) || has(b, a))) return 1.5;
  const want = new Set(b.split(" "));
  const shared = a.split(" ").filter((w) => want.has(w)).length;
  return shared / Math.max(want.size, a.split(" ").length) >= 0.6 ? 1 : 0;
}

/** Whether any of the listed artists is the one asked for. */
function artistFits(found, song) {
  const wanted = plain(`${song.artist} ${song.channel}`);
  if (!wanted) return false;
  return String(found ?? "")
    .split(/,|&|;|\bfeat\.?|\bft\.?|\band\b| x /i)
    .map(plain)
    .filter(Boolean)
    .some((name) => has(wanted, name) || (name.length >= 5 && wanted.replace(/ /g, "").includes(name.replace(/ /g, ""))));
}

const editsIn = (s) => EDITS.filter((word) => has(plain(s), word));

/** A score for one search result, or null when it is not this song. */
export function rate(found, song, duration) {
  const title = titleFit(found.trackName, song.title);
  if (!title) return null;
  const artist = artistFits(found.artistName, song);
  const known = duration > 5 && found.duration > 0;
  const gap = known ? Math.abs(found.duration - duration) : null;
  // Without the artist, only an equal title of the very same length will do.
  if (!artist && !(title === 3 && gap !== null && gap <= 2)) return null;
  const wanted = editsIn(song.title);
  const got = editsIn(found.trackName);
  const sameEdit = wanted.length === got.length && wanted.every((w) => got.includes(w));
  const exact = Boolean(found.syncedLyrics) && sameEdit && (gap === null || gap <= SAME_LENGTH);
  let score = title + (artist ? 3 : 0) + (found.syncedLyrics ? 1 : 0) - (sameEdit ? 0 : 3);
  if (gap !== null) score += gap <= 2 ? 3 : gap <= SAME_LENGTH ? 2 : gap <= 10 ? 0.5 : 0;
  return { score, exact, gap, artist };
}

/** Seconds into the song when its first words come. */
function firstWords(lrc) {
  const found = /\[(\d+):(\d+(?:\.\d+)?)\][^\S\n]*\S/.exec(lrc ?? "");
  return found ? Number(found[1]) * 60 + Number(found[2]) : null;
}

const close = (a, b, by) => a !== null && b !== null && Math.abs(a - b) <= by;

/** How many results put the first words at about the same moment. */
const agreeing = (list, item) =>
  list.filter((other) => close(other.start, item.start, 1.5) && close(other.found.duration, item.found.duration, SAME_LENGTH)).length;

/**
 * The length and start of the recording most people have, usually the album's.
 */
function usual(list) {
  let best = null;
  for (const item of list) {
    const count = list.filter((other) => close(other.found.duration, item.found.duration, 2)).length;
    if (!best || count > best.count || (count === best.count && agreeing(list, item) > best.agree)) {
      best = { count, agree: agreeing(list, item), duration: item.found.duration, start: item.start };
    }
  }
  return best;
}

/** The best lyrics among search results, and the others the listener can try. */
export function choose(results, song, duration) {
  const rated = [];
  for (const found of results) {
    if (!found || (!found.syncedLyrics && !found.plainLyrics)) continue;
    const rating = rate(found, song, duration);
    if (rating) rated.push({ found, start: firstWords(found.syncedLyrics), ...rating });
  }

  const common = usual(rated.filter((r) => r.start !== null));
  for (const item of rated) {
    // A much longer video whose words start exactly where the album's do has
    // most likely been given the album's timing.
    if (item.exact && common && item.found.duration - common.duration > 45 && close(item.start, common.start, 2)) {
      item.exact = false;
    }
    item.agree = item.start === null ? 0 : agreeing(rated, item);
  }
  rated.sort(
    (a, b) =>
      Number(b.exact) - Number(a.exact) || Number(b.artist) - Number(a.artist) ||
      b.agree - a.agree || b.score - a.score || (a.gap ?? 0) - (b.gap ?? 0)
  );

  const words = (found) => plain((found.plainLyrics || found.syncedLyrics || "").replace(/\[[^\]\n]*\]/g, " "));
  // Offer only versions that really differ: in words, or in when they start.
  const kept = [];
  for (const item of rated) {
    const same = kept.some((k) =>
      item.start === null
        ? words(k.found) === words(item.found)
        : close(k.start, item.start, 1.5) && close(k.found.duration, item.found.duration, 4)
    );
    if (!same) kept.push(item);
    if (kept.length === 4) break;
  }

  const versions = kept.map(({ found, exact }) => ({
    id: String(found.id ?? ""),
    label: `${found.trackName} · ${found.artistName}`,
    duration: Math.round(found.duration || 0),
    exact,
    syncedLyrics: found.syncedLyrics || null,
    plainLyrics: found.plainLyrics || null,
  }));
  const best = versions[0];
  return {
    syncedLyrics: best?.syncedLyrics ?? null,
    plainLyrics: best?.plainLyrics ?? null,
    exact: best?.exact ?? false,
    versions,
  };
}

/** The addresses to ask lrclib, from the most exact to the widest. */
export function lookups(song, duration) {
  const base = "https://lrclib.net/api";
  const enc = encodeURIComponent;
  const { artist, title, channel } = song;
  const list = [];
  if (artist) {
    const length = duration > 5 ? `&duration=${Math.round(duration)}` : "";
    list.push(`${base}/get?artist_name=${enc(artist)}&track_name=${enc(title)}${length}`);
    list.push(`${base}/search?track_name=${enc(title)}&artist_name=${enc(artist)}`);
  }
  list.push(`${base}/search?q=${enc(`${artist} ${title}`.trim())}`);
  if (channel && plain(channel) !== plain(artist)) list.push(`${base}/search?track_name=${enc(title)}&artist_name=${enc(channel)}`);
  return list;
}

/**
 * The caption track to read lyrics from: one the uploader wrote (never the
 * automatic kind), in the language of the video.
 */
export function captionTrack(info) {
  const tracks = Object.entries(info?.subtitles ?? {}).filter(([lang]) => lang !== "live_chat");
  const language = String(info?.language ?? "").split("-")[0];
  const found =
    (language ? tracks.find(([lang]) => lang.split("-")[0] === language) : null) ??
    (language ? null : tracks.find(([lang]) => lang.startsWith("en")) ?? (tracks.length === 1 ? tracks[0] : null));
  const url = found?.[1]?.find((f) => f.ext === "json3")?.url;
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname === "www.youtube.com" ? parsed.href : null;
  } catch {
    return null;
  }
}

const stamp = (ms) => {
  const total = Math.max(0, ms) / 1000;
  const minutes = Math.floor(total / 60);
  return `[${String(minutes).padStart(2, "0")}:${(total - minutes * 60).toFixed(2).padStart(5, "0")}]`;
};

/** YouTube's caption format turned into timed lyrics, or null if too thin. */
export function captionsToLrc(data) {
  const lines = [];
  for (const event of data?.events ?? []) {
    const text = (event.segs ?? [])
      .map((s) => s.utf8 ?? "")
      .join("")
      // Notes like [Music] or (applause), and music note symbols.
      .replace(/\[[^\]]*]|^\s*\([^)]*\)\s*$|[♪♫♬]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (text && Number.isFinite(event.tStartMs)) lines.push(`${stamp(event.tStartMs)} ${text}`);
  }
  return lines.length >= 8 ? lines.join("\n") : null;
}
