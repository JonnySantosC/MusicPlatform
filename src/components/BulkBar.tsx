import { useState } from "react";
import { ListEnd, ListPlus, Trash2 } from "lucide-react";
import { usePlayerStore, type Track } from "../store/player";
import { pushToast } from "../utils/toast";
import { tr, trn, type Key } from "../i18n";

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
  const report = (count: number, one: Key, many: Key, otherwise: string) =>
    count ? pushToast(trn(count, one, many), "success") : pushToast(otherwise, "info");

  return (
    <div className="bulk-bar" role="toolbar" aria-label={tr("Selected songs")}>
      <label className="bulk-all">
        <input type="checkbox" checked={total > 0 && chosen.length === total} onChange={(e) => onAll(e.target.checked)} />
        {trn(chosen.length, "{n} selected", "{n} selected|many")}
      </label>
      <button
        className="btn-glass pill"
        disabled={none}
        onClick={() => {
          const player = usePlayerStore.getState();
          const playing = player.tracks[player.currentIndex]?.id;
          player.playNextMany(chosen);
          report(chosen.filter((t) => t.id !== playing).length, "{n} song will play next", "{n} songs will play next", tr("That song is already playing"));
        }}
      >
        <ListEnd size={13} /> {tr("Play next")}
      </button>
      {withQueue && (
        <button
          className="btn-glass pill"
          disabled={none}
          onClick={() => {
            const player = usePlayerStore.getState();
            chosen.forEach((t) => player.addToQueue(t));
            report(usePlayerStore.getState().tracks.length - player.tracks.length, "{n} song added to the queue", "{n} songs added to the queue", tr("Already in the queue"));
          }}
        >
          <ListPlus size={13} /> {tr("Add to queue")}
        </button>
      )}
      <select
        className="text-input"
        aria-label={tr("Add the selected songs to a playlist")}
        value={target}
        disabled={none}
        onChange={(e) => {
          const player = usePlayerStore.getState();
          const id = e.target.value === "new" ? player.createPlaylist(tr("Playlist {n}", { n: playlists.length + 1 })) : e.target.value;
          if (!id) return;
          const size = () => usePlayerStore.getState().playlists.find((p) => p.id === id)?.tracks.length ?? 0;
          const before = size();
          player.addTracksToPlaylist(id, chosen);
          const name = usePlayerStore.getState().playlists.find((p) => p.id === id)?.name ?? tr("the playlist");
          const added = size() - before;
          pushToast(
            added ? trn(added, "{n} song added to {name}", "{n} songs added to {name}", { name }) : tr("Already in {name}", { name }),
            added ? "success" : "info"
          );
          setTarget("");
        }}
      >
        <option value="">{tr("Add to playlist...")}</option>
        {playlists.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value="new">{tr("New playlist")}</option>
      </select>
      <button className="btn-glass pill" disabled={none} onClick={onRemove}>
        <Trash2 size={13} /> {tr("Remove")}
      </button>
    </div>
  );
}
