// Giving a playlist to someone: a code in a message holds the songs' names and
// YouTube ids. Nothing is uploaded anywhere.
import type { Track } from "./store/player";
import { youtubeTrack } from "./store/library";
import { artistName } from "./store/blocking";
import { tr } from "./i18n";

export const LIST_PREFIX = "MONKEY-LIST:";
export const MAX_SHARED = 300;
/** Longer than any real code: stops a huge paste from being worked through. */
const MAX_CODE = 200_000;
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/** The message to send, or null when nothing in the list can travel. */
export function listMessage(name: string, tracks: Track[]): { message: string; count: number; left: number } | null {
  // Files and other sources on this device would mean nothing on another.
  const songs = tracks.filter((t) => (!t.source || t.source === "youtube") && VIDEO_ID.test(t.id));
  const sent = songs.slice(0, MAX_SHARED);
  if (!sent.length) return null;
  const data = {
    v: 1,
    n: name.slice(0, 80),
    s: sent.map((t) => [t.id, t.title.slice(0, 100), artistName(t.artist).slice(0, 60), Math.round(t.duration ?? 0)]),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(data));
  const base64 = btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
  const code = LIST_PREFIX + base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  // The code goes last: a one-line box joins the lines of a pasted message.
  return {
    message: tr('My playlist "{name}" ({n} songs). In Monkey Music, paste this under Playlists:', { name: data.n, n: sent.length }) + `
${code}`,
    count: sent.length,
    left: tracks.length - sent.length,
  };
}

/** Reads a playlist out of a message. It comes from outside, so every part is checked. */
export function readList(message: string): { name: string; tracks: Track[] } | null {
  const found = /(?:MONKEY|AURA)-LIST:([A-Za-z0-9_-]+)/.exec(message.slice(0, MAX_CODE));
  if (!found) return null;
  try {
    const raw = atob(found[1].replace(/-/g, "+").replace(/_/g, "/"));
    const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (data?.v !== 1 || !Array.isArray(data.s)) return null;
    const tracks = data.s.slice(0, MAX_SHARED).flatMap((s: unknown) => {
      if (!Array.isArray(s) || !VIDEO_ID.test(String(s[0])) || !text(s[1], 100)) return [];
      const track = youtubeTrack(String(s[0]), text(s[1], 100), text(s[2], 60) || "Unknown Artist");
      const duration = Number(s[3]);
      return [duration > 0 && duration < 86_400 ? { ...track, duration } : track];
    });
    return tracks.length ? { name: text(data.n, 80) || tr("Shared playlist"), tracks } : null;
  } catch {
    return null;
  }
}
