// Settings: who is listening on this device.
import { useState } from "react";
import { Lock, Plus, Users as UsersIcon } from "lucide-react";
import {
  addProfile, deviceName, isPin, LIBRARY_KEY, MAX_PROFILE_NAME, MAX_PROFILES, opens, PIN_LENGTH, profileId, readRegistry,
  removeProfile, renameProfile, scoped, setPin, switchProfile, type Profile,
} from "../profiles";
import { adoptDownloads, downloadedByOthers } from "../offline";
import { isCopyKept } from "../deviceCopy";
import { usePlayerStore } from "../store/player";
import { pushToast } from "../utils/toast";
import { ConfirmButton } from "./ConfirmButton";

const initial = (name: string) => [...name][0]?.toUpperCase() ?? "?";

function PinInput({ label, value, onChange }: { label: string; value: string; onChange: (pin: string) => void }) {
  return (
    <input
      className="text-input pin-input"
      type="password"
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      placeholder={label}
      maxLength={PIN_LENGTH}
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      autoFocus
    />
  );
}

function NewPin({ onSave, onCancel }: { onSave: (pin: string) => void; onCancel: () => void }) {
  const [pin, setValue] = useState("");
  return (
    <form
      className="users-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (isPin(pin)) onSave(pin);
      }}
    >
      <PinInput label={`New ${PIN_LENGTH}-digit PIN`} value={pin} onChange={setValue} />
      <button type="submit" className="pill pill-primary" disabled={!isPin(pin)}>Save PIN</button>
      <button type="button" className="btn-glass pill" onClick={onCancel}>Cancel</button>
      <small>Asked before anyone switches to you. It keeps taps out of your music; it is not real security.</small>
    </form>
  );
}

interface PinPromptProps {
  user: Profile;
  verb: string;
  onRight: () => void;
  onForgotten: () => void;
  onCancel: () => void;
}

function PinPrompt({ user, verb, onRight, onForgotten, onCancel }: PinPromptProps) {
  const [pin, setValue] = useState("");
  const [wrong, setWrong] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [typed, setTyped] = useState("");

  if (forgot) {
    return (
      <form
        className="users-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (typed.trim() === user.name) onForgotten();
        }}
      >
        <small>Type the name "{user.name}" to take their PIN off.</small>
        <input className="text-input" aria-label="Their name" value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
        <button type="submit" className="pill pill-primary" disabled={typed.trim() !== user.name}>Remove their PIN</button>
        <button type="button" className="btn-glass pill" onClick={onCancel}>Cancel</button>
      </form>
    );
  }

  return (
    <form
      className="users-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (opens(user, pin)) return onRight();
        setWrong(true);
        setValue("");
      }}
    >
      <PinInput
        label={`${user.name}'s PIN`}
        value={pin}
        onChange={(value) => {
          setValue(value);
          setWrong(false);
        }}
      />
      <button type="submit" className="pill pill-primary" disabled={!isPin(pin)}>{verb}</button>
      <button type="button" className="btn-glass pill" onClick={onCancel}>Cancel</button>
      <button type="button" className="btn-glass pill" onClick={() => setForgot(true)}>Forgot PIN?</button>
      {wrong && <small role="alert">That is not the PIN.</small>}
    </form>
  );
}

export function Users() {
  const [registry, setRegistry] = useState(readRegistry);
  const [form, setForm] = useState<"add" | "rename" | null>(null);
  /** A PIN being asked: to switch to someone or to remove them. */
  const [asking, setAsking] = useState<{ user: Profile; then: "switch" | "remove" } | null>(null);
  const [settingPin, setSettingPin] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const me = registry.list.find((p) => p.id === profileId) ?? registry.list[0];
  const others = registry.list.filter((p) => p.id !== profileId);

  const closeForms = () => {
    setForm(null);
    setAsking(null);
    setSettingPin(false);
  };
  const show = (which: "add" | "rename") => {
    closeForms();
    setName(which === "rename" ? me.name : "");
    setForm(which);
  };
  const ask = (user: Profile, then: "switch" | "remove") => {
    closeForms();
    setAsking({ user, then });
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
            aria-label={
              p.id === profileId ? `${p.name}, signed in` : `Switch to ${p.name}${p.lock ? ", locked" : ""}`
            }
            onClick={() => (p.lock && p.id !== profileId ? ask(p, "switch") : switchProfile(p.id))}
          >
            <span className="user-avatar" style={{ background: p.color }}>{initial(p.name)}</span>
            <span className="ellipsis">{p.name}</span>
            <small>
              {p.lock && <Lock size={10} aria-hidden="true" />} {p.id === profileId ? "Signed in" : "Switch"}
            </small>
          </button>
        ))}
        {registry.list.length < MAX_PROFILES && (
          <button className="user-tile" aria-label="Add user" onClick={() => show("add")}>
            <span className="user-avatar user-avatar-add"><Plus size={22} /></span>
            <span>Add user</span>
          </button>
        )}
      </div>

      {asking && (
        <PinPrompt
          key={`${asking.user.id}:${asking.then}`}
          user={asking.user}
          verb={asking.then === "switch" ? "Switch" : `Remove ${asking.user.name} and their music`}
          onRight={() => {
            setAsking(null);
            if (asking.then === "switch") switchProfile(asking.user.id);
            else void remove(asking.user.id, asking.user.name);
          }}
          onForgotten={() => {
            setPin(asking.user.id, null);
            setRegistry(readRegistry());
            setAsking(null);
            pushToast(`${asking.user.name} has no PIN now`, "info");
          }}
          onCancel={closeForms}
        />
      )}

      {settingPin && (
        <NewPin
          onSave={(pin) => {
            setPin(me.id, pin);
            setRegistry(readRegistry());
            setSettingPin(false);
            pushToast(`PIN set for ${me.name}`, "success");
          }}
          onCancel={closeForms}
        />
      )}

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
        {/* A lock is of use once there is someone to keep out. */}
        {(registry.list.length > 1 || me.lock) && (
          <button
            className="btn-glass pill"
            onClick={() => {
              closeForms();
              setSettingPin(true);
            }}
          >
            <Lock size={13} /> {me.lock ? "Change PIN" : `Lock ${me.name} with a PIN`}
          </button>
        )}
        {me.lock && (
          <button
            className="btn-glass pill"
            onClick={() => {
              closeForms();
              setPin(me.id, null);
              setRegistry(readRegistry());
              pushToast("PIN removed", "info");
            }}
          >
            Remove PIN
          </button>
        )}
        {others.map((p) =>
          p.lock ? (
            <button key={p.id} className="btn-glass pill" onClick={() => ask(p, "remove")}>
              Remove {p.name}
            </button>
          ) : (
            <ConfirmButton
              key={p.id}
              className="btn-glass pill"
              confirmLabel={`Delete all of ${p.name}'s music?`}
              aria-label={`Remove ${p.name}`}
              onConfirm={() => void remove(p.id, p.name)}
            >
              Remove {p.name}
            </ConfirmButton>
          )
        )}
      </div>
    </section>
  );
}
