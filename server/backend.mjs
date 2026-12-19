import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import https from "node:https";
import http from "node:http";
import { spawn, spawnSync } from "node:child_process";

const STREAM_DIR = path.resolve(process.cwd(), ".stream-cache");
const OFFLINE_DIR = path.resolve(process.cwd(), ".offline-cache");
const BIN_DIR = path.resolve(process.cwd(), "bin");
const ROOTS_FILE = path.resolve(process.cwd(), ".local-roots.json");

const AUDIO_EXTS = new Set([
  ".mp3",
  ".flac",
  ".m4a",
  ".mp4",
  ".wav",
  ".ogg",
  ".opus",
  ".aac",
]);
const CACHE_EXTS = [".m4a", ".mp4", ".mp3", ".webm", ".opus"];

const downloadPromises = new Map();
const allowedLocalRoots = new Set();
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

let ytdlpResolved = null;
let ffmpegResolved = null;

const rootsReady = (async () => {
  try {
    const raw = await fsp.readFile(ROOTS_FILE, "utf8");
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      arr.forEach((r) => {
        if (typeof r === "string" && r.trim()) {
          allowedLocalRoots.add(path.resolve(r));
        }
      });
    }
  } catch {
    // no saved roots yet
  }
})();

async function saveRoots() {
  try {
    await fsp.writeFile(
      ROOTS_FILE,
      JSON.stringify([...allowedLocalRoots], null, 2),
      "utf8"
    );
  } catch {
    // non-fatal
  }
}

function resolveYtDlp() {
  if (ytdlpResolved) return ytdlpResolved;
  const localNames =
    process.platform === "win32" ? ["yt-dlp.exe", "yt-dlp"] : ["yt-dlp"];
  for (const name of localNames) {
    const candidate = path.join(BIN_DIR, name);
    if (fs.existsSync(candidate)) {
      ytdlpResolved = candidate;
      return candidate;
    }
  }
  ytdlpResolved = "yt-dlp";
  return ytdlpResolved;
}

function resolveFFmpeg() {
  if (ffmpegResolved) return ffmpegResolved;
  const localNames =
    process.platform === "win32" ? ["ffmpeg.exe", "ffmpeg"] : ["ffmpeg"];
  for (const name of localNames) {
    const candidate = path.join(BIN_DIR, name);
    if (fs.existsSync(candidate)) {
      ffmpegResolved = { available: true, localDir: BIN_DIR };
      return ffmpegResolved;
    }
  }
  try {
    const res = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    if (res.status === 0) {
      ffmpegResolved = { available: true, localDir: null };
      return ffmpegResolved;
    }
  } catch {
    // ignore
  }
  ffmpegResolved = { available: false, localDir: null };
  return ffmpegResolved;
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } else {
      process.kill(pid, "SIGKILL");
    }
  } catch {
    // ignore
  }
}

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true }).catch(() => {});
}

async function findInDirAsync(dir, id) {
  await ensureDir(dir);
  for (const ext of CACHE_EXTS) {
    const p = path.join(dir, `${id}${ext}`);
    try {
      const st = await fsp.stat(p);
      if (st.isFile() && st.size > 1000) return p;
    } catch {
      // continue
    }
  }
  return null;
}

async function cleanupPartialFiles(dir, id) {
  try {
    const entries = await fsp.readdir(dir);
    await Promise.all(
      entries
        .filter(
          (f) =>
            f.startsWith(id) &&
            (f.endsWith(".part") || f.endsWith(".ytdl"))
        )
        .map((f) => fsp.unlink(path.join(dir, f)).catch(() => {}))
    );
  } catch {
    // ignore
  }
}

async function pruneStreamCache(maxFiles = 12, maxBytes = 250 * 1024 * 1024) {
  try {
    const entries = await fsp.readdir(STREAM_DIR, { withFileTypes: true });
    const files = [];
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith(".")) continue;
      const p = path.join(STREAM_DIR, e.name);
      try {
        const st = await fsp.stat(p);
        files.push({ p, mtime: st.mtimeMs, size: st.size });
      } catch {
        // ignore
      }
    }
    files.sort((a, b) => b.mtime - a.mtime);
    let total = 0;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      total += f.size;
      if (i >= maxFiles || total > maxBytes) {
        await fsp.unlink(f.p).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

async function downloadToDir(id, targetDir, timeoutMs = 25000) {
  if (!SAFE_ID_RE.test(id)) {
    throw new Error("Invalid track id");
  }
  const existing = await findInDirAsync(targetDir, id);
  if (existing) return existing;

  const key = `${targetDir}:${id}`;
  const inFlight = downloadPromises.get(key);
  if (inFlight) return inFlight;

  const promise = (async () => {
    await ensureDir(targetDir);
    const existing2 = await findInDirAsync(targetDir, id);
    if (existing2) return existing2;

    const outTemplate = path.join(targetDir, `${id}.%(ext)s`);
    const ff = resolveFFmpeg();

    const common = [
      "--no-playlist",
      "--no-warnings",
      "--socket-timeout",
      "10",
      "--retries",
      "2",
      "--fragment-retries",
      "2",
      "-o",
      outTemplate,
      `https://www.youtube.com/watch?v=${id}`,
    ];

    const args = ff.available
      ? [
          ...(ff.localDir ? ["--ffmpeg-location", ff.localDir] : []),
          "-f",
          "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best[ext=mp4]/best",
          "--remux-video",
          "m4a",
          ...common,
        ]
      : [
          "-f",
          "bestaudio[ext=m4a]/bestaudio[ext=webm]/best[ext=mp4][protocol^=https]/best[protocol^=https]",
          ...common,
        ];

    return await new Promise((resolve, reject) => {
      const proc = spawn(resolveYtDlp(), args, {
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stderr = "";
      let settled = false;

      const finish = async (err, file) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) {
          await cleanupPartialFiles(targetDir, id);
          reject(err);
        } else {
          if (targetDir === STREAM_DIR) {
            pruneStreamCache().catch(() => {});
          }
          resolve(file);
        }
      };

      const timer = setTimeout(() => {
        killTree(proc.pid);
        finish(
          new Error(`Download timed out after ${Math.round(timeoutMs / 1000)}s`)
        );
      }, timeoutMs);

      proc.stderr.on("data", (d) => {
        if (stderr.length < 4000) stderr += d.toString();
      });

      proc.on("error", (err) => {
        finish(new Error(`Could not start yt-dlp: ${err.message}`));
      });

      proc.on("close", async (code) => {
        if (settled) return;
        const file = await findInDirAsync(targetDir, id);
        if (file && (code === 0 || (await fsp.stat(file)).size > 50000)) {
          finish(null, file);
        } else {
          finish(
            new Error(
              `yt-dlp exited ${code}: ${stderr.slice(0, 240) || "no output"}`
            )
          );
        }
      });
    });
  })();

  downloadPromises.set(key, promise);
  promise.finally(() => downloadPromises.delete(key)).catch(() => {});
  return promise;
}

function ytDlpSearch(query, count = 12) {
  return new Promise((resolve, reject) => {
    const args = [
      `ytsearch${count}:${query}`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
    ];
    const proc = spawn(resolveYtDlp(), args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;

    const finish = (err, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(data);
    };

    const timer = setTimeout(() => {
      killTree(proc.pid);
      finish(new Error("Search timed out"));
    }, 20000);

    proc.stdout.on("data", (d) => {
      if (stdout.length < 2_000_000) stdout += d.toString();
    });
    proc.stderr.on("data", (d) => {
      if (stderr.length < 4000) stderr += d.toString();
    });
    proc.on("error", (err) => finish(err));
    proc.on("close", (code) => {
      if (settled) return;
      if (code !== 0) {
        finish(new Error(stderr || `yt-dlp exited ${code}`));
        return;
      }
      try {
        const parsed = JSON.parse(stdout);
        const entries = (parsed.entries ?? []).filter((e) => e && e.id);
        finish(null, entries);
      } catch (err) {
        finish(err);
      }
    });
  });
}

async function resolveArchiveAudioUrl(identifier) {
  try {
    const res = await fetch(
      `https://archive.org/metadata/${encodeURIComponent(identifier)}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const files = Array.isArray(data?.files) ? data.files : [];
    const audio = files.find((f) => {
      const name = String(f?.name || "").toLowerCase();
      return (
        /\.(mp3|ogg|flac|m4a|opus|wav|aac)$/.test(name) &&
        !/\.(xml|json|txt)$/.test(name)
      );
    });
    if (!audio?.name) return null;
    return `https://archive.org/download/${encodeURIComponent(
      identifier
    )}/${encodeURIComponent(audio.name)}`;
  } catch {
    return null;
  }
}

function proxyImage(targetUrl, res) {
  const client = targetUrl.startsWith("https") ? https : http;
  const req = client.get(
    targetUrl,
    { headers: { "User-Agent": "Mozilla/5.0" } },
    (up) => {
      if (up.statusCode && up.statusCode >= 400) {
        res.statusCode = up.statusCode;
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        up.headers["content-type"] || "image/jpeg"
      );
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Cache-Control", "public, max-age=86400");
      up.pipe(res);
    }
  );
  req.on("error", () => {
    res.statusCode = 502;
    res.end();
  });
}

async function serveAudioFile(filePath, mime, req, res) {
  const stat = await fsp.stat(filePath);
  const range = req.headers.range;
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", mime);
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (range) {
    const match = /bytes=(\d*)-(\d*)/.exec(range);
    let start = match && match[1] ? parseInt(match[1], 10) : 0;
    let end = match && match[2] ? parseInt(match[2], 10) : stat.size - 1;
    if (!Number.isFinite(start) || start < 0) start = 0;
    if (!Number.isFinite(end) || end >= stat.size) end = stat.size - 1;
    if (start > end || start >= stat.size) {
      res.statusCode = 416;
      res.setHeader("Content-Range", `bytes */${stat.size}`);
      res.end();
      return;
    }
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${end}/${stat.size}`);
    res.setHeader("Content-Length", end - start + 1);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.statusCode = 200;
    res.setHeader("Content-Length", stat.size);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
  }
}

function getMime(ext) {
  switch (ext.toLowerCase()) {
    case ".m4a":
    case ".mp4":
      return "audio/mp4";
    case ".webm":
      return "audio/webm";
    case ".mp3":
      return "audio/mpeg";
    case ".flac":
      return "audio/flac";
    case ".wav":
      return "audio/wav";
    case ".ogg":
    case ".opus":
      return "audio/ogg";
    case ".aac":
      return "audio/aac";
    default:
      return "application/octet-stream";
  }
}

function isAllowedLocalPath(filePath) {
  const resolved = path.resolve(filePath);
  for (const root of allowedLocalRoots) {
    const r = path.resolve(root);
    if (resolved === r || resolved.startsWith(r + path.sep)) return true;
  }
  return false;
}

async function scanLocalFolder(dir) {
  const root = path.resolve(dir);
  const stat = await fsp.stat(root).catch(() => null);
  if (!stat || !stat.isDirectory()) {
    throw new Error("Folder not found or unreadable");
  }

  allowedLocalRoots.add(root);
  await saveRoots();

  const mm = await import("music-metadata");
  const files = [];

  const walk = async (current, depth) => {
    if (depth > 8 || files.length >= 500) return;
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (
        entry.isFile() &&
        AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())
      ) {
        files.push(full);
      }
    }
  };

  await walk(root, 0);

  const tracks = [];
  for (const file of files) {
    const ext = path.extname(file).toLowerCase();
    const id =
      "local-" +
      crypto.createHash("sha1").update(file).digest("hex").slice(0, 16);
    let title = path.basename(file, ext);
    let artist = "Local File";
    let duration = 0;
    try {
      const meta = await mm.parseFile(file);
      if (meta.common.title) title = meta.common.title;
      if (meta.common.artist || meta.common.albumArtist) {
        artist = meta.common.artist || meta.common.albumArtist || artist;
      }
      if (meta.format.duration) duration = meta.format.duration;
    } catch {
      // fallback
    }
    tracks.push({
      id,
      title,
      artist,
      duration,
      coverUrl: `/api/local/cover?path=${encodeURIComponent(file)}`,
      audioUrl: `/api/local/stream?path=${encodeURIComponent(file)}`,
      source: "local",
    });
  }
  return tracks;
}

function cleanTrackTitle(raw) {
  return raw
    .replace(
      /\(official\s*(music\s*)?(video|audio|lyric video|visualizer)[^)]*\)/gi,
      ""
    )
    .replace(/\[official\s*(music\s*)?(video|audio)[^\]]*\]/gi, "")
    .replace(/\(shortened version\)/gi, "")
    .replace(/\(lyrics?\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}

function sendError(res, status, publicMessage, err) {
  if (err) console.error("[aura-api]", err);
  sendJson(res, status, { error: publicMessage });
}

export function createAuraApiMiddleware() {
  return async function auraApi(req, res, next) {
    try {
      await rootsReady;
      const url = new URL(req.url || "", "http://localhost");
      // 0. Health check (for Tauri desktop readiness probe)
if (url.pathname === "/api/health") {
  sendJson(res, 200, { ok: true, service: "aura-music-api" });
  return;
}

      // 1. Search
      if (url.pathname === "/api/search") {
        const q = url.searchParams.get("q")?.trim();
        if (!q) {
          sendError(res, 400, "Missing query");
          return;
        }
        try {
          const entries = await ytDlpSearch(q, 12);
          const results = await Promise.all(
            entries.map(async (e) => ({
              id: e.id,
              title: e.title || "Untitled",
              artist: e.uploader || e.channel || "Unknown Artist",
              duration: e.duration ?? 0,
              coverUrl: `/api/cover/${e.id}`,
              audioUrl: `/api/stream/${e.id}`,
              source: "youtube",
              cached: Boolean(await findInDirAsync(OFFLINE_DIR, e.id)),
            }))
          );
          sendJson(res, 200, { results });
        } catch (err) {
          sendError(res, 500, "Search failed. Try again.", err);
        }
        return;
      }

      // 2. Radio
      if (url.pathname === "/api/radio") {
        const seed =
          url.searchParams.get("seed")?.trim() || "chill electronic music";
        try {
          const entries = await ytDlpSearch(`${seed} mix radio`, 12);
          const results = await Promise.all(
            entries.map(async (e) => ({
              id: e.id,
              title: e.title || "Untitled",
              artist: e.uploader || e.channel || "Radio",
              duration: e.duration ?? 0,
              coverUrl: `/api/cover/${e.id}`,
              audioUrl: `/api/stream/${e.id}`,
              source: "youtube",
              cached: Boolean(await findInDirAsync(OFFLINE_DIR, e.id)),
            }))
          );
          sendJson(res, 200, { results });
        } catch (err) {
          sendError(res, 500, "Radio mix failed. Try again.", err);
        }
        return;
      }

      // 3. Internet Archive search with real audio URL resolution
      if (url.pathname === "/api/archive/search") {
        const q = url.searchParams.get("q")?.trim() || "music";
        try {
          const api = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
            `(${q}) AND mediatype:(audio)`
          )}&fl[]=identifier&fl[]=title&fl[]=creator&rows=10&output=json`;
          const r = await fetch(api, { signal: AbortSignal.timeout(12000) });
          const data = await r.json();
          const docs = (data?.response?.docs ?? []).slice(0, 10);
          const resolved = await Promise.all(
            docs.map(async (d) => {
              const audioUrl = await resolveArchiveAudioUrl(d.identifier);
              if (!audioUrl) return null;
              return {
                id: `ia-${d.identifier}`,
                title: d.title || d.identifier,
                artist: Array.isArray(d.creator)
                  ? d.creator[0]
                  : d.creator || "Internet Archive",
                coverUrl: `https://archive.org/services/img/${d.identifier}`,
                audioUrl,
                source: "archive",
                cached: true,
              };
            })
          );
          sendJson(res, 200, { results: resolved.filter(Boolean) });
        } catch (err) {
          sendError(res, 502, "Internet Archive search failed.", err);
        }
        return;
      }

      // 4. Cover proxy
      if (url.pathname.startsWith("/api/cover/")) {
        const id = url.pathname.replace("/api/cover/", "").split("?")[0];
        if (!SAFE_ID_RE.test(id)) {
          sendError(res, 400, "Invalid cover id");
          return;
        }
        proxyImage(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, res);
        return;
      }

      // 5. Batch cached status
      if (url.pathname === "/api/cached/batch") {
        const ids = (url.searchParams.get("ids") || "")
          .split(",")
          .map((s) => s.trim())
          .filter((id) => SAFE_ID_RE.test(id));
        const results = {};
        await Promise.all(
          ids.map(async (id) => {
            results[id] = Boolean(await findInDirAsync(OFFLINE_DIR, id));
          })
        );
        sendJson(res, 200, { results });
        return;
      }

      // 6. Single cached status
      if (url.pathname.startsWith("/api/cached/")) {
        const id = url.pathname.replace("/api/cached/", "");
        if (!SAFE_ID_RE.test(id)) {
          sendError(res, 400, "Invalid id");
          return;
        }
        sendJson(res, 200, {
          cached: Boolean(await findInDirAsync(OFFLINE_DIR, id)),
        });
        return;
      }

      // 7. Stream cleanup (manual only; not called on track change)
      if (url.pathname === "/api/stream/cleanup") {
        await ensureDir(STREAM_DIR);
        try {
          const files = await fsp.readdir(STREAM_DIR);
          await Promise.all(
            files
              .filter((f) => !f.startsWith("."))
              .map((f) => fsp.unlink(path.join(STREAM_DIR, f)).catch(() => {}))
          );
        } catch {
          // ignore
        }
        sendJson(res, 200, { ok: true });
        return;
      }

      // 8. Stream (offline -> stream cache -> download)
      if (url.pathname.startsWith("/api/stream/")) {
        const id = url.pathname.replace("/api/stream/", "").split("?")[0];
        if (!SAFE_ID_RE.test(id)) {
          sendError(res, 400, "Invalid stream id");
          return;
        }
        try {
          let filePath = await findInDirAsync(OFFLINE_DIR, id);
          if (!filePath) filePath = await findInDirAsync(STREAM_DIR, id);
          if (!filePath) {
            filePath = await downloadToDir(id, STREAM_DIR, 25000);
          }
          await serveAudioFile(
            filePath,
            getMime(path.extname(filePath)),
            req,
            res
          );
        } catch (err) {
          sendError(res, 504, "Could not load audio stream.", err);
        }
        return;
      }

      // 9. Offline list
      if (url.pathname === "/api/offline/list") {
        try {
          await ensureDir(OFFLINE_DIR);
          const entries = await fsp.readdir(OFFLINE_DIR, {
            withFileTypes: true,
          });
          const files = [];
          for (const e of entries) {
            if (!e.isFile() || e.name.startsWith(".")) continue;
            const full = path.join(OFFLINE_DIR, e.name);
            try {
              const st = await fsp.stat(full);
              files.push({
                id: e.name.replace(/\.[^.]+$/, ""),
                fileName: e.name,
                size: st.size,
                modified: st.mtimeMs,
              });
            } catch {
              // ignore
            }
          }
          files.sort((a, b) => b.modified - a.modified);
          sendJson(res, 200, { files });
        } catch (err) {
          sendError(res, 500, "Could not list offline downloads.", err);
        }
        return;
      }

      // 10. Offline delete
      if (url.pathname.startsWith("/api/offline/delete/")) {
        const id = url.pathname.replace("/api/offline/delete/", "");
        if (!SAFE_ID_RE.test(id)) {
          sendError(res, 400, "Invalid offline id");
          return;
        }
        try {
          await ensureDir(OFFLINE_DIR);
          let deleted = false;
          await Promise.all(
            CACHE_EXTS.map(async (ext) => {
              const p = path.join(OFFLINE_DIR, `${id}${ext}`);
              try {
                await fsp.unlink(p);
                deleted = true;
              } catch {
                // not present
              }
            })
          );
          sendJson(res, 200, { deleted });
        } catch (err) {
          sendError(res, 500, "Could not delete offline track.", err);
        }
        return;
      }

      // 11. Offline download
      if (url.pathname.startsWith("/api/offline/download/")) {
        const id = url.pathname.replace("/api/offline/download/", "");
        if (!SAFE_ID_RE.test(id)) {
          sendError(res, 400, "Invalid offline id");
          return;
        }
        try {
          const tempFile = await findInDirAsync(STREAM_DIR, id);
          let dest;
          if (tempFile) {
            await ensureDir(OFFLINE_DIR);
            dest = path.join(OFFLINE_DIR, path.basename(tempFile));
            await fsp.copyFile(tempFile, dest);
          } else {
            dest = await downloadToDir(id, OFFLINE_DIR, 120000);
          }
          const st = await fsp.stat(dest);
          sendJson(res, 200, { id, size: st.size });
        } catch (err) {
          sendError(res, 500, "Download failed.", err);
        }
        return;
      }

      // 12. Local scan
      if (url.pathname === "/api/local/scan") {
        const dir = url.searchParams.get("dir")?.trim();
        if (!dir) {
          sendError(res, 400, "Missing folder path");
          return;
        }
        try {
          const tracks = await scanLocalFolder(dir);
          sendJson(res, 200, { tracks });
        } catch (err) {
          sendError(res, 400, "Folder not found or unreadable.", err);
        }
        return;
      }

      // 13. Local audio stream
      if (url.pathname === "/api/local/stream") {
        const file = url.searchParams.get("path");
        if (!file || !isAllowedLocalPath(file)) {
          sendError(res, 403, "Path not allowed");
          return;
        }
        if (!AUDIO_EXTS.has(path.extname(file).toLowerCase())) {
          sendError(res, 403, "Unsupported file");
          return;
        }
        try {
          await serveAudioFile(file, getMime(path.extname(file)), req, res);
        } catch (err) {
          sendError(res, 404, "File not found", err);
        }
        return;
      }

      // 14. Local cover
      if (url.pathname === "/api/local/cover") {
        const file = url.searchParams.get("path");
        if (!file || !isAllowedLocalPath(file)) {
          sendError(res, 403, "Path not allowed");
          return;
        }
        if (!AUDIO_EXTS.has(path.extname(file).toLowerCase())) {
          sendError(res, 403, "Unsupported file");
          return;
        }
        try {
          const mm = await import("music-metadata");
          const meta = await mm.parseFile(file);
          const pic = meta.common.picture?.[0];
          if (pic) {
            res.setHeader("Content-Type", pic.format || "image/jpeg");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.end(Buffer.from(pic.data));
            return;
          }
        } catch {
          // fallback
        }
        res.writeHead(302, {
          Location:
            "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80",
        });
        res.end();
        return;
      }

      // 15. Lyrics
      if (url.pathname === "/api/lyrics") {
        const rawArtist = url.searchParams.get("artist") || "";
        const rawTitle = url.searchParams.get("title") || "";
        const duration = Number(url.searchParams.get("duration") || "0");

        const title = cleanTrackTitle(rawTitle);
        let artist = rawArtist;
        let queryTitle = title;
        const dashIdx = title.indexOf(" - ");
        if (dashIdx > 0) {
          const maybeArtist = title.slice(0, dashIdx).trim();
          const maybeSong = title.slice(dashIdx + 3).trim();
          if (maybeSong.length > 1) {
            artist = maybeArtist || artist;
            queryTitle = maybeSong;
          }
        }

        const headers = { "User-Agent": "AuraMusic/1.0 (private-use)" };
        try {
          let syncedLyrics = null;
          let plainLyrics = null;

          if (artist && queryTitle) {
            const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
              artist
            )}&track_name=${encodeURIComponent(queryTitle)}${
              duration > 5 ? `&duration=${Math.round(duration)}` : ""
            }`;
            const getRes = await fetch(getUrl, {
              headers,
              signal: AbortSignal.timeout(8000),
            });
            if (getRes.ok) {
              const d = await getRes.json();
              syncedLyrics = d?.syncedLyrics ?? null;
              plainLyrics = d?.plainLyrics ?? null;
            }
          }

          if (!syncedLyrics) {
            const searchUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(
              queryTitle
            )}&artist_name=${encodeURIComponent(artist)}`;
            const sRes = await fetch(searchUrl, {
              headers,
              signal: AbortSignal.timeout(8000),
            });
            if (sRes.ok) {
              const arr = await sRes.json();
              const hit = arr?.find((x) => x?.syncedLyrics) ?? arr?.[0] ?? null;
              if (hit) {
                syncedLyrics = hit.syncedLyrics ?? null;
                plainLyrics = plainLyrics ?? hit.plainLyrics ?? null;
              }
            }
          }

          if (!syncedLyrics) {
            const qUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(
              `${artist} ${queryTitle}`.trim()
            )}`;
            const qRes = await fetch(qUrl, {
              headers,
              signal: AbortSignal.timeout(8000),
            });
            if (qRes.ok) {
              const arr = await qRes.json();
              const hit = arr?.find((x) => x?.syncedLyrics) ?? arr?.[0] ?? null;
              if (hit) {
                syncedLyrics = hit.syncedLyrics ?? null;
                plainLyrics = plainLyrics ?? hit.plainLyrics ?? null;
              }
            }
          }

          sendJson(res, 200, { syncedLyrics, plainLyrics });
        } catch (err) {
          sendError(res, 502, "Lyrics unavailable.", err);
        }
        return;
      }

      if (typeof next === "function") next();
      else sendError(res, 404, "Not found");
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, 500, "Internal server error.", err);
      } else {
        try {
          res.end();
        } catch {}
      }
    }
  };
}