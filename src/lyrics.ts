// Loading lyrics and working out which line is being sung.
import { useEffect, useState } from "react";
import { usePlayerStore, type Track } from "./store/player";

export interface LyricLine {
  time: number | null;
  text: string;
}

const NONE: LyricLine[] = [];

/** Reads timed ("[01:02.50] words") or plain lyrics. */
export function parseLyrics(raw: string): LyricLine[] {
  const out: LyricLine[] = [];
  const stamp = /\[(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

  for (const rawLine of raw.split(/\r?\n/)) {
    const matches = [...rawLine.matchAll(stamp)];
    const text = rawLine.replace(stamp, "").trim();
    if (!text) continue;
    if (!matches.length) out.push({ time: null, text });
    for (const m of matches) {
      const fraction = Number(`0.${(m[3] || "0").padEnd(3, "0")}`);
      out.push({ time: Number(m[1]) * 60 + Number(m[2]) + fraction, text });
    }
  }

  return out.sort((a, b) => {
    if (a.time === null) return b.time === null ? 0 : 1;
    return b.time === null ? -1 : a.time - b.time;
  });
}

/** The line to highlight, or -1 before the singing starts. */
export function lyricIndexAt(lines: LyricLine[], progress: number, duration: number, offset = 0): number {
  if (!lines.length || progress <= 0.25) return -1;

  if (lines.some((l) => l.time !== null)) {
    // Slightly ahead, so a line lights up as the singer starts it.
    const now = progress + 0.15 + offset;
    let index = -1;
    for (let i = 0; i < lines.length; i++) {
      const time = lines[i].time;
      if (time === null) continue;
      if (time > now) break;
      index = i;
    }
    return index;
  }

  if (duration <= 0) return -1;
  // Plain lyrics are spread over the song, leaving room for intro and outro.
  const intro = Math.min(Math.max(duration * 0.08, 6), 20, duration * 0.25);
  const outro = Math.min(duration * 0.08, 12);
  if (progress < intro) return 0;
  const share = Math.max(0, Math.min(1, (progress - intro) / Math.max(1, duration - intro - outro)));
  return Math.min(lines.length - 1, Math.floor(share * lines.length));
}

/** The lyrics of a song: empty while loading or when there are none. */
export function useLyrics(track: Track | null): LyricLine[] {
  const id = track?.id ?? "";
  const title = track?.title ?? "";
  const artist = track?.artist ?? "";
  const inline = (track as unknown as { lyrics?: string } | null)?.lyrics;
  const [loaded, setLoaded] = useState<{ id: string; lines: LyricLine[] }>({ id: "", lines: NONE });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    const show = (raw: unknown) => {
      if (cancelled || typeof raw !== "string" || !raw.trim()) return false;
      const lines = parseLyrics(raw);
      if (lines.length) setLoaded({ id, lines });
      return lines.length > 0;
    };
    void Promise.resolve().then(() => {
      if (show(inline)) return;
      return fetch(`/api/lyrics?${new URLSearchParams({ title, artist })}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data) show(data.syncedLyrics || data.lyrics || data.plainLyrics || data.text || "");
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
  }, [id, title, artist, inline]);

  return loaded.id === id ? loaded.lines : NONE;
}

/** Re-renders only when the highlighted line changes, not on every tick. */
export function useActiveLyric(lines: LyricLine[], trackId: string): number {
  return usePlayerStore((s) => lyricIndexAt(lines, s.progress, s.duration, s.lyricOffsets[trackId] ?? 0));
}
