// Free audiobooks: find one, pick a chapter, carry on where you stopped.
import { useState } from "react";
import { ChevronLeft, Play, Search, X } from "lucide-react";
import { useLoad } from "../useLoad";
import { useUiStore } from "../store/ui";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { loadProgress } from "../discover";
import { bookCover, chapterTrack, forgetBook, openBooks, type Book, type Chapter } from "../books";
import { LoadState } from "./LoadState";

const LANGUAGES: [string, string][] = [["", "Any language"], ["en", "English"], ["es", "Español"]];

const open = (id: string | null) => useUiStore.getState().openDiscover("books", id);

function BookGrid({ books }: { books: Book[] }) {
  return (
    <div className="album-grid">
      {books.map((book) => (
        <button key={book.id} className="btn-glass album-card" onClick={() => open(book.id)}>
          <img src={book.artwork} alt="" loading="lazy" />
          <span className="ellipsis" style={{ fontWeight: 700 }}>{book.title}</span>
          <span className="ellipsis" style={{ fontSize: "0.74rem", opacity: 0.7 }}>
            {[book.author, book.runtime].filter(Boolean).join(" · ")}
          </span>
        </button>
      ))}
    </div>
  );
}

export function Books() {
  const bookId = useUiStore((s) => s.showId);
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [language, setLanguage] = useState(() => (navigator.language.startsWith("es") ? "es" : ""));
  const [mine, setMine] = useState(openBooks);
  const result = useLoad<{ books: Book[] }>(
    bookId ? null : `/api/discover/books?q=${encodeURIComponent(q)}&language=${language}`
  );
  if (bookId) return <OneBook key={bookId} id={bookId} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <p style={{ opacity: 0.7, fontSize: "0.82rem" }}>
        Free public-domain books read by volunteers (LibriVox, from the Internet Archive).
      </p>
      <form
        style={{ display: "flex", gap: "8px" }}
        onSubmit={(e) => {
          e.preventDefault();
          setQ(text.trim());
        }}
      >
        <input
          className="text-input"
          style={{ flex: 1, minWidth: 0 }}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search by title or author"
          aria-label="Search audiobooks"
        />
        <button type="submit" className="btn-glass pill">
          <Search size={14} /> Search
        </button>
      </form>
      <div className="pill-row" role="group" aria-label="Language">
        {LANGUAGES.map(([id, name]) => (
          <button
            key={id}
            className={`btn-glass pill ${language === id ? "btn-glass-active" : ""}`}
            aria-pressed={language === id}
            onClick={() => setLanguage(id)}
          >
            {name}
          </button>
        ))}
      </div>

      {!q && mine.length > 0 && (
        <section aria-label="Continue listening">
          <h2 className="section-title">Continue listening</h2>
          <ul className="song-list">
            {mine.slice(0, 6).map((book) => (
              <li key={book.id} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <button className="btn-glass song-row name-row" style={{ flex: 1, minWidth: 0 }} onClick={() => open(book.id)}>
                  <img src={bookCover(book.id)} alt="" loading="lazy" className="row-cover" />
                  <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{book.title}</span>
                    <span className="ellipsis" style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>{book.chapter}</span>
                  </span>
                </button>
                <button
                  className="btn-glass pill"
                  aria-label={`Remove ${book.title} from Continue listening`}
                  onClick={() => {
                    forgetBook(book.id);
                    setMine(openBooks());
                  }}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <h2 className="section-title">{q ? "Results" : "Popular"}</h2>
      <LoadState result={result} />
      {result.data &&
        (result.data.books.length ? <BookGrid books={result.data.books} /> : <div className="glass-panel notice">No books found.</div>)}
    </div>
  );
}

function OneBook({ id }: { id: string }) {
  const result = useLoad<Book & { description: string; chapters: Chapter[] }>(`/api/discover/book?id=${encodeURIComponent(id)}`);
  // Positions change while a chapter plays; only then is the list refreshed.
  usePlayerStore((s) => (s.tracks[s.currentIndex]?.source === "podcast" ? Math.floor(s.progress / 15) : 0));
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const progress = loadProgress();
  const book = result.data;
  const chapters = book?.chapters.map((c) => chapterTrack(book, c)) ?? [];
  const last = openBooks().find((b) => b.id === id)?.chapter;
  const resume = Math.max(0, chapters.findIndex((t) => t.title === last));

  function play(start: number) {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(chapters, start);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <button className="btn-glass pill" style={{ alignSelf: "flex-start" }} onClick={() => open(null)}>
        <ChevronLeft size={14} /> All books
      </button>
      <LoadState result={result} />
      {book && (
        <>
          <header className="glass-panel view-header">
            <div className="cover-collage">
              <img src={book.artwork} alt="" />
            </div>
            <div style={{ flex: 1, minWidth: "200px" }}>
              <div className="eyebrow">Audiobook</div>
              <h2 style={{ fontSize: "1.4rem" }}>{book.title}</h2>
              <div style={{ fontSize: "0.82rem", opacity: 0.75 }}>{book.author}</div>
              <p style={{ fontSize: "0.8rem", opacity: 0.65, marginTop: "6px" }}>{book.description.slice(0, 240)}</p>
            </div>
            <button className="pill pill-primary" onClick={() => play(resume)}>
              <Play size={15} fill="#0a0a0f" /> {last ? "Continue" : "Start"}
            </button>
          </header>
          <ul className="song-list">
            {chapters.map((track, i) => {
              const at = progress[track.id] ?? 0;
              const minutes = Math.round((track.duration ?? 0) / 60);
              const state =
                at < 0 ? "Played"
                : at > 5 && track.duration ? `${Math.max(1, Math.round((track.duration - at) / 60))} min left`
                : minutes ? `${minutes} min` : "";
              return (
                <li key={track.id}>
                  <button
                    className={`btn-glass song-row name-row ${playing === track.id ? "song-row-playing" : ""}`}
                    style={{ opacity: at < 0 ? 0.55 : 1 }}
                    onClick={() => play(i)}
                  >
                    <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                      <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{track.title}</span>
                      <span style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>{state}</span>
                    </span>
                    <Play size={15} />
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
