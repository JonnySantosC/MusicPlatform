// Small pieces every song list uses: the ⋯ button and the clickable artist.
import { MoreHorizontal } from "lucide-react";
import type { Track } from "../store/player";
import { useUiStore, type TrackMenu } from "../store/ui";
import { artistName } from "../store/blocking";

type Where = Pick<TrackMenu, "queueIndex" | "playlistId">;

export function MoreButton({ track, size = 32, ...where }: { track: Track; size?: number } & Where) {
  return (
    <button
      type="button"
      className="btn-glass"
      aria-label={`More options for ${track.title}`}
      aria-haspopup="menu"
      title="More"
      // Stops the menu from closing itself on the way down.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        const box = e.currentTarget.getBoundingClientRect();
        useUiStore.getState().openMenu({ track, x: box.right - 220, y: box.bottom + 4, ...where });
      }}
      style={{ width: size, height: size, borderRadius: 9, padding: 0, flexShrink: 0 }}
    >
      <MoreHorizontal size={15} />
    </button>
  );
}

/** A small badge on lossless files. */
export function Quality({ value }: { value?: string }) {
  return value ? <span className="quality-badge">{value}</span> : null;
}

export function ArtistLink({ artist }: { artist: string }) {
  const name = artistName(artist);
  if (!name || name === "Unknown Artist") return <>{artist}</>;
  return (
    <button
      type="button"
      className="artist-link"
      title={`Go to ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        useUiStore.getState().openArtist(artist);
      }}
      onKeyDown={(e) => {
        // The row around this link has its own Enter and Space action.
        if (e.key === "Enter" || e.key === " ") e.stopPropagation();
      }}
    >
      {name}
    </button>
  );
}
