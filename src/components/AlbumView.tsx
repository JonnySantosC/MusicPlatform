import { useState } from "react";
import { Check, Loader2, Play, Plus, Save, Shuffle } from "lucide-react";
import { useUiStore } from "../store/ui";
import { usePlayerStore } from "../store/player";
import { useLoad } from "../useLoad";
import { useCoverTint } from "../useCoverTint";
import { matchSongs, playSongs, type SongName } from "../match";
import { shuffled, totalTime } from "../utils/list";
import { pushToast } from "../utils/toast";
import type { Album } from "../discover";
import { LoadState } from "./LoadState";
import { ArtistLink } from "./SongActions";
import { tr, trn } from "../i18n";

type Details = Album & { tracks: { title: string; artist: string; duration: number }[] };

export function AlbumView() {
  const id = useUiStore((s) => s.albumId);
  const result = useLoad<Details>(id ? `/api/discover/album?id=${encodeURIComponent(id)}` : null);
  const [saving, setSaving] = useState<number | null>(null);
  const inLibrary = usePlayerStore((s) => s.savedAlbums.some((a) => a.id === id));
  const album = result.data;
  const tint = useCoverTint(album?.artwork);
  if (!album) return <LoadState result={result} />;

  const songs: SongName[] = album.tracks.map((t) => ({ ...t, artwork: album.artwork }));

  /** Plays from here, and keeps the album in "Jump back in". */
  function start(list: SongName[], from = 0) {
    void playSongs(list, from);
    usePlayerStore.getState().rememberPlace({ type: "album", id: album!.id, name: album!.title, cover: album!.artwork });
  }

  async function save() {
    setSaving(0);
    const tracks = await matchSongs(songs, setSaving);
    setSaving(null);
    if (!tracks.length) return pushToast(tr("Could not find those songs."), "warn");
    usePlayerStore.getState().createPlaylistWithTracks(`${album!.title} · ${album!.artist}`, tracks);
    pushToast(tr("Saved {n} songs to your playlists", { n: tracks.length }), "success");
  }

  return (
    <div style={{ maxWidth: "960px", display: "flex", flexDirection: "column", gap: "18px" }}>
      <header {...tint}>
        <div className="cover-collage">
          <img src={album.artwork} alt="" />
        </div>
        <div style={{ flex: 1, minWidth: "200px" }}>
          <div className="eyebrow">{tr("Album")}</div>
          <h1 style={{ fontSize: "clamp(1.4rem, 2vw, 2.1rem)" }}>{album.title}</h1>
          <div style={{ fontSize: "0.85rem", opacity: 0.8 }}>
            <ArtistLink artist={album.artist} />
            {album.year ? ` · ${album.year}` : ""} · {trn(album.tracks.length, "{n} song", "{n} songs")}
            {totalTime(album.tracks) ? ` · ${totalTime(album.tracks)}` : ""}
          </div>
        </div>
        <div className="pill-row">
          <button className="pill pill-primary" onClick={() => start(songs)}>
            <Play size={15} fill="#0a0a0f" /> {tr("Play")}
          </button>
          <button className="btn-glass pill" onClick={() => start(shuffled(songs))}>
            <Shuffle size={15} /> {tr("Shuffle")}
          </button>
          <button
            className={`btn-glass pill ${inLibrary ? "btn-glass-active" : ""}`}
            aria-pressed={inLibrary}
            onClick={() => {
              usePlayerStore.getState().toggleSavedAlbum({ ...album, songs: album.tracks.length });
              pushToast(inLibrary ? tr("Removed from your albums") : tr("Added to your albums"), "success");
            }}
          >
            {inLibrary ? <Check size={15} /> : <Plus size={15} />} {inLibrary ? tr("In Library") : tr("Add to Library")}
          </button>
          <button className="btn-glass pill" disabled={saving !== null} onClick={() => void save()}>
            {saving !== null ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
            {saving !== null ? tr("Saving {saving}/{n}", { saving, n: songs.length }) : tr("Save as Playlist")}
          </button>
        </div>
      </header>

      <ol className="song-list">
        {album.tracks.map((track, i) => (
          <li key={`${i}-${track.title}`}>
            <button className="btn-glass song-row name-row" onClick={() => start(songs, i)}>
              <span className="row-number">{i + 1}</span>
              <span className="ellipsis" style={{ flex: 1, textAlign: "left" }}>{track.title}</span>
              <span className="row-time">
                {Math.floor(track.duration / 60)}:{String(track.duration % 60).padStart(2, "0")}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
