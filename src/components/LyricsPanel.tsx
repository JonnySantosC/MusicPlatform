// The scrolling lyrics, with their tools in a row of their own underneath so
// nothing sits on top of the words.
import { useEffect, useMemo, useRef, useState } from "react";
import { usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { offsetFor, useActiveLyric, type LyricLine, type Lyrics } from "../lyrics";
import { translateLyrics } from "../translate";
import { needsPronunciation, pronounce } from "../romanize";
import { drawLyricCard } from "../utils/lyricImage";
import { saveCanvas } from "../utils/recapImage";
import { artistName } from "../store/blocking";
import { pushToast } from "../utils/toast";
import { formatTime } from "../utils/time";

export function LyricsPanel({ track, lyrics }: { track: Track; lyrics: Lyrics }) {
  const { lines, timed, trusted, offset, versionId } = lyrics;
  const setOffset = usePlayerStore((s) => s.setLyricOffset);
  const active = useActiveLyric(lyrics, track.id);
  // The next line tapped is the one being sung now.
  const [syncing, setSyncing] = useState(false);
  const tapToSync = timed && (syncing || !trusted);
  // Translations belong to the lyrics they were made from.
  const [translation, setTranslation] = useState<{ of: LyricLine[]; lines: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);
  const translated = translation?.of === lines ? translation.lines : null;
  const [spoken, setSpoken] = useState<{ of: LyricLine[]; lines: string[] } | null>(null);
  const said = spoken?.of === lines ? spoken.lines : null;
  const foreign = useMemo(() => needsPronunciation(lines.map((l) => l.text)), [lines]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const child = active < 0 ? undefined : (box.children[active] as HTMLElement | undefined);
    if (!child) return;
    // Move only the lyrics: scrollIntoView would also scroll the whole player.
    const outer = box.getBoundingClientRect();
    const line = child.getBoundingClientRect();
    box.scrollTo({ top: box.scrollTop + (line.top - outer.top) - (outer.height - line.height) / 2, behavior: "smooth" });
  }, [active, translated, said]);

  // New words start from the top.
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [lines]);

  const tap = (line: LyricLine) => {
    if (line.time === null) return;
    if (tapToSync) {
      setOffset(track.id, offsetFor(line.time, usePlayerStore.getState().progress), versionId);
      setSyncing(false);
    } else audioEngine.seek(Math.max(0, line.time - 0.15 - offset));
  };

  const translate = async () => {
    if (translated) return setTranslation(null);
    setTranslating(true);
    try {
      const sent = () => pushToast("This device cannot translate, so MyMemory (a free online service) is doing it.", "info");
      setTranslation({ of: lines, lines: await translateLyrics(lines.map((l) => l.text), undefined, sent) });
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Translation failed.", "warn");
    } finally {
      setTranslating(false);
    }
  };

  const pronunciation = async () => {
    if (said) return setSpoken(null);
    try {
      setSpoken({ of: lines, lines: await pronounce(lines.map((l) => l.text)) });
    } catch {
      pushToast("Could not work out the pronunciation.", "warn");
    }
  };

  const share = async () => {
    const from = Math.max(0, active);
    const card = drawLyricCard(lines.slice(from, from + 3).map((l) => l.text), track.title, artistName(track.artist));
    const ok = await saveCanvas(card, "aura-lyrics.png");
    pushToast(ok ? "Lyric card saved to your downloads" : "Could not make the picture.", ok ? "success" : "warn");
  };

  const note = !timed
    ? "These words have no timing, so no line is highlighted."
    : syncing
      ? "Tap the line you are hearing."
      : !trusted
        ? "This timing is for another edit of the song. Tap the line you hear to sync it."
        : "";

  return (
    <div className="now-playing-lyrics">
      <div ref={scrollRef} className="lyrics-scroll">
        {lines.map((line, i) => (
          <div
            key={`${line.text}-${i}`}
            className={`lyric-line ${i === active ? "active" : ""} ${line.time !== null ? "seekable" : ""} ${trusted ? "" : "untimed"}`}
            onClick={() => tap(line)}
            title={line.time === null ? undefined : tapToSync ? "I am hearing this line" : `Jump to ${formatTime(line.time)}`}
          >
            {line.text}
            {said?.[i] && <div className="lyric-said">{said[i]}</div>}
            {translated?.[i] && translated[i] !== line.text && <div className="lyric-translation">{translated[i]}</div>}
          </div>
        ))}
      </div>

      {note && (
        <p className="lyrics-note" role="status">
          {note}
        </p>
      )}
      <div className="lyrics-timing" role="group" aria-label="Lyrics timing">
        {trusted && (
          <>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset - 0.5, versionId)} title="Lyrics are running early: show them later">
              Later
            </button>
            <span aria-live="polite">
              {offset === 0 ? "Lyrics timing" : `${Math.round(Math.abs(offset) * 10) / 10} s ${offset > 0 ? "sooner" : "later"}`}
            </span>
            <button className="btn-glass" onClick={() => setOffset(track.id, offset + 0.5, versionId)} title="Lyrics are running late: show them sooner">
              Sooner
            </button>
            <button
              className={`btn-glass ${syncing ? "btn-glass-active" : ""}`}
              aria-pressed={syncing}
              onClick={() => setSyncing(!syncing)}
              title="Line the words up by tapping the line you hear"
            >
              Sync
            </button>
          </>
        )}
        {offset !== 0 && (
          <button className="btn-glass" onClick={() => setOffset(track.id, 0)}>
            Reset
          </button>
        )}
        {lyrics.versions > 1 && (
          <button className="btn-glass" onClick={lyrics.nextVersion} title={`Showing: ${lyrics.label}. Wrong words? Try the next one.`}>
            Version {lyrics.version + 1}/{lyrics.versions}
          </button>
        )}
        {foreign && (
          <button
            className={`btn-glass ${said ? "btn-glass-active" : ""}`}
            aria-pressed={Boolean(said)}
            title="Show how to say each line in Latin letters. Japanese kanji stay as written."
            onClick={() => void pronunciation()}
          >
            Pronounce
          </button>
        )}
        <button
          className={`btn-glass ${translated ? "btn-glass-active" : ""}`}
          aria-pressed={Boolean(translated)}
          disabled={translating}
          title="Show a translation under each line. If this device cannot translate, the words are sent to MyMemory, a free online service."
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
