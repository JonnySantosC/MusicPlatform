// Where the parts of a long video or a podcast episode begin. The Android app
// reads them the same way (server/Chapters.kt).

const MOST = 300;

/** Only usable ones, in order, each moment once. */
export function tidyChapters(list) {
  const seen = new Set();
  return list
    .map((c) => ({ time: Number(c?.time), title: String(c?.title ?? "").replace(/\s+/g, " ").trim().slice(0, 200) }))
    .filter((c) => Number.isFinite(c.time) && c.time >= 0 && c.title)
    .sort((a, b) => a.time - b.time)
    .filter((c) => !seen.has(Math.floor(c.time)) && seen.add(Math.floor(c.time)))
    .slice(0, MOST);
}

/** As yt-dlp prints them with --print "%(.{chapters})j". One part alone is no use. */
export function videoChapters(printed) {
  const list = tidyChapters((printed?.chapters ?? []).map((c) => ({ time: c?.start_time, title: c?.title })));
  return list.length > 1 ? list : [];
}

/** "1:02:03.5", "62:03" or "3723" in seconds, or NaN. */
function clock(value) {
  const parts = String(value ?? "").trim().split(":").map(Number);
  if (parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return NaN;
  return parts.reduce((total, part) => total * 60 + part, 0);
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—" };
const entity = (whole, name) => {
  if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? whole;
  const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
};

/** Show notes as plain text with their lines kept. */
export function textLines(html) {
  return String(html ?? "")
    .slice(0, 50_000)
    .replace(/<\s*(?:br|\/p|\/li|\/div|\/h\d|\/tr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&(#\d+|#x[\da-f]+|amp|lt|gt|quot|apos|nbsp|ndash|mdash);/gi, entity);
}

const STAMP = String.raw`((?:\d{1,2}:)?\d{1,3}:[0-5]\d)`;
// "0:00 Intro", "[12:34] - Topic", "(1:02:03) Topic"
const BEFORE = new RegExp(String.raw`^[\[(]?${STAMP}[\])]?(?:\s*[-–—:|.]\s*|\s+)(.+)$`);
// "Topic (12:34)", "Topic - 12:34"
const AFTER = new RegExp(String.raw`^(.+?)\s*(?:\s[-–—|]\s*|[\[(])${STAMP}[\])]?$`);

/**
 * Times written in a description, one to a line. The longest run of rising
 * times is taken, so a time of day elsewhere does not spoil the list.
 */
export function writtenChapters(text) {
  let best = [];
  let run = [];
  for (const raw of String(text).split("\n")) {
    const line = raw.replace(/^[\s\-–—•*·▶►→]+/, "").trim();
    const first = BEFORE.exec(line);
    const last = first ? null : AFTER.exec(line);
    const stamp = first?.[1] ?? last?.[2];
    if (!stamp) continue;
    const title = String(first?.[2] ?? last?.[1]).replace(/^[\s\-–—:|.]+|[\s\-–—:|]+$/g, "");
    const time = clock(stamp);
    if (run.length && time <= run.at(-1).time) run = [];
    run.push({ time, title });
    if (run.length > best.length) best = run;
  }
  return best.length >= 3 && best[0].time <= 600 ? tidyChapters(best) : [];
}

/** Podlove "simple chapters", written into the feed itself. */
export function listedChapters(item) {
  const list = [].concat(item?.["psc:chapters"]?.["psc:chapter"] ?? []);
  return tidyChapters(list.map((c) => ({ time: clock(c?.["@start"]), title: c?.["@title"] })));
}

/** A podcast:chapters file (Podcasting 2.0). */
export function fileChapters(data) {
  const list = Array.isArray(data?.chapters) ? data.chapters : [];
  return tidyChapters(list.filter((c) => c?.toc !== false).map((c) => ({ time: c?.startTime, title: c?.title })));
}
