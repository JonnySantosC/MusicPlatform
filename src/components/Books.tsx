// Free audiobooks: find one, pick a chapter, carry on where you stopped.
import { useState } from "react";
import { CheckCircle2, ChevronLeft, Download, Play, Search, X } from "lucide-react";
import { useLoad } from "../useLoad";
import { useUiStore } from "../store/ui";
import { usePlayerStore } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { loadProgress } from "../discover";
import { bookCover, chapterTrack, forgetBook, keepBook, keptBooks, openBooks, type Book, type FullBook } from "../books";
import { cancelDownloadMany, downloadMany } from "../offline";
import { LoadState } from "./LoadState";
import { language as appLanguage, tr } from "../i18n";
import { putKeyboardAway } from "../utils/keyboard";

const LANGUAGES: [string, string][] = [["en", tr("English")], ["es", "Español"]];

const open = (id: string | null) => useUiStore.getState().openDiscover("books", id);

/** The picture kept on the device with a downloaded chapter, else the online one. */
function coverOf(books: FullBook[], id: string, online: string) {
  const kept = books.find((b) => b.id === id);
  const saved = usePlayerStore.getState().offlineTracks;
  const chapter = kept?.chapters.map((c) => chapterTrack(kept, c).id).find((c) => saved[c]);
  return chapter ? `/api/cover/${chapter}` : online;
}

function BookGrid({ books }: { books: Book[] }) {
  const kept = keptBooks();
  return (
    <div className="album-grid">
      {books.map((book) => (
        <button key={book.id} className="btn-glass album-card" onClick={() => open(book.id)}>
          <img src={coverOf(kept, book.id, book.artwork)} alt="" loading="lazy" />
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
  const [language, setLanguage] = useState<string>(appLanguage);
  const [mine, setMine] = useState(openBooks);
  // Read again on coming back from a book: the one just played is now first.
  const [seen, setSeen] = useState(bookId);
  if (seen !== bookId) {
    setSeen(bookId);
    if (!bookId) setMine(openBooks());
  }
  const saved = usePlayerStore((s) => s.offlineTracks);
  const kept = keptBooks();
  // Books with at least one chapter downloaded.
  const onDevice = kept.filter((b) => b.chapters.some((c) => saved[chapterTrack(b, c).id]));
  const result = useLoad<{ books: Book[] }>(
    bookId ? null : `/api/discover/books?q=${encodeURIComponent(q)}&language=${language}`
  );
  if (bookId) return <OneBook key={bookId} id={bookId} />;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <p style={{ opacity: 0.7, fontSize: "0.82rem" }}>
        {tr("Free public-domain books read by volunteers (LibriVox, from the Internet Archive).")}
      </p>
      <form
        style={{ display: "flex", gap: "8px" }}
        onSubmit={(e) => {
          e.preventDefault();
          putKeyboardAway();
          setQ(text.trim());
        }}
      >
        <input
          className="text-input"
          style={{ flex: 1, minWidth: 0 }}
          value={text}
          enterKeyHint="search"
          onChange={(e) => setText(e.target.value)}
          placeholder={tr("Search by title or author")}
          aria-label={tr("Search audiobooks")}
        />
        <button type="submit" className="btn-glass pill">
          <Search size={14} /> {tr("Search")}
        </button>
      </form>
      <div className="pill-row" role="group" aria-label={tr("Language")}>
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
        <section aria-label={tr("Continue listening")}>
          <h2 className="section-title">{tr("Continue listening")}</h2>
          <ul className="song-list">
            {mine.slice(0, 6).map((book) => (
              <li key={book.id} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <button className="btn-glass song-row name-row" style={{ flex: 1, minWidth: 0 }} onClick={() => open(book.id)}>
                  <img src={coverOf(kept, book.id, bookCover(book.id))} alt="" loading="lazy" className="row-cover" />
                  <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{book.title}</span>
                    <span className="ellipsis" style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>{book.chapter}</span>
                  </span>
                </button>
                <button
                  className="btn-glass pill"
                  aria-label={tr("Remove {title} from Continue listening", { title: book.title })}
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

      {!q && onDevice.length > 0 && (
        <section aria-label={tr("On this device")}>
          <h2 className="section-title">{tr("On this device")}</h2>
          <BookGrid books={onDevice} />
        </section>
      )}

      <h2 className="section-title">{q ? tr("Results") : tr("Popular")}</h2>
      <LoadState result={result} />
      {result.data &&
        (result.data.books.length ? <BookGrid books={result.data.books} /> : <div className="glass-panel notice">{tr("No books found.")}</div>)}
    </div>
  );
}

function OneBook({ id }: { id: string }) {
  const result = useLoad<FullBook>(`/api/discover/book?id=${encodeURIComponent(id)}`);
  const job = useUiStore((s) => (s.downloadJob?.key === `book:${id}` ? s.downloadJob : null));
  const saved = usePlayerStore((s) => s.offlineTracks);
  // Positions change while a chapter plays; only then is the list refreshed.
  usePlayerStore((s) => (s.tracks[s.currentIndex]?.source === "podcast" ? Math.floor(s.progress / 15) : 0));
  const playing = usePlayerStore((s) => s.tracks[s.currentIndex]?.id);
  const progress = loadProgress();
  // Read once for this drawing: each reading goes through every kept chapter.
  const kept = keptBooks();
  // With no signal, the kept copy of the chapter list is used.
  const book = result.data ?? kept.find((b) => b.id === id);
  const chapters =
    book?.chapters.map((c) => {
      const track = chapterTrack(book, c);
      return saved[track.id] ? { ...track, coverUrl: `/api/cover/${track.id}` } : track;
    }) ?? [];
  const last = openBooks().find((b) => b.id === id)?.chapter;
  const resume = Math.max(0, chapters.findIndex((t) => t.title === last));

  function play(start: number) {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(chapters, start);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <button className="btn-glass pill" style={{ alignSelf: "flex-start" }} onClick={() => open(null)}>
        <ChevronLeft size={14} /> {tr("All books")}
      </button>
      {(!book || result.loading) && <LoadState result={result} />}
      {book && (
        <>
          <header className="glass-panel view-header">
            <div className="cover-collage">
              <img src={coverOf(kept, book.id, book.artwork)} alt="" />
            </div>
            <div style={{ flex: 1, minWidth: "200px" }}>
              <div className="eyebrow">{tr("Audiobook")}</div>
              <h2 style={{ fontSize: "1.4rem" }}>{book.title}</h2>
              <div style={{ fontSize: "0.82rem", opacity: 0.75 }}>{book.author}</div>
              <p style={{ fontSize: "0.8rem", opacity: 0.65, marginTop: "6px" }}>{book.description.slice(0, 240)}</p>
            </div>
            <button className="pill pill-primary" onClick={() => play(resume)}>
              <Play size={15} fill="#0a0a0f" /> {last ? tr("Continue") : tr("Start")}
            </button>
            {job ? (
              <button className="btn-glass pill" onClick={cancelDownloadMany}>
                {tr("Downloading {n} of {total} · Stop", { n: job.done + 1, total: job.total })}
              </button>
            ) : chapters.every((t) => saved[t.id]) ? (
              <span className="pill" style={{ display: "inline-flex", gap: "6px", alignItems: "center" }}>
                <CheckCircle2 size={15} /> {tr("Downloaded")}
              </span>
            ) : (
              <button
                className="btn-glass pill"
                onClick={() => {
                  keepBook(book);
                  void downloadMany(`book:${id}`, chapters);
                }}
              >
                <Download size={15} /> {tr("Download book")}
              </button>
            )}
          </header>
          <ul className="song-list">
            {chapters.map((track, i) => {
              const at = progress[track.id] ?? 0;
              const minutes = Math.round((track.duration ?? 0) / 60);
              const state =
                at < 0 ? tr("Played")
                : at > 5 && track.duration ? tr("{n} min left", { n: Math.max(1, Math.round((track.duration - at) / 60)) })
                : minutes ? tr("{n} min", { n: minutes }) : "";
              return (
                <li key={track.id}>
                  <button
                    className={`btn-glass song-row name-row ${playing === track.id ? "song-row-playing" : ""}`}
                    style={{ opacity: at < 0 ? 0.55 : 1 }}
                    onClick={() => play(i)}
                  >
                    <span style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                      <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{track.title}</span>
                      <span style={{ display: "block", fontSize: "0.76rem", opacity: 0.7 }}>
                        {[state, saved[track.id] ? tr("Downloaded") : ""].filter(Boolean).join(" · ")}
                      </span>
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
