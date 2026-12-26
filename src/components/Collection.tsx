// The albums you saved and the artists you follow.
import { useMemo } from "react";
import { User } from "lucide-react";
import { useShallow } from "zustand/react/shallow";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { artistKey } from "../store/blocking";
import { knownTracks } from "../store/library";
import { AlbumGrid } from "./AlbumGrid";
import { byName, turned } from "../utils/list";
import { useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { tr } from "../i18n";

const ALBUM_SORTS = ["added", "title", "artist"] as const;
const ARTIST_SORTS = ["added", "name"] as const;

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
  const albumSort = useSorting("albums", ALBUM_SORTS);
  const artistSort = useSorting("artists", ARTIST_SORTS);
  // The first song of each artist gives the picture: one pass, not one per artist.
  const pictures = useMemo(() => {
    const found = new Map<string, string | undefined>();
    if (!artists.length) return found;
    for (const t of knownTracks(library).values()) {
      const key = artistKey(t.artist);
      if (!found.has(key)) found.set(key, t.coverUrl);
    }
    return found;
  }, [library, artists.length]);
  if (!albums.length && !artists.length) return null;
  // Saved last, shown first.
  const by = albumSort.by;
  const shownAlbums = turned(
    by === "added" ? [...albums].reverse() : [...albums].sort((a, b) => byName(a[by], b[by]) || byName(a.title, b.title)),
    albumSort.reverse
  );
  const shownArtists = turned(artistSort.by === "added" ? [...artists].reverse() : [...artists].sort(byName), artistSort.reverse);

  return (
    <>
      {albums.length > 0 && (
        <section aria-label={tr("Your albums")}>
          <div className="section-head">
            <h2 className="section-title">{tr("Albums")}</h2>
            {albums.length > 1 && (
              <SortControl
                label={tr("Sort albums")}
                sort={albumSort}
                options={[
                  ["added", tr("Recently saved")],
                  ["title", tr("Title")],
                  ["artist", tr("Artist")],
                ]}
              />
            )}
          </div>
          <AlbumGrid albums={shownAlbums} showArtist />
        </section>
      )}
      {artists.length > 0 && (
        <section aria-label={tr("Artists you follow")}>
          <div className="section-head">
            <h2 className="section-title">{tr("Artists you follow")}</h2>
            {artists.length > 1 && (
              <SortControl
                label={tr("Sort artists")}
                sort={artistSort}
                options={[
                  ["added", tr("Recently followed")],
                  ["name", tr("Name")],
                ]}
              />
            )}
          </div>
          <div className="pin-row">
            {shownArtists.map((name) => {
              const cover = pictures.get(artistKey(name));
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
