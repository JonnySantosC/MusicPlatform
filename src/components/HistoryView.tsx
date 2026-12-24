import { useMemo, useState } from "react";
import { EyeOff, ListPlus, Trash2, X } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type PlayHistoryEntry, type Track } from "../store/player";
import { knownTracks } from "../store/library";
import { audioEngine } from "../audio/audioEngine";
import { pushToast, pushUndo } from "../utils/toast";
import { useUiStore } from "../store/ui";
import { uniqueSongs } from "../sameSong";
import { ConfirmButton } from "./ConfirmButton";
import { TrackRow } from "./TrackRow";
import { tr, locale } from "../i18n";
import { useNow } from "../useNow";

const PAGE = 100;

function dayLabel(at: number, now: number) {
  const day = new Date(at).toDateString();
  if (day === new Date(now).toDateString()) return tr("Today");
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === yesterday.toDateString()) return tr("Yesterday");
  return new Date(at).toLocaleDateString(locale(), { weekday: "long", month: "short", day: "numeric" });
}

export function HistoryView() {
  const library = usePlayerStore(
    useShallow((s) => ({
      tracks: s.tracks,
      favorites: s.favorites,
      favoriteTracks: s.favoriteTracks,
      playlists: s.playlists,
      recentlyPlayed: s.recentlyPlayed,
      localTracks: s.localTracks,
      offlineTracks: s.offlineTracks,
      playCounts: s.playCounts,
      playHistory: s.playHistory,
    }))
  );
  const privateSession = usePlayerStore((s) => s.privateSession);
  const now = useNow();
  const [limit, setLimit] = useState(PAGE);
  const known = useMemo(() => knownTracks(library), [library]);

  // Newest first, split by day.
  const days: { label: string; entries: PlayHistoryEntry[] }[] = [];
  for (const entry of library.playHistory.slice(0, limit)) {
    const label = dayLabel(entry.at, now);
    if (days.at(-1)?.label !== label) days.push({ label, entries: [] });
    days.at(-1)!.entries.push(entry);
  }

  function play(track: Track) {
    void audioEngine.unlock();
    usePlayerStore.getState().playTrackNow(track);
  }

  function saveDay(label: string, at: number) {
    // Every play of that day, not only those scrolled to, first heard first.
    const songs = library.playHistory
      .filter((h) => dayLabel(h.at, now) === label)
      .reverse()
      .flatMap((h) => known.get(h.id) ?? []);
    const list = uniqueSongs(songs);
    if (!list.length) return pushToast(tr("None of these songs are still available"), "warn");
    const name = tr("Listening, {day}", { day: new Date(at).toLocaleDateString(locale(), { month: "short", day: "numeric" }) });
    const id = usePlayerStore.getState().createPlaylistWithTracks(name, list);
    useUiStore.getState().openPlaylist(id);
    pushToast(tr("Saved {n} tracks to playlist \"{label}\"", { n: list.length, label: name }), "success");
  }

  function remove(entry: PlayHistoryEntry) {
    usePlayerStore.getState().removeHistoryEntry(entry);
    pushUndo(tr("Removed from history"), () =>
      usePlayerStore.setState((s) => ({
        playHistory: [...s.playHistory, entry].sort((a, b) => b.at - a.at),
      }))
    );
  }

  function clearAll() {
    const { playHistory, recentlyPlayed } = usePlayerStore.getState();
    usePlayerStore.getState().clearHistory();
    pushUndo(tr("History cleared"), () =>
      // Whatever was played since clearing stays, on top.
      usePlayerStore.setState((s) => ({
        playHistory: [...s.playHistory, ...playHistory].sort((a, b) => b.at - a.at),
        recentlyPlayed: [...s.recentlyPlayed, ...recentlyPlayed.filter((t) => !s.recentlyPlayed.some((r) => r.id === t.id))],
      }))
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <div className="pill-row" style={{ alignItems: "center" }}>
        <button
          className={`btn-glass pill ${privateSession ? "btn-glass-active" : ""}`}
          aria-pressed={privateSession}
          onClick={() => usePlayerStore.getState().togglePrivateSession()}
        >
          <EyeOff size={15} /> {tr("Private Session")} {privateSession ? tr("On") : tr("Off")}
        </button>
        {library.playHistory.length > 0 && (
          <ConfirmButton onConfirm={clearAll} confirmLabel={tr("Clear all?")} className="btn-glass pill">
            <Trash2 size={15} /> {tr("Clear History")}
          </ConfirmButton>
        )}
        <span style={{ fontSize: "0.78rem", opacity: 0.65 }}>{tr("Clearing keeps your play counts.")}</span>
      </div>

      {library.playHistory.length === 0 ? (
        <div className="glass-panel notice">{tr("Songs you play show up here.")}</div>
      ) : (
        days.map(({ label, entries }) => (
          <section key={label}>
            <div className="history-day">
              <h2 className="section-title">{label}</h2>
              <button type="button" className="btn-glass pill" onClick={() => saveDay(label, entries[0].at)}>
                <ListPlus size={14} /> {tr("Save as playlist")}
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {entries.map((entry) => {
                const track = known.get(entry.id);
                const time = new Date(entry.at).toLocaleTimeString(locale(), { hour: "numeric", minute: "2-digit" });
                const removeButton = (
                  <button
                    className="btn-glass"
                    aria-label={tr("Remove {title} from history", { title: track?.title ?? tr("this play") })}
                    title={tr("Remove from history")}
                    style={{ width: 32, height: 32, borderRadius: 9, flexShrink: 0 }}
                    onClick={() => remove(entry)}
                  >
                    <X size={15} />
                  </button>
                );
                return track ? (
                  <TrackRow key={`${entry.id}-${entry.at}`} track={track} detail={time} onPlay={() => play(track)}>
                    {removeButton}
                  </TrackRow>
                ) : (
                  <div key={`${entry.id}-${entry.at}`} className="glass-panel song-row" style={{ cursor: "default" }}>
                    <div style={{ flex: 1, minWidth: 0, opacity: 0.7 }} className="ellipsis">
                      {library.playCounts[entry.id]?.title ?? tr("A song that is no longer available")} · {time}
                    </div>
                    {removeButton}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}

      {library.playHistory.length > limit && (
        <button className="btn-glass pill" style={{ alignSelf: "center" }} onClick={() => setLimit(limit + PAGE)}>
          {tr("Show more")}
        </button>
      )}
    </div>
  );
}
