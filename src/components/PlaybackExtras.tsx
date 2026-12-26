// Speed, bookmark, loop and the lyrics switch. A computer has them under the
// volume in the full-screen player; a phone has them in the FX panel, so the
// words of the song have the room.
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { bookmarkNow } from "../bookmarks";
import { rateOf } from "../speed";
import { LoopButton } from "./LoopButton";
import { tr } from "../i18n";

export function PlaybackExtras() {
  const { track, rate, lyricsOn, setPlaybackRate } = usePlayerStore(
    useShallow((s) => ({
      track: s.tracks[s.currentIndex],
      rate: rateOf(s),
      lyricsOn: s.showLyrics,
      setPlaybackRate: s.setPlaybackRate,
    }))
  );
  // Podcasts and books, like radio, have no words to show.
  const spoken = track?.source === "podcast";
  const pill: React.CSSProperties = { padding: "4px 10px", borderRadius: "999px", fontSize: "0.7rem", fontWeight: 700 };

  return (
    <div className="fs-extras" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", flexWrap: "wrap" }}>
      {[0.75, 1, 1.25, 1.5, 2].map((speed) => (
        <button
          key={speed}
          onClick={() => setPlaybackRate(speed)}
          className={`btn-glass ${rate === speed ? "btn-glass-active" : ""}`}
          aria-label={tr("Playback speed {rate}x", { rate: speed })}
          title={spoken ? tr("Speed, remembered for this show or book") : tr("Playback speed")}
          style={{ ...pill, fontVariantNumeric: "tabular-nums", opacity: rate === speed ? 1 : 0.72 }}
        >
          {speed === 1 ? "1×" : `${speed}×`}
        </button>
      ))}
      {track && track.source !== "radio" && (
        <button onClick={bookmarkNow} className="btn-glass" title={tr("Save this moment (B). You will find it in Library.")} style={pill}>
          {tr("Bookmark")}
        </button>
      )}
      {track && track.source !== "radio" && <LoopButton track={track} />}
      {track && !spoken && track.source !== "radio" && (
        <button
          onClick={() => usePlayerStore.getState().toggleShowLyrics()}
          className={`btn-glass ${lyricsOn ? "btn-glass-active" : ""}`}
          aria-pressed={lyricsOn}
          title={tr("Show or hide the lyrics (Y)")}
          style={pill}
        >
          {tr("Lyrics")}
        </button>
      )}
    </div>
  );
}
