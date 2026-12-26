// The scrolling lyrics, with their tools in a row of their own underneath so
// nothing sits on top of the words.
import { mayBeVideo } from "../songAudio";
import { useUiStore } from "../store/ui";
import { useEffect, useRef, useState } from "react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { offsetFor, useActiveLyric, type LyricLine, type Lyrics } from "../lyrics";
import { translateLyrics } from "../translate";
import { drawLyricCard } from "../utils/lyricImage";
import { sungFor, wordsLit } from "../lyricWords";
import { saveCanvas } from "../utils/recapImage";
import { artistName } from "../store/blocking";
import { pushToast } from "../utils/toast";
import { formatTime } from "../utils/time";
import { tr } from "../i18n";

export function LyricsPanel({ track, lyrics }: { track: Track; lyrics: Lyrics }) {
  const { lines, timed, trusted, offset, versionId } = lyrics;
  const setOffset = usePlayerStore((s) => s.setLyricOffset);
  const byWord = usePlayerStore((s) => s.wordLyrics);
  const active = useActiveLyric(lyrics, track.id);
  // The next line tapped is the one being sung now.
  const [syncing, setSyncing] = useState(false);
  const tapToSync = timed && (syncing || !trusted);
  // Translations belong to the lyrics they were made from.
  const [translation, setTranslation] = useState<{ of: LyricLine[]; lines: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const translated = translation?.of === lines ? translation.lines : null;
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const child = active < 0 ? undefined : (box.children[active] as HTMLElement | undefined);
    if (!child) return;
    // Move only the lyrics: scrollIntoView would also scroll the whole player.
    const center = () => {
      const outer = box.getBoundingClientRect();
      const line = child.getBoundingClientRect();
      box.scrollTo({ top: box.scrollTop + (line.top - outer.top) - (outer.height - line.height) / 2, behavior: "smooth" });
    };
    center();
    // Once more when the letters have finished changing size: the line before
    // shrinks, and may go from two rows back to one.
    const settled = window.setTimeout(center, 240);
    return () => window.clearTimeout(settled);
  }, [active, translated]);

  // New words start from the top.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [lines]);

  const tap = (line: LyricLine) => {
    // A break has no words to line up, or to jump to.
    if (line.time === null || line.until !== undefined) return;
    if (tapToSync) {
      setOffset(track.id, offsetFor(line.time, usePlayerStore.getState().progress), versionId);
      setSyncing(false);
    } else audioEngine.seek(Math.max(0, line.time - 0.15 - offset));
  };

  const translate = async () => {
    if (translated) return setTranslation(null);
    setTranslating(true);
    try {
      const sent = () => pushToast(tr("This device cannot translate, so MyMemory (a free online service) is doing it."), "info");
      // Breaks have nothing to translate; each answer goes back to its own line.
      const answers = await translateLyrics(lines.flatMap((l) => (l.text ? [l.text] : [])), sent);
      let next = 0;
      setTranslation({ of: lines, lines: lines.map((l) => (l.text ? (answers[next++] ?? "") : "")) });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : tr("Translation failed."), "warn");
    } finally {
      setTranslating(false);
    }
  };

  const share = async () => {
    const words = lines.slice(Math.max(0, active)).filter((l) => l.text).slice(0, 3);
    const card = drawLyricCard(words.map((l) => l.text), track.title, artistName(track.artist));
    const ok = await saveCanvas(card, "monkey-lyrics.png");
    pushToast(ok ? tr("Lyric card saved to your downloads") : tr("Could not make the picture."), ok ? "success" : "warn");
  };

  // One tab stop for the words; the arrows move between lines.
  const jumps = (line: LyricLine | undefined) => line !== undefined && line.time !== null && line.until === undefined;
  const tabStop = jumps(lines[active]) ? active : lines.findIndex(jumps);
  const onLineKey = (e: React.KeyboardEvent<HTMLDivElement>, line: LyricLine) => {
    if (e.key === "Enter" || e.key === " ") tap(line);
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      const all = [...(scrollRef.current?.querySelectorAll<HTMLElement>('[role="button"]') ?? [])];
      all[all.indexOf(e.currentTarget) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else return;
    // Not also play/pause or the volume.
    e.preventDefault();
    e.stopPropagation();
  };

  const note = !timed
    ? tr("These words have no timing, so no line is highlighted.")
    : syncing
      ? tr("Tap the line you are hearing.")
      : !trusted
        ? tr("This timing is for another edit of the song. Tap the line you hear to sync it.")
        : "";

  // Dragging on the words reads them; it does not close the player.
  return (
    <div className="now-playing-lyrics" data-keeps-swipes>
      <div ref={scrollRef} className="lyrics-scroll">
        {lines.map((line, i) =>
          line.until !== undefined ? (
            <Break key={`break-${i}`} line={line} until={line.until} active={i === active} offset={offset} />
          ) : (
          <div
            key={`${line.text}-${i}`}
            className={`lyric-line ${i === active ? "active" : ""} ${line.time !== null ? "seekable" : ""} ${trusted ? "" : "untimed"}`}
            onClick={() => tap(line)}
            {...(line.time === null ? {} : { role: "button", tabIndex: i === tabStop ? 0 : -1, onKeyDown: (e: React.KeyboardEvent<HTMLDivElement>) => onLineKey(e, line) })}
            title={line.time === null ? undefined : tapToSync ? tr("I am hearing this line") : tr("Jump to {value}", { value: formatTime(line.time) })}
          >
            {byWord && i === active && line.time !== null ? <Words lines={lines} at={i} offset={offset} /> : line.text}
            {translated?.[i] && translated[i] !== line.text && <div className="lyric-translation">{translated[i]}</div>}
          </div>
          )
        )}
      </div>

      {note && (
        <p className="lyrics-note" role="status">
          {note}
        </p>
      )}
      <div className="lyrics-timing" role="group" aria-label={tr("Lyrics timing")}>
        {trusted && (
          <>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset - 0.5, versionId)} title={tr("Lyrics are running early: show them later")}>
              {tr("Later")}
            </button>
            <span aria-live="polite">
              {offset === 0 ? tr("Lyrics timing") : tr(offset > 0 ? "{n} s sooner" : "{n} s later", { n: Math.round(Math.abs(offset) * 10) / 10 })}
            </span>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset + 0.5, versionId)} title={tr("Lyrics are running late: show them sooner")}>
              {tr("Sooner")}
            </button>
            <button
              className={`btn-glass ${syncing ? "btn-glass-active" : ""}`}
              aria-pressed={syncing}
              onClick={() => setSyncing(!syncing)}
              title={tr("Line the words up by tapping the line you hear")}
            >
              {tr("Sync")}
            </button>
          </>
        )}
        {offset !== 0 && (
          <button className="btn-glass" onClick={() => setOffset(track.id, 0)}>
            {tr("Reset")}
          </button>
        )}
        {mayBeVideo(track) && (
          <button className="btn-glass" onClick={() => useUiStore.getState().setSongVersionFor(track)} title={tr("Words out of step with the video? Play the song alone")}>
            {tr("Song version")}
          </button>
        )}
        {lyrics.versions > 1 && (
          <button className="btn-glass" onClick={lyrics.nextVersion} title={tr("Showing: {label}. Wrong words? Try the next one.", { label: lyrics.label })}>
            {tr("Version")} {lyrics.version + 1}/{lyrics.versions}
          </button>
        )}
        <button
          className={`btn-glass ${translated ? "btn-glass-active" : ""}`}
          aria-pressed={Boolean(translated)}
          disabled={translating}
          title={tr("Show an English or Spanish translation under each line. If this device cannot translate, the words are sent to MyMemory, a free online service.")}
          onClick={() => void translate()}
        >
          {translating ? tr("Translating...") : tr("Translate")}
        </button>
        <button className="btn-glass" title={tr("Save these lines as a picture")} onClick={() => void share()}>
          {tr("Share")}
        </button>
      </div>
    </div>
  );
}

/** The line being sung, its words lit as it goes. */
function Words({ lines, at, offset }: { lines: LyricLine[]; at: number; offset: number }) {
  const { text, time } = lines[at];
  // Words with the spaces between them, so the line wraps as before.
  const parts = text.split(/(\s+)/);
  const words = parts.filter((part) => part.trim());
  const length = sungFor(lines, at);
  const lit = usePlayerStore((s) => wordsLit(words, s.progress + 0.15 + offset - (time ?? 0), length));
  return (
    <>
      {parts.map((part, i) => {
        if (!part.trim()) return part;
        const nth = parts.slice(0, i).filter((p) => p.trim()).length;
        return (
          <span key={i} className={`lyric-word ${nth < lit ? "lit" : ""}`}>
            {part}
          </span>
        );
      })}
    </>
  );
}

/** Three dots that light up as an instrumental stretch goes by. */
function Break({ line, until, active, offset }: { line: LyricLine; until: number; active: boolean; offset: number }) {
  const lit = usePlayerStore((s) => {
    if (!active || line.time === null) return 0;
    const through = (s.progress + offset - line.time) / (until - line.time);
    return Math.max(1, Math.min(3, Math.floor(through * 3) + 1));
  });
  return (
    <div className={`lyric-line lyric-break ${active ? "active" : ""}`} role="img" aria-label={tr("Instrumental break")}>
      {[1, 2, 3].map((dot) => (
        <span key={dot} className={dot <= lit ? "lit" : ""} />
      ))}
    </div>
  );
}
