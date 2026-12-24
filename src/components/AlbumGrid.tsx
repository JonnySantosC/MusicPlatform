import { useUiStore } from "../store/ui";
import type { Album } from "../discover";
import { trn } from "../i18n";

export function AlbumGrid({ albums, showArtist }: { albums: Album[]; showArtist?: boolean }) {
  return (
    <div className="album-grid">
      {albums.map((album) => (
        <button key={album.id} className="btn-glass album-card" onClick={() => useUiStore.getState().openAlbum(album.id)}>
          <img src={album.artwork} alt="" loading="lazy" />
          <span className="ellipsis" style={{ fontWeight: 700 }}>{album.title}</span>
          <span className="ellipsis" style={{ fontSize: "0.74rem", opacity: 0.7 }}>
            {[showArtist ? album.artist : album.year, trn(album.songs, "{n} song", "{n} songs")]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </button>
      ))}
    </div>
  );
}
