// Optional free API keys the listener pastes in Settings. Kept apart from the
// library so they never end up in a backup file.
import { pushToast } from "./utils/toast";
import { MAIN, profileId, scoped } from "./profiles";
import { tr } from "./i18n";

const KEY = "monkey-music-keys";

export interface Keys {
  gemini?: string;
  ticketmaster?: string;
  listenbrainz?: string;
}

function read(key: string): Keys {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

// The scrobbling token is a person's own account; the other keys serve the device.
const own = (name: keyof Keys) => name === "listenbrainz";

export function loadKeys(): Keys {
  const keys = read(KEY);
  if (profileId === MAIN) return keys;
  delete keys.listenbrainz;
  const mine = read(scoped(KEY)).listenbrainz;
  return mine ? { ...keys, listenbrainz: mine } : keys;
}

export function saveKey(name: keyof Keys, value: string) {
  const where = own(name) ? scoped(KEY) : KEY;
  const keys = read(where);
  if (value.trim()) keys[name] = value.trim();
  else delete keys[name];
  try {
    window.localStorage.setItem(where, JSON.stringify(keys));
  } catch {
    pushToast(tr("Storage is full, so the key could not be saved."), "warn");
  }
}
