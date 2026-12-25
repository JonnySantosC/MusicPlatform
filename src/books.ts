// Audiobooks: how a chapter becomes something the player can play, and which
// books you are part way through.
import type { Track } from "./store/player";
import { scoped } from "./profiles";

export interface Book {
  id: string;
  title: string;
  author: string;
  artwork: string;
  runtime?: string;
}

export interface Chapter {
  file: string;
  title: string;
  duration: number;
}

export interface OpenBook {
  id: string;
  title: string;
  /** Title of the chapter you were on. */
  chapter: string;
}

/** A short stable code for a file's long name. */
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

// Chapters play like podcast episodes: each keeps its own place, and none of
// them count towards your music statistics.
export function chapterTrack(book: Book, c: Chapter): Track {
  const id = `book-${hash(`${book.id}/${c.file}`)}`;
  return {
    id,
    title: c.title,
    artist: book.title,
    coverUrl: book.artwork,
    // "as" is the name a downloaded copy is kept under.
    audioUrl: `/api/discover/book/play?id=${encodeURIComponent(book.id)}&file=${encodeURIComponent(c.file)}&as=${id}`,
    duration: c.duration || undefined,
    source: "podcast",
  };
}

export type FullBook = Book & { description: string; chapters: Chapter[] };

export const bookCover = (id: string) => `https://archive.org/services/img/${id}`;

const KEY = scoped("monkey-books");
const KEPT = scoped("monkey-books-kept");

/** Books whose chapter list is kept, so their page opens with no signal. */
export function keptBooks(): FullBook[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEPT) ?? "[]");
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((b) => typeof b?.id === "string" && typeof b?.title === "string" && Array.isArray(b?.chapters))
      .map((b: FullBook) => ({
        ...b,
        // A chapter with no file would be asked for as a file named "undefined".
        chapters: b.chapters.filter((c) => typeof c?.file === "string" && typeof c?.title === "string"),
      }));
  } catch {
    return [];
  }
}

export function keepBook(book: FullBook) {
  try {
    const next = [book, ...keptBooks().filter((b) => b.id !== book.id)];
    window.localStorage.setItem(KEPT, JSON.stringify(next.slice(0, 30)));
  } catch {
    // storage full: the chapters are still under Downloaded
  }
}

export function openBooks(): OpenBook[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved)
      ? saved.filter((b) => typeof b?.id === "string" && typeof b?.title === "string")
      : [];
  } catch {
    return [];
  }
}

/** Puts a book first among those you are reading. */
export function noteBook(track: Track) {
  if (!track.id.startsWith("book-")) return;
  const id = new URLSearchParams(track.audioUrl.split("?")[1]).get("id");
  if (!id) return;
  const list = openBooks();
  if (list[0]?.id === id && list[0].chapter === track.title) return;
  try {
    const next = [{ id, title: track.artist, chapter: track.title }, ...list.filter((b) => b.id !== id)];
    window.localStorage.setItem(KEY, JSON.stringify(next.slice(0, 30)));
  } catch {
    // storage full: only the shortcut is lost
  }
}

export function forgetBook(id: string) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(openBooks().filter((b) => b.id !== id)));
  } catch {
    // storage full
  }
}
