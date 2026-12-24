// The music found by scanning. It has its own list, so whatever is queued, it
// stays here to be played.
import { useDeferredValue, useMemo, useState } from "react";
import { ListPlus, Play, Shuffle, Trash2 } from "lucide-react";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { arrange } from "../utils/list";
import { ConfirmButton } from "./ConfirmButton";
import { TrackRow } from "./TrackRow";
import { tr } from "../i18n";

/** How many rows are added at a time: a folder can hold thousands. */
const STEP = 50;

export function LocalSongs() {
  const songs = usePlayerStore((s) => s.localTracks);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const typed = useDeferredValue(query);
  const found = useMemo(() => arrange(songs, typed, "custom"), [songs, typed]);
  if (!songs.length) return null;

  const play = (list: Track[], from: number) => {
    void audioEngine.unlock();
    usePlayerStore.getState().replaceQueueAndPlay(list, from);
  };

  return (
    <div style={{ marginTop: "14px", display: "flex", flexDirection: "column", gap: "8px" }}>
      <div style={{ fontSize: "0.8rem", opacity: 0.72 }}>{tr("Indexed local tracks: {n}", { n: songs.length })}</div>
      <div className="pill-row">
        <button className="pill pill-primary" disabled={!found.length} onClick={() => play(found, 0)}>
          <Play size={14} fill="#0a0a0f" /> {tr("Play All")}
        </button>
        <button className="btn-glass pill" disabled={!found.length} onClick={() => play(shuffleForPlay(found), 0)}>
          <Shuffle size={14} /> {tr("Shuffle")}
        </button>
        <ConfirmButton
          className="btn-glass pill"
          confirmLabel={tr("Forget it?")}
          title={tr("The files stay where they are")}
          onConfirm={() => usePlayerStore.getState().forgetLocalTracks()}
        >
          <Trash2 size={14} /> {tr("Forget this list")}
        </ConfirmButton>
      </div>
      {songs.length > 8 && (
        <input
          className="text-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={tr("Find in your music")}
          placeholder={tr("Find in your music...")}
        />
      )}
      {!found.length && <div className="glass-panel notice">{tr('No songs match "{query}".', { query: typed })}</div>}
      {found.slice(0, limit).map((track, index) => (
        <TrackRow key={track.id} track={track} onPlay={() => play(found, index)}>
          <button
            className="btn-glass"
            aria-label={tr("Add to Queue")}
            title={tr("Add to Queue")}
            style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
            onClick={() => usePlayerStore.getState().addToQueue(track)}
          >
            <ListPlus size={15} />
          </button>
        </TrackRow>
      ))}
      {found.length > limit && (
        <button className="btn-glass pill" style={{ alignSelf: "center" }} onClick={() => setLimit(limit + STEP)}>
          {tr("Show more")}
        </button>
      )}
    </div>
  );
}
