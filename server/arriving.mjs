// A song sent on to the player while it is still coming in from YouTube, so the
// first notes do not wait for the last ones.
import fsp from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

/** What yt-dlp is asked to say just before it starts writing. */
export const ANNOUNCE = ["--print", "before_dl:MONKEY %(filesize)s %(ext)s %(protocol)s", "--no-simulate"];

/**
 * The size of what is coming, when it can be sent on as it arrives: one plain
 * WebM file of a known length. Anything else (an m4a is rewritten after it
 * lands, a playlist of pieces has no length yet) waits until it is whole.
 */
export function announced(line) {
  const match = /^MONKEY (\d+) webm https?\s*$/.exec(line);
  const size = match ? Number(match[1]) : 0;
  return size > 0 ? size : null;
}

/** The stretch a Range header asks for, or null for the whole file. */
export function rangeOf(header, size) {
  // One stretch is served. A request for several is answered with the whole file.
  const match = header && !header.includes(",") ? /bytes=(\d*)-(\d*)/.exec(header) : null;
  if (!match || !(match[1] || match[2])) return null;
  let start = match[1] ? parseInt(match[1], 10) : 0;
  let end = match[2] ? parseInt(match[2], 10) : size - 1;
  // "bytes=-500" asks for the last 500.
  if (!match[1]) {
    start = Math.max(0, size - end);
    end = size - 1;
  }
  if (!Number.isFinite(start) || start < 0) start = 0;
  if (!Number.isFinite(end) || end >= size) end = size - 1;
  return { start, end };
}

/** Up to `length` bytes from `at`, or null if the file does not reach there (yet). */
async function readAt(file, at, length) {
  let handle;
  try {
    // Opened for each piece, so nothing is held while yt-dlp renames the file.
    handle = await fsp.open(file, "r");
    const buffer = Buffer.allocUnsafe(length);
    const { bytesRead } = await handle.read(buffer, 0, length, at);
    return bytesRead ? buffer.subarray(0, bytesRead) : null;
  } catch (err) {
    if (err.code === "ENOENT") return null;
    throw err;
  } finally {
    await handle?.close();
  }
}

async function* arrivingBytes(file, start, end, state, wait) {
  let at = start;
  while (at <= end && !state.gone()) {
    // Read before looking: what landed just before the end is not missed.
    const { done, failed } = state;
    const length = Math.min(256 * 1024, end - at + 1);
    const piece = (await readAt(`${file}.part`, at, length)) ?? (await readAt(file, at, length));
    if (piece) {
      at += piece.length;
      yield piece;
      continue;
    }
    if (done || failed) throw new Error("the download ended short");
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
}

/**
 * Answers a request from a file that is still being written. `job` is the
 * download: should it fail, the connection is cut and the player tries again.
 */
export async function serveArriving({ file, size, job, mime = "audio/webm" }, req, res, wait = 60) {
  const state = { done: false, failed: false, gone: () => res.destroyed };
  job.then(
    () => (state.done = true),
    () => (state.failed = true)
  );
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", mime);
  // Not to be kept: the finished file has its own address card (ETag).
  res.setHeader("Cache-Control", "no-store");

  const range = rangeOf(req.headers.range, size);
  if (range && (range.start > range.end || range.start >= size)) {
    res.statusCode = 416;
    res.setHeader("Content-Range", `bytes */${size}`);
    res.end();
    return;
  }
  const { start, end } = range ?? { start: 0, end: size - 1 };
  res.statusCode = range ? 206 : 200;
  if (range) res.setHeader("Content-Range", `bytes ${start}-${end}/${size}`);
  res.setHeader("Content-Length", end - start + 1);
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  await pipeline(Readable.from(arrivingBytes(file, start, end, state, wait), { objectMode: false }), res).catch(() =>
    res.destroy()
  );
}
