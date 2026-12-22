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
  const said = (what: string) => pushToast(`${chosen.length} song${chosen.length === 1 ? "" : "s"} ${what}`, "success");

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
          usePlayerStore.getState().playNextMany(chosen);
          said("will play next");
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
            said("added to the queue");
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
          player.addTracksToPlaylist(id, chosen);
          said(`added to ${usePlayerStore.getState().playlists.find((p) => p.id === id)?.name ?? "the playlist"}`);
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
