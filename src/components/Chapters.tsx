// The chapter being heard, under the song's name in full screen. Press it for
// the list, and press a chapter to go there.
import { useEffect, useRef, useState } from "react";
import { ListOrdered } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { chapterAt, useChapters, type Chapter } from "../chapters";
import { formatTime } from "../utils/time";
import { Modal } from "./Modal";
import { tr } from "../i18n";

export function ChapterPill({ track }: { track: Track }) {
  const chapters = useChapters(track);
  const current = usePlayerStore((s) => chapterAt(chapters, s.progress));
  const [open, setOpen] = useState(false);
  if (!chapters.length) return null;
  const name = chapters[current]?.title;
  return (
    <>
      <button type="button" className="btn-glass chapter-pill" aria-haspopup="dialog" title={tr("Chapters")} onClick={() => setOpen(true)}>
        <ListOrdered size={14} />
        <span className="ellipsis">{name ?? tr("Chapters")}</span>
        {name && <span className="chapter-count">{tr("{n} of {total}", { n: current + 1, total: chapters.length })}</span>}
      </button>
      {open && <ChapterList chapters={chapters} current={current} onClose={() => setOpen(false)} />}
    </>
  );
}

function ChapterList({ chapters, current, onClose }: { chapters: Chapter[]; current: number; onClose: () => void }) {
  const playing = useRef<HTMLButtonElement>(null);
  // The one being heard is in view, however far down the list it is.
  // Braces matter: newer browsers return a promise here, which React would take
  // for the effect's tidying up and fail on.
  useEffect(() => {
    playing.current?.scrollIntoView({ block: "nearest" });
  }, []);

  const go = (chapter: Chapter) => {
    void audioEngine.unlock();
    audioEngine.seek(chapter.time);
    usePlayerStore.getState().setIsPlaying(true);
    onClose();
  };

  return (
    <Modal title={tr("Chapters")} icon={<ListOrdered size={16} />} onClose={onClose}>
      <div className="chapter-list">
        {chapters.map((chapter, i) => (
          <button
            key={chapter.time}
            ref={i === current ? playing : undefined}
            type="button"
            className={`btn-glass song-row name-row ${i === current ? "song-row-playing" : ""}`}
            aria-current={i === current ? "true" : undefined}
            onClick={() => go(chapter)}
          >
            <span className="chapter-time">{formatTime(chapter.time)}</span>
            <span className="chapter-name">{chapter.title}</span>
          </button>
        ))}
      </div>
    </Modal>
  );
}
