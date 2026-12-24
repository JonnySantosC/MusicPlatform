// Reads song lists from other services: the CSV files from Exportify (Spotify)
// and similar tools, M3U playlists, and plain "Artist - Title" lines. Writes
// the same CSV.
import type { SongName } from "./picking";

export const MAX_IMPORT = 200;
/** The most the server reads from a playlist link. */
export const MAX_PLAYLIST_IMPORT = 500;

/** What a file puts between its columns: the commonest of the three in its first line. */
function delimiterOf(text: string) {
  const first = (text.split(/\r?\n/, 1)[0] ?? "").replace(/"[^"]*"/g, "");
  const count = (mark: string) => first.split(mark).length - 1;
  return [",", ";", "\t"].reduce((best, mark) => (count(mark) > count(best) ? mark : best));
}

/** Splits CSV text into rows, respecting quotes. */
export function parseCsv(text: string): string[][] {
  const delimiter = delimiterOf(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') cell += text[++i];
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell || row.length) rows.push([...row, cell]);
  return rows.filter((r) => r.some((v) => v.trim()));
}

const TITLE = ["track name", "title", "song", "name", "track"];
const ARTIST = ["artist name(s)", "artist name", "artist", "artists"];

export function parseSongList(raw: string, limit = MAX_IMPORT): SongName[] {
  const text = raw.replace(/^\ufeff/, "");
  const first = (text.split(/\r?\n/, 1)[0] ?? "").toLowerCase();

  if (/artist/.test(first) && /[,;\t]/.test(first)) {
    const [header, ...rows] = parseCsv(text);
    const names = header.map((h) => h.trim().toLowerCase());
    const title = TITLE.map((n) => names.indexOf(n)).find((i) => i >= 0);
    const artist = ARTIST.map((n) => names.indexOf(n)).find((i) => i >= 0);
    if (title !== undefined && artist !== undefined) {
      // The apostrophe that keeps a spreadsheet from running a name (see toCsv) is not part of it.
      const cell = (value = "") => value.trim().replace(/^'(?=[=+\-@])/, "");
      return rows
        .map((r) => ({ title: cell(r[title]), artist: cell(r[artist]) }))
        .filter((s) => s.title)
        .slice(0, limit);
    }
  }

  const isM3u = first.startsWith("#extm3u");
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => (isM3u ? line.startsWith("#EXTINF") : line && !line.startsWith("#")))
    .map((line) => (isM3u ? line.slice(line.indexOf(",") + 1) : line.replace(/^\d+[.)]\s*/, "")))
    .map((line) => {
      const dash = line.indexOf(" - ");
      return dash > 0
        ? { artist: line.slice(0, dash).trim(), title: line.slice(dash + 3).trim() }
        : { artist: "", title: line.trim() };
    })
    .filter((s) => s.title)
    .slice(0, limit);
}

export function toCsv(songs: { title: string; artist: string }[]) {
  const cell = (value: string) => {
    // A leading =, +, - or @ could run as a formula in a spreadsheet.
    const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return ["Track Name,Artist Name(s)", ...songs.map((s) => `${cell(s.title)},${cell(s.artist)}`)].join("\r\n");
}
