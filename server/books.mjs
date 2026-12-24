// Free audiobooks: LibriVox's public-domain recordings, as kept by the
// Internet Archive. No key needed.
import { createTtlCache } from "./limit.mjs";

const ARCHIVE = "https://archive.org";
const HEADERS = { "User-Agent": "MonkeyMusic/1.0" };
export const BOOK_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const LANGUAGES = { en: "(eng OR English)", es: "(spa OR Spanish)" };

const one = (value) => String((Array.isArray(value) ? value[0] : value) ?? "").trim();
const art = (id) => `${ARCHIVE}/services/img/${id}`;
const plain = (value, max) => one(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** "65:06" or "3906.74" become seconds. */
export function length(value) {
  const parts = String(value ?? "").split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  return Math.round(parts.reduce((total, part) => total * 60 + part, 0));
}

/** The address of a search. Words only: nothing that means something to the search engine. */
export function searchAddress(q, language) {
  const words = String(q ?? "").replace(/[^\p{L}\p{N}' ]+/gu, " ").replace(/\b(AND|OR|NOT)\b/g, " ").trim().slice(0, 80);
  let query = "collection:librivoxaudio";
  if (words) query += ` AND (title:(${words}) OR creator:(${words}))`;
  if (LANGUAGES[language]) query += ` AND language:${LANGUAGES[language]}`;
  const fields = ["identifier", "title", "creator", "runtime"].map((f) => `fl[]=${f}`).join("&");
  return `${ARCHIVE}/advancedsearch.php?q=${encodeURIComponent(query)}&${fields}&sort[]=downloads+desc&rows=40&output=json`;
}

/** One file per chapter: the small one where there is one, as speech needs no more. */
export function chaptersFrom(files) {
  for (const format of ["64Kbps MP3", "VBR MP3", "128Kbps MP3"]) {
    const found = (files ?? []).filter((f) => f.format === format && typeof f.name === "string");
    if (!found.length) continue;
    return found
      .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }))
      .slice(0, 400)
      .map((f) => ({ file: f.name, title: plain(f.title, 200) || f.name, duration: length(f.length) }));
  }
  return [];
}

export function createBooks({ fetchImpl = (...a) => fetch(...a) } = {}) {
  const cache = createTtlCache({ ttlMs: 30 * 60 * 1000, max: 200 });

  async function json(url) {
    const res = await fetchImpl(url, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
    if (!res.ok) throw new Error(`archive.org ${res.status}`);
    return res.json();
  }

  const search = (q, language) => {
    const address = searchAddress(q, language);
    return cache(address, async () => {
      const docs = (await json(address)).response?.docs ?? [];
      return docs
        .filter((d) => BOOK_ID.test(String(d.identifier)))
        .map((d) => ({
          id: d.identifier,
          title: plain(d.title, 200) || d.identifier,
          author: plain(d.creator, 120) || "Unknown author",
          runtime: one(d.runtime).slice(0, 20),
          artwork: art(d.identifier),
        }));
    });
  };

  const book = (id) =>
    cache(`book:${id}`, async () => {
      const data = await json(`${ARCHIVE}/metadata/${id}`);
      const chapters = chaptersFrom(data.files);
      if (!chapters.length || ![].concat(data.metadata?.collection ?? []).includes("librivoxaudio")) {
        throw new Error("Not an audiobook");
      }
      return {
        id,
        title: plain(data.metadata.title, 200) || id,
        author: plain(data.metadata.creator, 120) || "Unknown author",
        description: plain(data.metadata.description, 600),
        artwork: art(id),
        chapters,
      };
    });

  /** Where a chapter is fetched from, or null when the book has no such file. */
  async function address(id, file) {
    const found = (await book(id)).chapters.some((c) => c.file === file);
    return found ? `${ARCHIVE}/download/${id}/${file.split("/").map(encodeURIComponent).join("/")}` : null;
  }

  return { search, book, address };
}
