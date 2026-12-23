// Where a music video stops being music (talking, a film-like intro), from
// SponsorBlock: https://sponsor.ajay.app, data under CC BY-NC-SA 4.0. Only the
// first letters of a scrambled form of the video's id are sent, so the service
// cannot tell which video is being played.
import crypto from "node:crypto";
import { createTtlCache } from "./limit.mjs";

const SERVICE = "https://sponsor.ajay.app/api/skipSegments";
const none = { duration: 0, parts: [] };

export const segmentsAddress = (id) =>
  `${SERVICE}/${crypto.createHash("sha256").update(id).digest("hex").slice(0, 4)}` +
  `?service=YouTube&categories=${encodeURIComponent('["music_offtopic"]')}&actionTypes=${encodeURIComponent('["skip"]')}`;

export function segmentsFrom(answer, id) {
  const mine = [].concat(answer ?? []).find((v) => v?.videoID === id);
  let duration = 0;
  const parts = [];
  for (const s of mine?.segments ?? []) {
    const [start, end] = s.segment ?? [];
    if (s.category !== "music_offtopic" || !(start >= 0) || !(end - start >= 1)) continue;
    parts.push([start, end]);
    duration = s.videoDuration || duration;
  }
  return { duration, parts: parts.sort((a, b) => a[0] - b[0]).slice(0, 20) };
}

export function createSegments({ fetchImpl = (...a) => fetch(...a) } = {}) {
  const cache = createTtlCache({ ttlMs: 6 * 60 * 60 * 1000, max: 500 });
  return (id) =>
    cache(id, async () => {
      const res = await fetchImpl(segmentsAddress(id), { signal: AbortSignal.timeout(6000) });
      // Nobody has marked anything for any video that starts the same way.
      if (res.status === 404) return none;
      if (!res.ok) throw new Error(`sponsor.ajay.app ${res.status}`);
      return segmentsFrom(await res.json(), id);
    });
}
