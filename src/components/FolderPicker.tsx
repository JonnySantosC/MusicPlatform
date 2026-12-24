import { useState } from "react";
import { usePlayerStore, type Playlist } from "../store/player";
import { tr } from "../i18n";

const NEW = "\u0000new";

/** Puts a playlist in a folder, or takes it out. */
export function FolderPicker({ playlist }: { playlist: Playlist }) {
  const playlists = usePlayerStore((s) => s.playlists);
  const folders = [...new Set(playlists.flatMap((p) => p.folder ?? []))].sort((a, b) => a.localeCompare(b));
  const [naming, setNaming] = useState(false);
  const [draft, setDraft] = useState("");

  const put = (folder: string) => usePlayerStore.getState().setPlaylistFolder(playlist.id, folder);
  const done = () => {
    if (draft.trim()) put(draft);
    setNaming(false);
    setDraft("");
  };

  if (naming) {
    return (
      <input
        autoFocus
        className="text-input"
        aria-label={tr("New folder name")}
        placeholder={tr("Folder name")}
        maxLength={40}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") done();
          if (e.key === "Escape") {
            setDraft("");
            setNaming(false);
          }
        }}
      />
    );
  }

  return (
    <select
      className="text-input folder-picker"
      aria-label={tr("Folder")}
      value={playlist.folder ?? ""}
      onChange={(e) => (e.target.value === NEW ? setNaming(true) : put(e.target.value))}
    >
      <option value="">{tr("No folder")}</option>
      {folders.map((folder) => (
        <option key={folder} value={folder}>
          {folder}
        </option>
      ))}
      <option value={NEW}>{tr("New folder...")}</option>
    </select>
  );
}
