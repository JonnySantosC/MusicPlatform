// What you already have that matches, as you type and before you search.
import { useDeferredValue, useMemo } from "react";
import { ListMusic, User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { knownTracks } from "../store/library";
import { audioEngine } from "../audio/audioEngine";
import { libraryMatches } from "../libraryMatches";
import { TrackRow } from "./TrackRow";
import { tr } from "../i18n";

export function LibraryMatches({ query }: { query: string }) {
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
  const known = useMemo(() => [...knownTracks(library).values()], [library]);
  // Typing stays quick: the library is searched when the screen has caught up.
  const typed = useDeferredValue(query);
  const found = useMemo(() => libraryMatches(known, library.playlists, typed), [known, library.playlists, typed]);
  if (!found) return null;

  return (
    <section aria-label={tr("In your library")} style={{ marginBottom: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
      <div className="eyebrow">{tr("In your library")}</div>
      {(found.artists.length > 0 || found.playlists.length > 0) && (
        <div className="pill-row">
          {found.artists.map((name) => (
            <button key={`a:${name}`} className="btn-glass pill" onClick={() => useUiStore.getState().openArtist(name)}>
              <User size={13} /> {name}
            </button>
          ))}
          {found.playlists.map((p) => (
            <button key={p.id} className="btn-glass pill" onClick={() => useUiStore.getState().openPlaylist(p.id)}>
              <ListMusic size={13} /> {p.name}
            </button>
          ))}
        </div>
      )}
      {found.songs.map((track) => (
        <TrackRow
          key={track.id}
          track={track}
          onPlay={() => {
            void audioEngine.unlock();
            usePlayerStore.getState().playTrackNow(track);
          }}
        />
      ))}
    </section>
  );
}
