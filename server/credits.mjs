// Who wrote and made a song, from MusicBrainz (free, no key).
// MusicBrainz asks for at most one request a second.

const API = "https://musicbrainz.org/ws/2";
const HEADERS = { "User-Agent": "AuraMusic/1.0 (personal music player)", Accept: "application/json" };

const quote = (value) => `"${value.replace(/["\\]/g, " ").trim()}"`;

export function createMusicBrainz({ gapMs = 1100, fetchImpl = (...args) => fetch(...args) } = {}) {
  let last = Promise.resolve(0);

  /** Queues requests so they are at least gapMs apart. */
  function get(path) {
    const turn = last.then(async (previous) => {
      const wait = previous + gapMs - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      return Date.now();
    });
    last = turn.catch(() => 0);
    return turn.then(async () => {
      const res = await fetchImpl(`${API}/${path}`, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
      if (!res.ok) throw new Error(`MusicBrainz ${res.status}`);
      return res.json();
    });
  }

  return async function credits(artist, title) {
    const query = `recording:${quote(title)}${artist ? ` AND artist:${quote(artist)}` : ""}`;
    const found = await get(`recording?query=${encodeURIComponent(query)}&fmt=json&limit=5`);
    const match = (found.recordings ?? []).find((r) => (r.score ?? 0) >= 80);
    if (!match) return null;
    const detail = await get(
      `recording/${encodeURIComponent(match.id)}?inc=artist-credits+releases+artist-rels+work-rels+work-level-rels&fmt=json`
    );
    return summarise(detail);
  };
}

export function summarise(recording) {
  const roles = new Map(); // role -> names
  const add = (role, name) => {
    if (!role || !name) return;
    const names = roles.get(role) ?? new Set();
    names.add(name);
    roles.set(role, names);
  };
  const label = (relation) => {
    if (relation.type === "instrument" || relation.type === "vocal") {
      const what = (relation.attributes ?? []).join(", ");
      return what ? what : relation.type;
    }
    return relation.type;
  };
  for (const relation of recording.relations ?? []) {
    if (relation.artist) add(label(relation), relation.artist.name);
    // Writers hang off the work (the song), not this recording of it.
    for (const inner of relation.work?.relations ?? []) {
      if (inner.artist) add(inner.type, inner.artist.name);
    }
  }
  const releases = (recording.releases ?? [])
    .filter((r) => r.title)
    .sort((a, b) => String(a.date || "9999").localeCompare(String(b.date || "9999")));
  return {
    title: recording.title,
    artists: (recording["artist-credit"] ?? []).map((c) => c.name).filter(Boolean),
    album: releases[0]?.title ?? null,
    released: recording["first-release-date"] || releases[0]?.date || null,
    roles: [...roles].map(([role, names]) => ({ role, names: [...names] })),
    url: `https://musicbrainz.org/recording/${recording.id}`,
  };
}
