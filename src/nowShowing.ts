// What the lock screen, the phone's notification and a car's display say. With
// "Lyrics on the lock screen" on, that is the line being sung.

let line = "";
const listeners = new Set<() => void>();

export function setLyricLine(text: string) {
  if (text === line) return;
  line = text;
  listeners.forEach((changed) => changed());
}

export function onLyricLine(changed: () => void): () => void {
  listeners.add(changed);
  return () => void listeners.delete(changed);
}

export function shownAs(track: { title: string; artist: string }): { title: string; artist: string } {
  return line ? { title: line, artist: `${track.title} · ${track.artist}` } : { title: track.title, artist: track.artist };
}
