// Optional free API keys the listener pastes in Settings. Kept apart from the
// library so they never end up in a backup file.
import { pushToast } from "./utils/toast";

const KEY = "aura-music-keys";

export interface Keys {
  gemini?: string;
  ticketmaster?: string;
  listenbrainz?: string;
}

export function loadKeys(): Keys {
  try {
    return JSON.parse(window.localStorage.getItem(KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

export function saveKey(name: keyof Keys, value: string) {
  const keys = loadKeys();
  if (value.trim()) keys[name] = value.trim();
  else delete keys[name];
  try {
    window.localStorage.setItem(KEY, JSON.stringify(keys));
  } catch {
    pushToast("Storage is full, so the key could not be saved.", "warn");
  }
}
