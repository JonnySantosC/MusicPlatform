// Sends one song to someone: its name and a link that opens it anywhere,
// including in their Monkey Music (paste it in Search, or share it to the Android app).

import type { Track } from "./store/player";
import { artistName } from "./store/blocking";
import { pushToast } from "./utils/toast";
import { tr } from "./i18n";

export function songMessage(track: Pick<Track, "id" | "title" | "artist" | "source">): string {
  const name = `${track.title} – ${artistName(track.artist)}`;
  return !track.source || track.source === "youtube" ? `${name}\nhttps://music.youtube.com/watch?v=${track.id}` : name;
}

/** Copies on pages served without https too, where the clipboard API is missing. */
async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {}
  const box = document.createElement("textarea");
  box.value = text;
  box.setAttribute("readonly", "");
  box.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.appendChild(box);
  box.select();
  box.setSelectionRange(0, text.length);
  let done = false;
  try {
    done = document.execCommand("copy");
  } catch {}
  box.remove();
  return done;
}

export async function shareSong(track: Track) {
  const text = songMessage(track);
  if (window.MonkeyAndroid?.shareText) return window.MonkeyAndroid.shareText(text);
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text });
      return;
    } catch (err) {
      // Closed without sharing: that was the choice.
      if ((err as { name?: string })?.name === "AbortError") return;
    }
  }
  if (await copy(text)) pushToast(tr("Song link copied. Paste it to send it."), "success");
  else pushToast(tr("Could not copy the link."), "warn");
}
