import { useState } from "react";
import { ListEnd, ListPlus, Trash2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { pushToast } from "../utils/toast";

interface Props {
  /** The ticked songs, in list order. */
  chosen: Track[];
  total: number;
  onAll: (all: boolean) => void;
  onRemove: () => void;
  /** Left out where adding to the queue makes no sense (the queue itself). */
  withQueue?: boolean;
}

/** What to do with several songs at once. */
export function BulkBar({ chosen, total, onAll, onRemove, withQueue }: Props) {
  const playlists = usePlayerStore((s) => s.playlists);
  const [target, setTarget] = useState("");
  const none = !chosen.length;
  /** Says how many really changed, and says so when none did. */
  const said = (count: number, what: string, otherwise: string) =>
    count
      ? pushToast(`${count} song${count === 1 ? "" : "s"} ${what}`, "success")
      : pushToast(otherwise, "info");

  return (
    <div className="bulk-bar" role="toolbar" aria-label="Selected songs">
      <label className="bulk-all">
        <input type="checkbox" checked={total > 0 && chosen.length === total} onChange={(e) => onAll(e.target.checked)} />
        {chosen.length} selected
      </label>
      <button
        className="btn-glass pill"
        disabled={none}
        onClick={() => {
          const player = usePlayerStore.getState();
          const playing = player.tracks[player.currentIndex]?.id;
          player.playNextMany(chosen);
          said(chosen.filter((t) => t.id !== playing).length, "will play next", "That song is already playing");
        }}
      >
        <ListEnd size={13} /> Play next
      </button>
      {withQueue && (
        <button
          className="btn-glass pill"
          disabled={none}
          onClick={() => {
            const player = usePlayerStore.getState();
            chosen.forEach((t) => player.addToQueue(t));
            said(usePlayerStore.getState().tracks.length - player.tracks.length, "added to the queue", "Already in the queue");
          }}
        >
          <ListPlus size={13} /> Add to queue
        </button>
      )}
      <select
        className="text-input"
        aria-label="Add the selected songs to a playlist"
        value={target}
        disabled={none}
        onChange={(e) => {
          const player = usePlayerStore.getState();
          const id = e.target.value === "new" ? player.createPlaylist(`Playlist ${playlists.length + 1}`) : e.target.value;
          if (!id) return;
          const size = () => usePlayerStore.getState().playlists.find((p) => p.id === id)?.tracks.length ?? 0;
          const before = size();
          player.addTracksToPlaylist(id, chosen);
          const name = usePlayerStore.getState().playlists.find((p) => p.id === id)?.name ?? "the playlist";
          said(size() - before, `added to ${name}`, `Already in ${name}`);
          setTarget("");
        }}
      >
        <option value="">Add to playlist...</option>
        {playlists.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value="new">New playlist</option>
      </select>
      <button className="btn-glass pill" disabled={none} onClick={onRemove}>
        <Trash2 size={13} /> Remove
      </button>
    </div>
  );
}
