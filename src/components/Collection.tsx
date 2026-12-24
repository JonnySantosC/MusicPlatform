// The albums you saved and the artists you follow.
import { User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { artistKey } from "../store/blocking";
import { knownTracks } from "../store/library";
import { AlbumGrid } from "./AlbumGrid";
import { tr } from "../i18n";

export function Collection() {
  const albums = usePlayerStore((s) => s.savedAlbums);
  const artists = usePlayerStore((s) => s.followedArtists);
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
  if (!albums.length && !artists.length) return null;
  const known = artists.length ? [...knownTracks(library).values()] : [];

  return (
    <>
      {albums.length > 0 && (
        <section aria-label={tr("Your albums")}>
          <h2 className="section-title">{tr("Albums")}</h2>
          {/* Saved last, shown first. */}
          <AlbumGrid albums={[...albums].reverse()} showArtist />
        </section>
      )}
      {artists.length > 0 && (
        <section aria-label={tr("Artists you follow")}>
          <h2 className="section-title">{tr("Artists you follow")}</h2>
          <div className="pin-row">
            {[...artists].reverse().map((name) => {
              const cover = known.find((t) => artistKey(t.artist) === artistKey(name))?.coverUrl;
              return (
                <button key={name} className="btn-glass pin-card" onClick={() => useUiStore.getState().openArtist(name)}>
                  <span className="pin-cover pin-cover-round">{cover ? <img src={cover} alt="" /> : <User size={18} />}</span>
                  <span className="ellipsis">{name}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}
    </>
  );
}
