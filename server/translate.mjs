// Lyric translation through MyMemory, a free service with a daily limit.
// Used only where the browser cannot translate on the device itself.

const MAX_BYTES = 450; // per request
const MAX_CHARS = 4000; // per song: the free allowance is small

/** The start of a line that fits in `maxBytes`, never cutting a character in half. */
export function clipBytes(line, maxBytes = MAX_BYTES) {
  if (Buffer.byteLength(line) <= maxBytes) return line;
  let size = 0;
  let kept = "";
  for (const letter of line) {
    size += Buffer.byteLength(letter);
    if (size > maxBytes) break;
    kept += letter;
  }
  return kept;
}

/** Groups lines so each request stays under the size limit. */
export function chunkLines(lines, maxBytes = MAX_BYTES) {
  const chunks = [];
  let current = [];
  let size = 0;
  for (const line of lines) {
    const bytes = Buffer.byteLength(line) + 1;
    if (current.length && size + bytes > maxBytes) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(line);
    size += bytes;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

export class QuotaError extends Error {}

export async function translateLines(lines, from, to, fetchImpl = (...args) => fetch(...args)) {
  let total = 0;
  const clipped = lines.map((l) => {
    total += l.length;
    return total <= MAX_CHARS ? clipBytes(l) : "";
  });
  const out = [];
  for (const chunk of chunkLines(clipped)) {
    // Nothing but empty lines (the rest of a very long song): there is nothing to ask.
    if (!chunk.some((line) => line.trim())) {
      out.push(...chunk.map(() => ""));
      continue;
    }
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk.join("\n"))}&langpair=${from}|${to}`;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(10000) });
    const data = await res.json().catch(() => null);
    const status = Number(data?.responseStatus ?? res.status);
    if (status === 429 || data?.quotaFinished) throw new QuotaError("limit reached");
    const text = data?.responseData?.translatedText;
    if (status !== 200 || typeof text !== "string") throw new Error(`translate ${status}`);
    const translated = text.split("\n");
    // Keep the lines matched up even if the service merged or split some.
    for (let i = 0; i < chunk.length; i++) out.push(chunk[i] ? (translated[i] ?? "") : "");
  }
  return out;
}
