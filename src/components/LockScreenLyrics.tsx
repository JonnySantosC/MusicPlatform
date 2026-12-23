// Follows the song's words for the lock screen. Draws nothing.

import { useEffect } from "react";
import { useActiveLyric, useLyrics } from "../lyrics";
import { setLyricLine } from "../nowShowing";
import { usePlayerStore } from "../store/player";

export function LockScreenLyrics() {
  const track = usePlayerStore((s) => (s.lockLyrics ? (s.tracks[s.currentIndex] ?? null) : null));
  const playing = usePlayerStore((s) => s.isPlaying);
  const lyrics = useLyrics(track);
  const active = useActiveLyric(lyrics, track?.id ?? "");
  const text = playing && active >= 0 ? (lyrics.lines[active]?.text ?? "") : "";

  useEffect(() => setLyricLine(text), [text]);
  useEffect(() => () => setLyricLine(""), []);
  return null;
}
