import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import https from "node:https";
import http from "node:http";

const STREAM_DIR = path.resolve(process.cwd(), ".stream-cache");
const OFFLINE_DIR = path.resolve(process.cwd(), ".offline-cache");
const BIN_DIR = path.resolve(process.cwd(), "bin");
const YTDLP = path.join(BIN_DIR, "yt-dlp.exe");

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

const downloadPromises = new Map<string, Promise<string>>();
let ffmpegAvailable: boolean | null = null;

function hasFFmpeg(): boolean {
  if (ffmpegAvailable !== null) return ffmpegAvailable;
  for (const bin of [path.join(BIN_DIR, "ffmpeg.exe"), "ffmpeg"]) {
    try {
      if (spawnSync(bin, ["-version"], { stdio: "ignore" }).status === 0) {
        ffmpegAvailable = true;
        return true;
      }
    } catch {
      // try next
    }
  }
  ffmpegAvailable = false;
  return false;
}

function ensureDir(dir: string) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function findInDir(dir: string, id: string): string | null {
  ensureDir(dir);
  for (const ext of CACHE_EXTS) {
    const p = path.join(dir, `${id}${ext}`);
    if (fs.existsSync(p) && fs.statSync(p).size > 1000) return p;
  }
  return null;
}

function cleanupPartialFiles(dir: string, id: string) {
  ensureDir(dir);
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith(id) && (f.endsWith(".part") || f.endsWith(".ytdl"))) {
        try {
          fs.unlinkSync(path.join(dir, f));
        } catch {}
      }
    }
  } catch {}
}

function killProcessTree(pid: number | undefined) {
  if (!pid) return;
  if (process.platform === "win32") {
    try {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], {
        stdio: "ignore",
      });
    } catch {}
  } else {
    try {
      process.kill(pid, "SIGKILL");
    } catch {}
  }
}

function downloadToDir(
  id: string,
  targetDir: string,
  timeoutMs = 40000
): Promise<string> {
  const existing = findInDir(targetDir, id);
  if (existing) return Promise.resolve(existing);

  const key = `${targetDir}:${id}`;
  const inFlight = downloadPromises.get(key);
  if (inFlight) return inFlight;

  ensureDir(targetDir);
  const promise = new Promise<string>((resolve, reject) => {
    const outTemplate = path.join(targetDir, `${id}.%(ext)s`);
    const useFFmpeg = hasFFmpeg();

    const commonArgs = [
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

    const args = useFFmpeg
      ? [
          "--ffmpeg-location",
          fs.existsSync(path.join(BIN_DIR, "ffmpeg.exe"))
            ? BIN_DIR
            : process.cwd(),
          "-f",
          "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best[ext=mp4]/best",
          "--remux-video",
          "m4a",
          ...commonArgs,
        ]
      : [
          "-f",
          "best[ext=mp4][protocol^=https]/best[protocol^=https]/best",
          ...commonArgs,
        ];

    const proc = spawn(YTDLP, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stderr = "";
    let settled = false;

    const finish = (err: Error | null, file?: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      downloadPromises.delete(key);
      if (err) {
        cleanupPartialFiles(targetDir, id);
        reject(err);
      } else if (file) {
        resolve(file);
      }
    };

    const timer = setTimeout(() => {
      killProcessTree(proc.pid);
      finish(
        new Error(`yt-dlp timed out after ${Math.round(timeoutMs / 1000)}s`)
      );
    }, timeoutMs);

    proc.stderr.on("data", (d) => {
      if (stderr.length < 4000) stderr += d.toString();
    });

    proc.on("error", (err) => {
      finish(new Error(`Failed to spawn yt-dlp: ${err.message}`));
    });

    proc.on("close", (code) => {
      if (settled) return;
      const file = findInDir(targetDir, id);
      if (file && (code === 0 || fs.statSync(file).size > 50000)) {
        finish(null, file);
      } else {
        finish(
          new Error(
            `yt-dlp exited (${code}): ${stderr.slice(0, 260) || "no output"}`
          )
        );
      }
    });
  });

  downloadPromises.set(key, promise);
  return promise;
}

function ytDlpSearch(query: string, count = 12): Promise<any[]> {
  return new Promise((resolve, reject) => {
    const args = [
      `ytsearch${count}:${query}`,
      "--flat-playlist",
      "--dump-single-json",
      "--no-warnings",
    ];
    const proc = spawn(YTDLP, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    proc.stdout.on("data", (d) => (stdout += d.toString()));
    proc.stderr.on("data", (d) => (stderr += d.toString()));
    proc.on("error", (err) => reject(err));
    proc.on("close", (code) => {
      if (code !== 0) return reject(new Error(stderr || `yt-dlp exited ${code}`));
      try {
        const parsed = JSON.parse(stdout);
        resolve((parsed.entries ?? []).filter((e: any) => e && e.id));
      } catch (err) {
        reject(err);
      }
    });
  });
}

function proxyImage(targetUrl: string, res: import("node:http").ServerResponse) {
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

function serveAudioFile(
  filePath: string,
  mime: string,
  req: import("node:http").IncomingMessage,
  res: import("node:http").ServerResponse
) {
  const stat = fs.statSync(filePath);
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
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.statusCode = 200;
    res.setHeader("Content-Length", stat.size);
    if (req.method === "HEAD") return res.end();
    fs.createReadStream(filePath).pipe(res);
  }
}

function getMime(ext: string): string {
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

async function scanLocalFolder(dir: string) {
  const root = path.resolve(dir);
  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    throw new Error(`Folder not found: ${root}`);
  }
  const mm = await import("music-metadata");
  const files: string[] = [];
  const walk = (cur: string, depth: number) => {
    if (depth > 8 || files.length >= 500) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(cur, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(cur, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (
        entry.isFile() &&
        AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())
      ) {
        files.push(full);
      }
    }
  };
  walk(root, 0);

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
    } catch {}
    tracks.push({
      id,
      title,
      artist,
      duration,
      coverUrl: `/api/local/cover?path=${encodeURIComponent(file)}`,
      audioUrl: `/api/local/stream?path=${encodeURIComponent(file)}`,
      source: "local" as const,
    });
  }
  return tracks;
}

function cleanTrackTitle(raw: string): string {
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

function auraApiPlugin(): Plugin {
  return {
    name: "aura-music-api",
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url || "", "http://localhost");

        // 1. YouTube Search
        if (url.pathname === "/api/search") {
          const q = url.searchParams.get("q")?.trim();
          if (!q) {
            res.statusCode = 400;
            res.end("Missing query");
            return;
          }
          try {
            const entries = await ytDlpSearch(q, 12);
            const results = entries.map((e) => ({
              id: e.id,
              title: e.title || "Untitled",
              artist: e.uploader || e.channel || "Unknown Artist",
              duration: e.duration ?? 0,
              coverUrl: `/api/cover/${e.id}`,
              audioUrl: `/api/stream/${e.id}`,
              source: "youtube" as const,
            }));
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ results }));
          } catch (err) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        // 2. Radio
        if (url.pathname === "/api/radio") {
          const seed =
            url.searchParams.get("seed")?.trim() || "chill electronic music";
          try {
            const entries = await ytDlpSearch(`${seed} mix radio`, 12);
            const results = entries.map((e) => ({
              id: e.id,
              title: e.title || "Untitled",
              artist: e.uploader || e.channel || "Radio",
              duration: e.duration ?? 0,
              coverUrl: `/api/cover/${e.id}`,
              audioUrl: `/api/stream/${e.id}`,
              source: "youtube" as const,
            }));
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ results }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        // 3. Internet Archive
        if (url.pathname === "/api/archive/search") {
          const q = url.searchParams.get("q")?.trim() || "music";
          try {
            const api = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
              `(${q}) AND mediatype:(audio)`
            )}&fl[]=identifier&fl[]=title&fl[]=creator&rows=10&output=json`;
            const r = await fetch(api);
            const data: any = await r.json();
            const docs = data?.response?.docs ?? [];
            const results = docs.map((d: any) => ({
              id: `ia-${d.identifier}`,
              title: d.title || d.identifier,
              artist: Array.isArray(d.creator)
                ? d.creator[0]
                : d.creator || "Internet Archive",
              coverUrl: `https://archive.org/services/img/${d.identifier}`,
              audioUrl: `https://archive.org/download/${d.identifier}/${d.identifier}.mp3`,
              source: "archive" as const,
            }));
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ results }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        // 4. Cover proxy
        if (url.pathname.startsWith("/api/cover/")) {
          const id = url.pathname.replace("/api/cover/", "").split("?")[0];
          proxyImage(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, res);
          return;
        }

        // 5. Stream (offline cache first, else temporary stream cache)
        if (url.pathname.startsWith("/api/stream/")) {
          const id = url.pathname.replace("/api/stream/", "").split("?")[0];
          try {
            const offline = findInDir(OFFLINE_DIR, id);
            const filePath =
              offline ?? (await downloadToDir(id, STREAM_DIR, 35000));
            serveAudioFile(filePath, getMime(path.extname(filePath)), req, res);
          } catch (err) {
            console.error("Stream error:", err);
            res.statusCode = 504;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        // 6. Cleanup temp streams
        if (url.pathname === "/api/stream/cleanup") {
          ensureDir(STREAM_DIR);
          for (const f of fs.readdirSync(STREAM_DIR)) {
            if (f.startsWith(".")) continue;
            try {
              fs.unlinkSync(path.join(STREAM_DIR, f));
            } catch {}
          }
          res.end(JSON.stringify({ ok: true }));
          return;
        }

        // 7. Offline status
        if (url.pathname.startsWith("/api/cached/")) {
          const id = url.pathname.replace("/api/cached/", "");
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ cached: Boolean(findInDir(OFFLINE_DIR, id)) }));
          return;
        }

        // 8. Offline list
        if (url.pathname === "/api/offline/list") {
          ensureDir(OFFLINE_DIR);
          const files = fs
            .readdirSync(OFFLINE_DIR)
            .filter((f) => !f.startsWith("."))
            .map((fileName) => {
              const full = path.join(OFFLINE_DIR, fileName);
              const stat = fs.statSync(full);
              return {
                id: fileName.replace(/\.[^.]+$/, ""),
                fileName,
                size: stat.size,
                modified: stat.mtimeMs,
              };
            })
            .sort((a, b) => b.modified - a.modified);
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ files }));
          return;
        }

        // 9. Offline delete
        if (url.pathname.startsWith("/api/offline/delete/")) {
          const id = url.pathname.replace("/api/offline/delete/", "");
          ensureDir(OFFLINE_DIR);
          let deleted = false;
          for (const ext of CACHE_EXTS) {
            const p = path.join(OFFLINE_DIR, `${id}${ext}`);
            if (fs.existsSync(p)) {
              fs.unlinkSync(p);
              deleted = true;
            }
          }
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify({ deleted }));
          return;
        }

        // 10. Offline download
        if (url.pathname.startsWith("/api/offline/download/")) {
          const id = url.pathname.replace("/api/offline/download/", "");
          try {
            const tempFile = findInDir(STREAM_DIR, id);
            let dest: string;
            if (tempFile) {
              ensureDir(OFFLINE_DIR);
              dest = path.join(OFFLINE_DIR, path.basename(tempFile));
              fs.copyFileSync(tempFile, dest);
            } else {
              dest = await downloadToDir(id, OFFLINE_DIR, 120000);
            }
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ id, size: fs.statSync(dest).size }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        // 11. Local folder
        if (url.pathname === "/api/local/scan") {
          const dir = url.searchParams.get("dir")?.trim();
          if (!dir) {
            res.statusCode = 400;
            res.end("Missing dir");
            return;
          }
          try {
            const tracks = await scanLocalFolder(dir);
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ tracks }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }
        if (url.pathname === "/api/local/stream") {
          const file = url.searchParams.get("path");
          if (!file || !fs.existsSync(file)) {
            res.statusCode = 404;
            res.end();
            return;
          }
          serveAudioFile(file, getMime(path.extname(file)), req, res);
          return;
        }
        if (url.pathname === "/api/local/cover") {
          const file = url.searchParams.get("path");
          if (!file || !fs.existsSync(file)) {
            res.statusCode = 404;
            res.end();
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
          } catch {}
          res.writeHead(302, {
            Location:
              "https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500&q=80",
          });
          res.end();
          return;
        }

        // 12. Lyrics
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
            let syncedLyrics: string | null = null;
            let plainLyrics: string | null = null;

            if (artist && queryTitle) {
              const getUrl = `https://lrclib.net/api/get?artist_name=${encodeURIComponent(
                artist
              )}&track_name=${encodeURIComponent(queryTitle)}${
                duration > 5 ? `&duration=${Math.round(duration)}` : ""
              }`;
              const getRes = await fetch(getUrl, { headers });
              if (getRes.ok) {
                const d: any = await getRes.json();
                syncedLyrics = d?.syncedLyrics ?? null;
                plainLyrics = d?.plainLyrics ?? null;
              }
            }

            if (!syncedLyrics) {
              const searchUrl = `https://lrclib.net/api/search?track_name=${encodeURIComponent(
                queryTitle
              )}&artist_name=${encodeURIComponent(artist)}`;
              const sRes = await fetch(searchUrl, { headers });
              if (sRes.ok) {
                const arr = (await sRes.json()) as any[];
                const hit =
                  arr?.find((x) => x?.syncedLyrics) ?? arr?.[0] ?? null;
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
              const qRes = await fetch(qUrl, { headers });
              if (qRes.ok) {
                const arr = (await qRes.json()) as any[];
                const hit =
                  arr?.find((x) => x?.syncedLyrics) ?? arr?.[0] ?? null;
                if (hit) {
                  syncedLyrics = hit.syncedLyrics ?? null;
                  plainLyrics = plainLyrics ?? hit.plainLyrics ?? null;
                }
              }
            }

            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ syncedLyrics, plainLyrics }));
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: String(err) }));
          }
          return;
        }

        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), auraApiPlugin()],
  server: { host: true, port: 5173, strictPort: true },
});