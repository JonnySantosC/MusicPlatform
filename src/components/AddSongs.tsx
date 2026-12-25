// Finding songs for a playlist without leaving it: your own as you type, and
// new ones from a search.
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Plus, Search } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore, type Playlist, type Track } from "../store/player";
import { knownTracks } from "../store/library";
import { libraryMatches } from "../libraryMatches";
import { fetchWithin } from "../utils/apiFetch";
import { useOnline } from "../useOnline";
import { tr, said } from "../i18n";
import { putKeyboardAway } from "../utils/keyboard";

type Found = { asked: string; songs: Track[]; error: string | null; busy: boolean };

export function AddSongs({ playlist }: { playlist: Playlist }) {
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
  const offlineOnly = usePlayerStore((s) => s.offlineOnly);
  const canSearch = useOnline() && !offlineOnly;
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const asking = useRef<AbortController | null>(null);
  useEffect(() => () => asking.current?.abort(), []);

  const known = useMemo(() => [...knownTracks(library).values()], [library]);
  const mine = useMemo(() => libraryMatches(known, [], query)?.songs ?? [], [known, query]);
  const online = found && found.asked === query.trim() ? found : null;
  const inList = new Set(playlist.tracks.map((t) => t.id));

  async function search(e: React.FormEvent) {
    e.preventDefault();
    const asked = query.trim();
    if (!asked || !canSearch) return;
    putKeyboardAway();
    asking.current?.abort();
    const abort = new AbortController();
    asking.current = abort;
    setFound({ asked, songs: [], error: null, busy: true });
    try {
      const res = await fetchWithin(60_000, `/api/search?q=${encodeURIComponent(asked)}`, { signal: abort.signal });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || tr("Search failed."));
      if (!abort.signal.aborted) setFound({ asked, songs: data.results ?? [], error: null, busy: false });
    } catch (err) {
      if (!abort.signal.aborted) setFound({ asked, songs: [], error: err instanceof Error ? err.message : tr("Search failed."), busy: false });
    }
  }

  const row = (track: Track) => {
    const added = inList.has(track.id);
    return (
      <li key={track.id} className="glass-panel song-row add-row">
        <img src={track.coverUrl} alt="" loading="lazy" className="row-cover" />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span className="ellipsis" style={{ display: "block", fontWeight: 700 }}>{track.title}</span>
          <span className="ellipsis" style={{ display: "block", fontSize: "0.78rem", opacity: 0.72 }}>{track.artist}</span>
        </span>
        <button
          className={`btn-glass add-button ${added ? "btn-glass-active" : ""}`}
          disabled={added}
          aria-label={added ? tr("{title} is in this playlist", { title: track.title }) : tr("Add {title}", { title: track.title })}
          onClick={() => usePlayerStore.getState().addTrackToPlaylist(playlist.id, track)}
        >
          {added ? <Check size={16} /> : <Plus size={16} />}
        </button>
      </li>
    );
  };

  const yours = new Set(mine.map((t) => t.id));

  return (
    <section className="glass-panel add-songs" aria-label={tr("Add songs")}>
      <form onSubmit={search} style={{ display: "flex", gap: "8px" }}>
        <input
          autoFocus
          className="text-input"
          style={{ flex: 1, minWidth: 0 }}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label={tr("Find songs to add")}
          placeholder={tr("Find songs to add...")}
          enterKeyHint="search"
        />
        {canSearch && (
          <button type="submit" className="pill pill-primary" disabled={!query.trim()}>
            <Search size={15} /> {tr("Search")}
          </button>
        )}
      </form>
      {mine.length > 0 && (
        <>
          <div className="eyebrow">{tr("In your library")}</div>
          <ul className="add-list">{mine.map(row)}</ul>
        </>
      )}
      {online?.busy && (
        <p role="status" style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <Loader2 size={15} className="spin" /> {tr("Searching...")}
        </p>
      )}
      {online?.error && <p role="alert">{said(online.error)}</p>}
      {online && !online.busy && !online.error && (
        <>
          <div className="eyebrow">{tr("Search results")}</div>
          {online.songs.length ? (
            <ul className="add-list">{online.songs.filter((t) => !yours.has(t.id)).map(row)}</ul>
          ) : (
            <p>{tr("Nothing found.")}</p>
          )}
        </>
      )}
    </section>
  );
}
