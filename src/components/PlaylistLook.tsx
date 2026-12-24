// A playlist's picture and description, both yours to set.
import { useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { usePlayerStore, type Playlist } from "../store/player";
import { coverFromFile, MAX_ALL_COVERS } from "../cover";
import { pushToast } from "../utils/toast";
import { tr } from "../i18n";

export function CoverPicker({ playlist }: { playlist: Playlist }) {
  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      const cover = await coverFromFile(file);
      const others = usePlayerStore.getState().playlists.reduce((sum, p) => sum + (p.id === playlist.id ? 0 : (p.cover?.length ?? 0)), 0);
      if (others + cover.length > MAX_ALL_COVERS) {
        pushToast(tr("No room for more pictures. Remove one from another playlist."), "warn");
        return;
      }
      usePlayerStore.getState().setPlaylistLook(playlist.id, { cover });
    } catch {
      pushToast(tr("Could not use that picture."), "warn");
    }
  }

  return (
    <div className="cover-tools">
      <label className="btn-glass" title={tr("Choose a picture for this playlist")}>
        <ImagePlus size={15} />
        <input
          type="file"
          accept="image/*"
          aria-label={tr("Choose a playlist picture")}
          onChange={(e) => {
            void choose(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {playlist.cover && (
        <button
          className="btn-glass"
          aria-label={tr("Remove the playlist picture")}
          title={tr("Remove the picture")}
          onClick={() => usePlayerStore.getState().setPlaylistLook(playlist.id, { cover: "" })}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function Description({ playlist }: { playlist: Playlist }) {
  const [draft, setDraft] = useState<string | null>(null);

  if (draft === null) {
    return (
      <button className={`playlist-about ${playlist.about ? "" : "playlist-about-empty"}`} title={tr("Edit the description")} onClick={() => setDraft(playlist.about ?? "")}>
        {playlist.about || tr("Add a description")}
      </button>
    );
  }

  const save = () => {
    usePlayerStore.getState().setPlaylistLook(playlist.id, { about: draft });
    setDraft(null);
  };
  return (
    <textarea
      autoFocus
      className="text-input playlist-about-edit"
      aria-label={tr("Playlist description")}
      maxLength={300}
      rows={2}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          save();
        }
        if (e.key === "Escape") setDraft(null);
      }}
    />
  );
}
