// On Home: new albums and singles from the artists you follow.
import { useUiStore } from "../store/ui";
import { usePlayerStore } from "../store/player";
import { useReleases } from "../useReleases";

export function Releases() {
  const followed = usePlayerStore((s) => s.followedArtists);
  const offline = usePlayerStore((s) => s.offlineOnly);
  // The ones followed last are asked about first.
  const { albums } = useReleases(offline ? [] : [...followed].reverse());
  if (!albums?.length) return null;
  return (
    <section aria-label="New from artists you follow">
      <div className="eyebrow" style={{ marginBottom: "8px" }}>New from artists you follow</div>
      <div className="release-row">
        {albums.slice(0, 12).map((album) => (
          <button key={album.id} className="btn-glass album-card" onClick={() => useUiStore.getState().openAlbum(album.id)}>
            <img src={album.artwork} alt="" loading="lazy" />
            <span className="ellipsis" style={{ fontWeight: 700 }}>{album.title}</span>
            <span className="ellipsis" style={{ fontSize: "0.74rem", opacity: 0.7 }}>{album.artist}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
