// Phones: the Playlists tab. (On wider screens the sidebar lists them.)
import { useState, type ReactNode } from "react";
import { Download, Heart, ListMusic, Plus } from "lucide-react";
import { usePlayerStore } from "../store/player";
import { useUiStore } from "../store/ui";
import { isChapter, isEpisode, isSpoken } from "../spoken";
import { PlaylistFolders } from "./PlaylistFolders";
import { ImportPlaylist } from "./ImportPlaylist";
import { Collection } from "./Collection";
import { arrangePlaylists, PLAYLIST_SORTS, useSorting } from "../sorting";
import { SortControl } from "./SortControl";
import { tr, trn } from "../i18n";

const songs = (count: number) => trn(count, "{n} song", "{n} songs");

export function PlaylistsView() {
  const playlists = usePlayerStore((s) => s.playlists);
  const liked = usePlayerStore((s) => {
    const ids = new Set(s.favorites);
    return s.favoriteTracks.filter((t) => ids.has(t.id)).length;
  });
  const downloaded = usePlayerStore((s) => Object.keys(s.offlineTracks).filter((id) => !isSpoken({ id })).length);
  const chapters = usePlayerStore((s) => Object.keys(s.offlineTracks).filter((id) => isChapter({ id })).length);
  const episodes = usePlayerStore((s) => Object.keys(s.offlineTracks).filter((id) => isEpisode({ id })).length);
  const [name, setName] = useState("");
  const sort = useSorting("playlists", PLAYLIST_SORTS);

  function create(e: React.SyntheticEvent) {
    e.preventDefault();
    const clean = name.trim();
    if (!clean) return;
    setName("");
    useUiStore.getState().openPlaylist(usePlayerStore.getState().createPlaylist(clean));
  }

  const row = (key: string, title: string, detail: string, art: ReactNode, open: () => void) => (
    <button key={key} className="btn-glass playlist-row" onClick={open}>
      <span className="pin-cover">{art}</span>
      <span style={{ minWidth: 0, flex: 1 }}>
        <span className="ellipsis playlist-row-name">{title}</span>
        <small>{detail}</small>
      </span>
    </button>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
      <h1 style={{ fontSize: "clamp(1.6rem, 2.2vw, 2.4rem)" }}>{tr("Playlists")}</h1>

      <form onSubmit={create} style={{ display: "flex", gap: "8px" }}>
        <input
          className="text-input"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label={tr("New playlist name")}
          placeholder={tr("New playlist name")}
          maxLength={80}
          style={{ flex: 1, minWidth: 0 }}
        />
        <button type="submit" className="pill pill-primary" disabled={!name.trim()}>
          <Plus size={15} /> {tr("Create")}
        </button>
      </form>

      {playlists.length > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <SortControl
            label={tr("Sort playlists")}
            sort={sort}
            options={[
              ["custom", tr("Date created")],
              ["name", tr("Name")],
              ["songs", tr("Most songs")],
            ]}
          />
        </div>
      )}

      <div className="playlist-rows">
        {row("liked", tr("Liked Music"), songs(liked), <Heart size={18} />, () => useUiStore.getState().go("liked"))}
        {row("downloaded", tr("Downloaded"), [songs(downloaded), chapters ? trn(chapters, "{n} chapter", "{n} chapters") : "", episodes ? trn(episodes, "{n} episode", "{n} episodes") : ""].filter(Boolean).join(tr(" and ")), <Download size={18} />, () => useUiStore.getState().go("downloaded"))}
        <PlaylistFolders
          playlists={arrangePlaylists(playlists, sort.by, sort.reverse)}
          item={(p) => {
            const cover = p.cover ?? p.tracks[0]?.coverUrl;
            return row(p.id, p.name, songs(p.tracks.length), cover ? <img src={cover} alt="" /> : <ListMusic size={18} />, () =>
              useUiStore.getState().openPlaylist(p.id)
            );
          }}
        />
      </div>

      <Collection />

      <ImportPlaylist />
    </div>
  );
}
