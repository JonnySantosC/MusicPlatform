// The music found by scanning. It has its own list, so whatever is queued, it
// stays here to be played.
import { useDeferredValue, useMemo, useState } from "react";
import { ListPlus, Play, Shuffle, Trash2 } from "lucide-react";
import { shuffleForPlay, usePlayerStore, type Track } from "../store/player";
import { audioEngine } from "../audio/audioEngine";
import { arrange, songScores, turned, type SongSort } from "../utils/list";
import { useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { ConfirmButton } from "./ConfirmButton";
import { TrackRow } from "./TrackRow";
import { tr } from "../i18n";

const SORTS: readonly SongSort[] = ["custom", "title", "artist", "duration", "plays", "recent"];

/** How many rows are added at a time: a folder can hold thousands. */
const STEP = 50;

export function LocalSongs() {
  const songs = usePlayerStore((s) => s.localTracks);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(8);
  const typed = useDeferredValue(query);
  const sort = useSorting("local", SORTS);
  const playCounts = usePlayerStore((s) => s.playCounts);
  const history = usePlayerStore((s) => s.playHistory);
  const found = useMemo(
    () => turned(arrange(songs, typed, sort.by, songScores(sort.by, playCounts, history)), sort.reverse),
    [songs, typed, sort.by, sort.reverse, playCounts, history]
  );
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
      {songs.length > 1 && (
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
          <input
            className="text-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label={tr("Find in your music")}
            placeholder={tr("Find in your music...")}
            style={{ flex: 1, minWidth: "180px" }}
          />
          <SortControl
            label={tr("Sort your music")}
            sort={sort}
            options={[
              ["custom", tr("As found")],
              ["title", tr("Title")],
              ["artist", tr("Artist")],
              ["duration", tr("Length")],
              ["plays", tr("Most played")],
              ["recent", tr("Recently played")],
            ]}
          />
        </div>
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
