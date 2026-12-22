// The scrolling lyrics, with their tools in a row of their own underneath so
// nothing sits on top of the words.
import { useEffect, useRef, useState } from "react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { useActiveLyric, type LyricLine } from "../lyrics";
import { translateLyrics } from "../translate";
import { drawLyricCard } from "../utils/lyricImage";
import { saveCanvas } from "../utils/recapImage";
import { artistName } from "../store/blocking";
import { pushToast } from "../utils/toast";
import { formatTime } from "../utils/time";

export function LyricsPanel({ track, lines }: { track: Track; lines: LyricLine[] }) {
  const offset = usePlayerStore((s) => s.lyricOffsets[track.id] ?? 0);
  const setOffset = usePlayerStore((s) => s.setLyricOffset);
  const active = useActiveLyric(lines, track.id);
  const synced = lines.some((l) => l.time !== null);
  // Translations belong to the lyrics they were made from.
  const [translation, setTranslation] = useState<{ of: LyricLine[]; lines: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const translated = translation?.of === lines ? translation.lines : null;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const child = active < 0 ? undefined : (box.children[active] as HTMLElement | undefined);
    if (!child) {
      box.scrollTop = 0;
      return;
    }
    // Move only the lyrics: scrollIntoView would also scroll the whole player.
    const outer = box.getBoundingClientRect();
    const line = child.getBoundingClientRect();
    box.scrollTo({ top: box.scrollTop + (line.top - outer.top) - (outer.height - line.height) / 2, behavior: "smooth" });
  }, [active, lines, translated]);

  const translate = async () => {
    if (translated) return setTranslation(null);
    setTranslating(true);
    try {
      setTranslation({ of: lines, lines: await translateLyrics(lines.map((l) => l.text)) });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Translation failed.", "warn");
    } finally {
      setTranslating(false);
    }
  };

  const share = async () => {
    const from = Math.max(0, active);
    const card = drawLyricCard(lines.slice(from, from + 3).map((l) => l.text), track.title, artistName(track.artist));
    const ok = await saveCanvas(card, "aura-lyrics.png");
    pushToast(ok ? "Lyric card saved to your downloads" : "Could not make the picture.", ok ? "success" : "warn");
  };

  return (
    <div className="now-playing-lyrics">
      <div ref={scrollRef} className="lyrics-scroll">
        {lines.map((line, i) => (
          <div
            key={`${line.text}-${i}`}
            className={`lyric-line ${i === active ? "active" : ""} ${line.time !== null ? "seekable" : ""}`}
            onClick={() => {
              if (line.time !== null) audioEngine.seek(Math.max(0, line.time - 0.15 - offset));
            }}
            title={line.time !== null ? `Jump to ${formatTime(line.time)}` : undefined}
          >
            {line.text}
            {translated?.[i] && translated[i] !== line.text && <div className="lyric-translation">{translated[i]}</div>}
          </div>
        ))}
      </div>

      <div className="lyrics-timing" role="group" aria-label="Lyrics timing">
        {synced && (
          <>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset - 0.5)} title="Lyrics are running early: show them later">
              Later
            </button>
            <span aria-live="polite">
              {offset === 0 ? "Lyrics timing" : `${Math.abs(offset)} s ${offset > 0 ? "sooner" : "later"}`}
            </span>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset + 0.5)} title="Lyrics are running late: show them sooner">
              Sooner
            </button>
            {offset !== 0 && (
              <button className="btn-glass" onClick={() => setOffset(track.id, 0)}>
                Reset
              </button>
            )}
          </>
        )}
        <button
          className={`btn-glass ${translated ? "btn-glass-active" : ""}`}
          aria-pressed={Boolean(translated)}
          disabled={translating}
          title="Show a translation under each line"
          onClick={() => void translate()}
        >
          {translating ? "Translating..." : "Translate"}
        </button>
        <button className="btn-glass" title="Save these lines as a picture" onClick={() => void share()}>
          Share
        </button>
      </div>
    </div>
  );
}
