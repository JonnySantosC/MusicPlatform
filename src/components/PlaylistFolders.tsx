import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Folder } from "lucide-react";
import type { Playlist } from "../store/player";
import { groupByFolder } from "../utils/list";
import { scoped } from "../profiles";

/** Which folders are shut is remembered on this device. */
const SHUT_KEY = scoped("monkey-folders-shut");

function shutBefore(): string[] {
  try {
    const saved = JSON.parse(window.localStorage.getItem(SHUT_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Playlists under their folders, then the ones in none. */
export function PlaylistFolders({ playlists, item }: { playlists: Playlist[]; item: (playlist: Playlist) => ReactNode }) {
  const [shut, setShut] = useState(shutBefore);

  function toggle(folder: string) {
    const next = shut.includes(folder) ? shut.filter((f) => f !== folder) : [...shut, folder];
    setShut(next);
    try {
      window.localStorage.setItem(SHUT_KEY, JSON.stringify(next));
    } catch {}
  }

  return groupByFolder(playlists).map(({ folder, lists }) => {
    if (!folder) return lists.map(item);
    const open = !shut.includes(folder);
    const Arrow = open ? ChevronDown : ChevronRight;
    return (
      <div key={`folder:${folder}`} className="playlist-folder">
        <button className="playlist-folder-name" aria-expanded={open} onClick={() => toggle(folder)}>
          <Arrow size={13} />
          <Folder size={13} />
          <span className="ellipsis">{folder}</span>
          <small>{lists.length}</small>
        </button>
        {open && <div className="playlist-folder-items">{lists.map(item)}</div>}
      </div>
    );
  });
}
