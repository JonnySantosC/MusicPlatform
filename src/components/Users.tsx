// Settings: who is listening on this device.
import { useState } from "react";
import { Plus, Users as UsersIcon } from "lucide-react";
import {
  addProfile, deviceName, LIBRARY_KEY, MAX_PROFILE_NAME, MAX_PROFILES, profileId, readRegistry, removeProfile, renameProfile,
  scoped, switchProfile,
} from "../profiles";
import { adoptDownloads, downloadedByOthers } from "../offline";
import { isCopyKept } from "../deviceCopy";
import { usePlayerStore } from "../store/player";
import { pushToast } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";

const initial = (name: string) => [...name][0]?.toUpperCase() ?? "?";

export function Users() {
  const [registry, setRegistry] = useState(readRegistry);
  const [form, setForm] = useState<"add" | "rename" | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const me = registry.list.find((p) => p.id === profileId) ?? registry.list[0];
  const others = registry.list.filter((p) => p.id !== profileId);

  const show = (which: "add" | "rename") => {
    setName(which === "rename" ? me.name : "");
    setForm(which);
  };

  async function submit(e: React.SyntheticEvent) {
    e.preventDefault();
    if (!name.trim() || busy) return;
    try {
      if (form === "rename") {
        renameProfile(me.id, name);
        setRegistry(readRegistry());
        setForm(null);
        return;
      }
      setBusy(true);
      if (registry.list.length === 1) await adoptDownloads();
      const added = addProfile(name);
      if (added) switchProfile(added.id);
    } catch {
      setBusy(false);
      pushToast("Storage is full, so that could not be saved.", "warn");
    }
  }

  async function remove(id: string, who: string) {
    // Their downloads go too, unless someone who stays has the same song.
    let files: string[] = [];
    try {
      const saved = JSON.parse(window.localStorage.getItem(scoped(LIBRARY_KEY, id)) ?? "null");
      const kept = downloadedByOthers(id);
      for (const song of Object.keys(usePlayerStore.getState().offlineTracks)) kept.add(song);
      files = Object.keys(saved?.offlineTracks ?? {}).filter((song) => !kept.has(song));
    } catch {
      // nothing readable: only the saved library is removed
    }
    removeProfile(id);
    setRegistry(readRegistry());
    pushToast(`Removed ${who}`, "info");
    await Promise.allSettled(files.map((song) => fetch(`/api/offline/delete/${encodeURIComponent(song)}`)));
  }

  return (
    <section className="glass-panel users" aria-label="Users on this device">
      <div className="users-title">
        <UsersIcon size={18} /> Who is listening
      </div>
      <p>
        Each user has their own music, playlists, likes, downloads and settings. This {deviceName(navigator.userAgent)}{" "}
        stays signed in until you switch.
        {isCopyKept() && " Aura also keeps a second copy of every user on it, so clearing the browser does not lose them."}
      </p>

      <div className="user-tiles">
        {registry.list.map((p) => (
          <button
            key={p.id}
            className="user-tile"
            aria-pressed={p.id === profileId}
            aria-label={p.id === profileId ? `${p.name}, signed in` : `Switch to ${p.name}`}
            onClick={() => switchProfile(p.id)}
          >
            <span className="user-avatar" style={{ background: p.color }}>{initial(p.name)}</span>
            <span className="ellipsis">{p.name}</span>
            <small>{p.id === profileId ? "Signed in" : "Switch"}</small>
          </button>
        ))}
        {registry.list.length < MAX_PROFILES && (
          <button className="user-tile" aria-label="Add user" onClick={() => show("add")}>
            <span className="user-avatar user-avatar-add"><Plus size={22} /></span>
            <span>Add user</span>
          </button>
        )}
      </div>

      {form && (
        <form onSubmit={(e) => void submit(e)} className="users-row">
          <input
            className="text-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label={form === "add" ? "New user's name" : "Your name"}
            placeholder={form === "add" ? "New user's name" : "Your name"}
            maxLength={MAX_PROFILE_NAME}
            autoFocus
          />
          <button type="submit" className="pill pill-primary" disabled={!name.trim() || busy}>
            {form === "add" ? "Create and switch" : "Save name"}
          </button>
          <button type="button" className="btn-glass pill" onClick={() => setForm(null)}>Cancel</button>
        </form>
      )}

      <div className="users-row">
        <button className="btn-glass pill" onClick={() => show("rename")}>Rename {me.name}</button>
        {others.map((p) => (
          <ConfirmButton
            key={p.id}
            className="btn-glass pill"
            confirmLabel={`Delete all of ${p.name}'s music?`}
            aria-label={`Remove ${p.name}`}
            onConfirm={() => void remove(p.id, p.name)}
          >
            Remove {p.name}
          </ConfirmButton>
        ))}
      </div>
    </section>
  );
}
