// Spread onto a song row or card to open the song menu with a right-click.
import type { Track } from "./store/player";
import { useUiStore, type TrackMenu } from "./store/ui";

export const songMenu = (
  track: Track,
  where: Pick<TrackMenu, "queueIndex" | "playlistId"> = {}
) => ({
  onContextMenu: (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    useUiStore.getState().openMenu({ track, x: e.clientX, y: e.clientY, ...where });
  },
});
