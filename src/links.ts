// Spotting a YouTube link, whether pasted into search or shared from another app.

const HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];

/** The first link to a single YouTube video in a piece of text, or null. */
export function videoLink(text: string): string | null {
  for (const word of text.split(/\s+/)) {
    let url: URL;
    try {
      url = new URL(word.replace(/[.,;:!?)\]}>"'’”]+$/, "").replace(/^[(<["'‘“]+/, ""));
    } catch {
      continue;
    }
    if (!["http:", "https:"].includes(url.protocol) || !HOSTS.includes(url.hostname)) continue;
    const id =
      url.hostname === "youtu.be"
        ? url.pathname.slice(1).split("/")[0]
        : (url.searchParams.get("v") ?? /^\/(?:shorts|live)\/([^/]+)/.exec(url.pathname)?.[1] ?? "");
    if (/^[A-Za-z0-9_-]{11}$/.test(id)) return `https://www.youtube.com/watch?v=${id}`;
  }
  return null;
}
