import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import https from "node:https";
import http from "node:http";
import { pipeline } from "node:stream/promises";
import { execFile, spawn } from "node:child_process";
import { isAllowedRequest } from "./security.mjs";
import { awayAddress, lanAddress } from "./net.mjs";
import { secureAddress } from "./tailscale.mjs";
import { createConnect } from "./connect.mjs";
import { createJam, readJson } from "./jam.mjs";
import { archiveQuality, localQuality, pickArchiveFile } from "./quality.mjs";
import { createMusicBrainz } from "./credits.mjs";
import { QuotaError, translateLines } from "./translate.mjs";
import { findConcerts } from "./concerts.mjs";
import { captionsToLrc, captionTrack, choose, lookups, songFrom } from "./lyrics.mjs";
import { createDiscover, episodeExtension, episodeId } from "./discover.mjs";
import { videoChapters } from "./chapters.mjs";
import { createKeepAwake } from "./awake.mjs";
import { createDeviceSave } from "./device-save.mjs";
import { BOOK_ID, createBooks } from "./books.mjs";
import { createSegments } from "./segments.mjs";
import { createSavedLyrics } from "./saved-lyrics.mjs";
import { ANNOUNCE, announced, rangeOf, serveArriving } from "./arriving.mjs";
import { fetchUnpacked, unpackedCopy } from "./unpacked.mjs";
import { BusyError, createLimiter, createTtlCache, mapWithConcurrency } from "./limit.mjs";

const STREAM_DIR = path.resolve(process.cwd(), ".stream-cache");
const OFFLINE_DIR = path.resolve(process.cwd(), ".offline-cache");
const LYRICS_DIR = path.resolve(process.cwd(), ".lyrics-cache");
/** A downloaded audiobook chapter's name among the downloads. */
const CHAPTER_ID = /^book-[a-z0-9]{1,13}$/;
// Small versions, fetched while a phone is saving its data plan.
const LIGHT_DIR = path.join(STREAM_DIR, "low");
// Opus (about 160 kbit/s) is the best sound YouTube offers without paying.
const BEST = "bestaudio[acodec^=opus]/bestaudio[ext=m4a]/bestaudio/best[ext=mp4][protocol^=https]/best[protocol^=https]";
// Roughly half as much to download.
const LIGHT = `bestaudio[acodec^=opus][abr<=80]/bestaudio[abr<=80]/worstaudio/${BEST}`;
// iPhones and iPads get AAC: it plays everywhere there, locked screen included.
const APPLE_DIR = path.join(STREAM_DIR, "m4a");
const APPLE_LIGHT_DIR = path.join(LIGHT_DIR, "m4a");
const APPLE_BEST = "bestaudio[ext=m4a]/best[ext=mp4][protocol^=https]/best[protocol^=https]";
const APPLE_LIGHT = `bestaudio[ext=m4a][abr<=80]/${APPLE_BEST}`;
const APPLE_PLAYS = new Set([".m4a", ".mp4", ".mp3"]);
// The picture only, up to 480p: the sound stays with the song already playing.
const VIDEO_DIR = path.join(STREAM_DIR, "video");
const VIDEO = "bestvideo[ext=mp4][vcodec^=avc1][height<=480]/best[ext=mp4][height<=480][protocol^=https]/18";
const FORMATS = new Map([[LIGHT_DIR, LIGHT], [APPLE_DIR, APPLE_BEST], [APPLE_LIGHT_DIR, APPLE_LIGHT], [VIDEO_DIR, VIDEO]]);
// The installed Windows version keeps programs apart from your data.
const BIN_DIR = path.resolve(process.env.MONKEY_BIN_DIR || path.join(process.cwd(), "bin"));
const ROOTS_FILE = path.resolve(process.cwd(), ".local-roots.json");

const AUDIO_EXTS = new Set([
  ".mp3", ".flac", ".m4a", ".mp4", ".wav", ".ogg", ".opus", ".aac",
]);
const CACHE_EXTS = [".m4a", ".mp4", ".mp3", ".webm", ".opus"];

const MAX_SCAN_FILES = 2000;
const MAX_IMPORT_TRACKS = 500;

const downloadPromises = new Map();
/** For each song coming in: settles once yt-dlp has said how big it is. */
const arrivals = new Map();
function arrival(key) {
  let entry = arrivals.get(key);
  if (!entry) {
    let tell;
    const told = new Promise((resolve) => (tell = resolve));
    entry = { told, tell };
    arrivals.set(key, entry);
  }
  return entry;
}
// The folders a player waits on; a download kept for later is only served whole.
const WAITED_ON = new Set([STREAM_DIR, LIGHT_DIR]);
const activeChildren = new Set();

// yt-dlp is heavy, so cap how many run at once.
const searchLimit = createLimiter(3);
// Chapters are worth having, never worth holding up a search or a song for.
const chapterLimit = createLimiter(1, { newestFirst: true, maxQueue: 10 });
const streamLimit = createLimiter(3, { newestFirst: true });
const offlineLimit = createLimiter(3);
const searchCache = createTtlCache({ ttlMs: 5 * 60 * 1000, max: 100 });
const captionsCache = createTtlCache({ ttlMs: 60 * 60 * 1000, max: 100 });
const lyricsCache = createTtlCache({ ttlMs: 60 * 60 * 1000, max: 300 });
const allowedLocalRoots = new Set();
const SAFE_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

let ytdlpResolved = null;
let ffmpegResolved = null;

const rootsReady = (async () => {
  try {
    const raw = await fsp.readFile(ROOTS_FILE, "utf8");
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      const listed = arr.filter((r) => typeof r === "string" && r.trim()).map((r) => path.resolve(r));
      const kept = listed.filter((root) => !isDeleted(root));
      kept.forEach((root) => allowedLocalRoots.add(root));
      if (kept.length !== listed.length) await saveRoots();
    }
  } catch {}
})();

/**
 * A scanned folder that was deleted or renamed. One that is only out of reach
 * (a USB drive or network folder not connected) is not: its parent is missing too.
 */
export function isDeleted(root) {
  return !fs.existsSync(root) && path.dirname(root) !== root && fs.existsSync(path.dirname(root));
}

async function saveRoots() {
  try {
    await fsp.writeFile(ROOTS_FILE, JSON.stringify([...allowedLocalRoots], null, 2), "utf8");
  } catch {}
}

/** The unpacked copy, which starts much sooner on Windows. */
let unpacked = null;

const resolveYtDlp = () => unpacked ?? bundledYtDlp();

function bundledYtDlp() {
  if (ytdlpResolved) return ytdlpResolved;
  const localNames = process.platform === "win32" ? ["yt-dlp.exe", "yt-dlp"] : ["yt-dlp"];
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
  ffmpegResolved ??= (async () => {
    const localNames = process.platform === "win32" ? ["ffmpeg.exe", "ffmpeg"] : ["ffmpeg"];
    if (localNames.some((name) => fs.existsSync(path.join(BIN_DIR, name)))) {
      return { available: true, localDir: BIN_DIR };
    }
    // Asked without blocking: everyone else keeps being served meanwhile.
    const found = await new Promise((done) =>
      execFile("ffmpeg", ["-version"], { windowsHide: true, timeout: 10_000 }, (err) => done(!err))
    );
    return { available: found, localDir: null };
  })();
  return ffmpegResolved;
}

function killTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    } else {
      // Negative pid = the whole process group, so ffmpeg dies with yt-dlp.
      process.kill(-pid, "SIGKILL");
    }
  } catch {}
}

// Newer yt-dlp needs a JavaScript engine to read YouTube and only looks for
// Deno by itself. Point it at the Node.js that is already running Monkey Music.
let runtimeArgs = [];
let runtimeChecked = null;
function checkJsRuntime() {
  runtimeChecked ??= new Promise((resolve) => {
    // A packaged build (process.pkg) has no separate node program to point at.
    if (process.pkg) return resolve();
    execFile(resolveYtDlp(), ["--help"], { windowsHide: true, timeout: 30000, maxBuffer: 4_000_000 }, (err, stdout) => {
      if (String(stdout).includes("--js-runtimes")) runtimeArgs = ["--js-runtimes", `node:${process.execPath}`];
      resolve();
    });
  });
  return runtimeChecked;
}

// While yt-dlp replaces itself, nothing else may start it.
let updating = Promise.resolve();
let underWay = null;

/** Waits until yt-dlp can be started: not being updated, and looked over. */
export async function downloaderReady() {
  await updating;
  await checkJsRuntime();
}

/** Lets the runs in progress finish, updates yt-dlp, then lets new ones start. */
export function updateYtDlp(run = execFile) {
  if (underWay) return underWay;
  underWay = updating = (async () => {
    while (activeChildren.size) await new Promise((r) => setTimeout(r, 500));
    return new Promise((done) =>
      // The unpacked copy cannot update itself; it is fetched anew instead.
      run(bundledYtDlp(), ["--ignore-config", "-U"], { windowsHide: true, timeout: 120_000 }, (err) => {
        // The new one may understand, or need, what the old one did not.
        if (!err) {
          runtimeChecked = null;
          runtimeArgs = [];
        }
        done(!err);
      })
    );
    // A program that cannot even be started (locked by a virus scanner, say)
    // is a failed update, not something every later search has to fail on.
  })()
    .catch(() => false)
    .finally(() => (underWay = null));
  return updating;
}

let freshening = false;

/** YouTube changes often: once a week, for as long as the server runs. */
export function keepYtDlpFresh(stamp, run) {
  const check = async () => {
    let last = 0;
    try {
      last = Number(fs.readFileSync(stamp, "utf8")) || 0;
    } catch {}
    if (freshening || Date.now() - last < 7 * 24 * 60 * 60 * 1000) return;
    freshening = true;
    try {
      // Remembered only once it has worked: a failure (offline) is tried again.
      if (await updateYtDlp(run)) fs.writeFileSync(stamp, String(Date.now()));
    } catch {
      // The stamp could not be written: it is simply checked again.
    } finally {
      freshening = false;
    }
  };
  check();
  setInterval(check, 6 * 60 * 60 * 1000).unref();
}

/**
 * On Windows with the one-file program here: has the unpacked copy fetched and
 * used, looking for a newer one once a day.
 */
export function keepUnpacked(dir, { platform = process.platform, fetch = fetchUnpacked, delay = 5000 } = {}) {
  if (platform !== "win32" || !fs.existsSync(path.join(BIN_DIR, "yt-dlp.exe"))) return false;
  const use = (file) => {
    if (file === unpacked) return;
    unpacked = file;
    runtimeChecked = null;
    runtimeArgs = [];
  };
  use(unpackedCopy(dir));
  const check = () =>
    fetch(dir).then(use, (err) => console.error("[monkey-server] unpacked yt-dlp:", err.message));
  // Not at once: whatever was opened to be played comes first.
  setTimeout(check, delay).unref();
  setInterval(check, 24 * 60 * 60 * 1000).unref();
  return true;
}

function spawnYtDlp(args) {
  const program = resolveYtDlp();
  const proc = spawn(program, ["--ignore-config", ...runtimeArgs, ...args], {
    stdio: ["ignore", "pipe", "pipe"],
    detached: process.platform !== "win32",
    windowsHide: true,
  });
  activeChildren.add(proc);
  const forget = () => activeChildren.delete(proc);
  proc.on("close", forget);
  proc.on("error", () => {
    forget();
    // It would not start (removed by a virus scanner, say): back to the other.
    if (program === unpacked) unpacked = null;
  });
  return proc;
}

/** Stop every yt-dlp still running (used when the server exits). */
export function killAllChildren() {
  for (const proc of activeChildren) killTree(proc.pid);
  activeChildren.clear();
}

process.once("exit", killAllChildren);

async function ensureDir(dir) {
  await fsp.mkdir(dir, { recursive: true }).catch(() => {});
}

async function findInDirAsync(dir, id) {
  for (const ext of CACHE_EXTS) {
    const p = path.join(dir, `${id}${ext}`);
    try {
      const st = await fsp.stat(p);
      if (st.isFile() && st.size > 1000) return p;
    } catch {}
  }
  return null;
}

/** Which of these songs are saved, with one look at the folder for all of them. */
async function savedAmong(ids) {
  const names = new Set(await fsp.readdir(OFFLINE_DIR).catch(() => []));
  const found = new Set();
  await Promise.all(
    ids.map(async (id) => {
      for (const ext of CACHE_EXTS) {
        if (!names.has(`${id}${ext}`)) continue;
        const st = await fsp.stat(path.join(OFFLINE_DIR, `${id}${ext}`)).catch(() => null);
        if (st?.isFile() && st.size > 1000) return void found.add(id);
      }
    })
  );
  return found;
}

/** One save of a song at a time: two at once would undo each other's work. */
const saving = new Map();
function oneAtATime(id, job) {
  const next = (saving.get(id) ?? Promise.resolve()).catch(() => {}).then(job);
  saving.set(id, next);
  next.catch(() => {}).then(() => saving.get(id) === next && saving.delete(id));
  return next;
}

/** Saves a song to keep. "audio" is the song's own upload, saved under the video's name. */
async function saveForOffline(id, audio) {
  const from = SAFE_ID_RE.test(audio ?? "") ? audio : id;
  const dest = await oneAtATime(id, async () => {
    // One being fetched to play is waited for, not fetched twice.
    await downloadPromises.get(`${STREAM_DIR}:${from}`)?.catch(() => {});
    let tempFile = await findInDirAsync(STREAM_DIR, from);
    if (!tempFile && from !== id) tempFile = await downloadToDir(from, STREAM_DIR, 120000);
    let saved;
    if (tempFile) {
      await ensureDir(OFFLINE_DIR);
      // A copy of the video saved before is replaced.
      const before = await findInDirAsync(OFFLINE_DIR, id);
      if (before && from !== id) await fsp.unlink(before).catch(() => {});
      saved = path.join(OFFLINE_DIR, id + path.extname(tempFile));
      // Under another name until it is all there: a half-written file must never play.
      const part = `${saved}.saving`;
      try {
        await fsp.copyFile(tempFile, part);
        await fsp.rename(part, saved);
      } finally {
        await fsp.rm(part, { force: true });
      }
    } else {
      saved = await downloadToDir(id, OFFLINE_DIR, 120000);
    }
    if (from !== id) await fsp.writeFile(path.join(OFFLINE_DIR, `${id}.from`), from);
    return saved;
  });
  await saveOfflineCover(id);
  return dest;
}

/*
 * Songs still to be saved. A phone hands over the whole list and may then lock
 * or leave the app: this goes on without it.
 */
const QUEUE_MOST = 2000;
const offlineQueue = new Map();
let queueRunning = false;

async function runOfflineQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (offlineQueue.size) {
      const [id, wanted] = offlineQueue.entries().next().value;
      // One that fails is left to the next time it is asked for.
      await saveForOffline(id, wanted.audio).catch(() => {});
      // Asked for again while it was being saved: that request has its turn too.
      if (offlineQueue.get(id) === wanted) offlineQueue.delete(id);
    }
  } finally {
    queueRunning = false;
  }
}

async function cleanupPartialFiles(dir, id) {
  try {
    const entries = await fsp.readdir(dir);
    await Promise.all(
      entries
        // The dot: a short or made-up id must not match another song's download.
        .filter((f) => f.startsWith(`${id}.`) && (f.endsWith(".part") || f.endsWith(".ytdl")))
        .map((f) => fsp.unlink(path.join(dir, f)).catch(() => {}))
    );
  } catch {}
}

/** The room a file, or a folder and all in it, takes. */
async function sizeOf(file) {
  const stat = await fsp.lstat(file).catch(() => null);
  if (!stat) return 0;
  if (!stat.isDirectory()) return stat.size;
  const inside = await fsp.readdir(file).catch(() => []);
  return (await Promise.all(inside.map((name) => sizeOf(path.join(file, name))))).reduce((a, b) => a + b, 0);
}

// A song already here starts at once, so a good many are kept.
async function pruneStreamCache(dir = STREAM_DIR, maxFiles = 150, maxBytes = 1024 * 1024 * 1024) {
  try {
    const entries = await fsp.readdir(dir, { withFileTypes: true });
    const files = [];
    for (const e of entries) {
      if (!e.isFile() || e.name.startsWith(".")) continue;
      const p = path.join(dir, e.name);
      try {
        const st = await fsp.stat(p);
        // A download still arriving is left alone. One abandoned by a crash
        // stops changing, and goes like any other file.
        if (/\.(part|ytdl)(-|$)/.test(e.name) && Date.now() - st.mtimeMs < 10 * 60_000) continue;
        files.push({ p, mtime: st.mtimeMs, size: st.size });
      } catch {}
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
  } catch {}
}

async function downloadToDir(id, targetDir, timeoutMs = 25000) {
  if (!SAFE_ID_RE.test(id)) throw new Error("Invalid track id");
  const existing = await findInDirAsync(targetDir, id);
  if (existing) return existing;

  const key = `${targetDir}:${id}`;
  toWarm.delete(key);
  const inFlight = downloadPromises.get(key);
  if (inFlight) return inFlight;

  const limit = targetDir === OFFLINE_DIR ? offlineLimit : streamLimit;
  const promise = limit(async () => {
    await ensureDir(targetDir);
    const existing2 = await findInDirAsync(targetDir, id);
    if (existing2) return existing2;

    const outTemplate = path.join(targetDir, `${id}.%(ext)s`);
    const ff = await resolveFFmpeg();

    const common = [
      "--no-playlist", "--no-warnings", "--socket-timeout", "10",
      "--retries", "2", "--fragment-retries", "2",
      "-o", outTemplate, `https://www.youtube.com/watch?v=${id}`,
    ];

    const args = [
      ...(ff.localDir ? ["--ffmpeg-location", ff.localDir] : []),
      ...(WAITED_ON.has(targetDir) ? ANNOUNCE : []),
      "-f",
      FORMATS.get(targetDir) ?? BEST,
      ...common,
    ];

    await downloaderReady();
    return await new Promise((resolve, reject) => {
      const proc = spawnYtDlp(args);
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
          // Videos are large: only the last few are kept.
          if (targetDir !== OFFLINE_DIR) pruneStreamCache(targetDir, targetDir === VIDEO_DIR ? 6 : undefined).catch(() => {});
          resolve(file);
        }
      };

      const giveUp = (ms) =>
        setTimeout(() => {
          killTree(proc.pid);
          finish(new Error(`Download timed out after ${Math.round(ms / 1000)}s`));
        }, ms);
      let timer = giveUp(timeoutMs);

      let said = "";
      proc.stdout.on("data", (d) => {
        if (said.length > 4000) return;
        said += d.toString();
        const size = said.split("\n").slice(0, -1).map(announced).find(Boolean);
        if (!size) return;
        said = "x".repeat(4001); // heard: nothing more is read
        arrival(key).tell({ file: path.join(targetDir, `${id}.webm`), size });
        // It is coming, and may be being listened to: an hour-long mix on a
        // slow line is not cut off for being long.
        clearTimeout(timer);
        if (!settled) timer = giveUp(Math.max(timeoutMs, 10 * 60_000));
      });
      proc.stderr.on("data", (d) => {
        if (stderr.length < 4000) stderr += d.toString();
      });
      proc.on("error", (err) => finish(new Error(`Could not start yt-dlp: ${err.message}`)));
      proc.on("close", async (code) => {
        if (settled) return;
        const file = await findInDirAsync(targetDir, id);
        // Only a download that finished properly is kept: a partial file would
        // be served, broken, from then on.
        if (file && code === 0) {
          finish(null, file);
        } else {
          if (file) await fsp.unlink(file).catch(() => {});
          // The reason comes last, after any warnings.
          finish(new Error(`yt-dlp exited ${code}: ${stderr.slice(-400) || "no output"}`));
        }
      });
    });
  });

  downloadPromises.set(key, promise);
  promise
    .finally(() => {
      downloadPromises.delete(key);
      arrivals.delete(key);
      warmNext();
    })
    .catch(() => {});
  return promise;
}

// Songs fetched before they are asked for: a short line, one at a time, and only
// while nothing that was asked for is coming in. The oldest guess gives way.
const WARM_MOST = 4;
const toWarm = new Map();
let warming = false;

function warmNext() {
  if (warming || downloadPromises.size) return;
  const [key, song] = toWarm.entries().next().value ?? [];
  if (!song) return;
  toWarm.delete(key);
  warming = true;
  downloadToDir(song.id, song.dir, 60000)
    .catch(() => {})
    .finally(() => {
      warming = false;
      warmNext();
    });
}

/** Puts a song in that line. False when it is already on its way. */
function warmSong(id, dir) {
  const key = `${dir}:${id}`;
  if (downloadPromises.has(key)) return false;
  toWarm.delete(key);
  toWarm.set(key, { id, dir });
  while (toWarm.size > WARM_MOST) toWarm.delete(toWarm.keys().next().value);
  warmNext();
  return true;
}

async function runYtDlpJson(args, timeoutMs, maxBytes) {
  await downloaderReady();
  return new Promise((resolve, reject) => {
    const proc = spawnYtDlp(args);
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
      finish(new Error("yt-dlp timed out"));
    }, timeoutMs);

    proc.stdout.setEncoding("utf8");
    proc.stdout.on("data", (d) => {
      if (stdout.length < maxBytes) stdout += d;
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
        finish(null, JSON.parse(stdout));
      } catch (err) {
        finish(err);
      }
    });
  });
}

/** Keep playable entries only, one per video id. */
function uniqueEntries(entries) {
  const seen = new Set();
  return (entries ?? []).filter((e) => {
    if (!e || !e.id || !SAFE_ID_RE.test(e.id) || seen.has(e.id)) return false;
    seen.add(e.id);
    return true;
  });
}

/** Search results come a page at a time, up to this many in all. */
const SEARCH_PAGE = 20;
const SEARCH_MOST = 100;
const ARCHIVE_PAGE = 15;
const ARCHIVE_PAGES = 6;

function ytDlpSearch(query, count = 12) {
  return searchCache(`${count}:${query.toLowerCase()}`, () =>
    searchLimit(async () => {
      const parsed = await runYtDlpJson(
        [`ytsearch${count}:${query}`, "--flat-playlist", "--dump-single-json", "--no-warnings"],
        // Longer lists are fetched by YouTube in several helpings.
        20000 + count * 200,
        6_000_000
      );
      return uniqueEntries(parsed.entries);
    })
  );
}

/** Whether yt-dlp was told this one video will not be served, however often it is asked. */
export const isGone = (message) =>
  /video unavailable|private video|video is private|has been removed|been terminated|not available in your country|not made this video available|video is not available|confirm your age|age.restricted|members.only|join this channel|premium members|copyright/i.test(
    String(message)
  );

/** Accept only real YouTube / YouTube Music playlist links. */
export function playlistIdFromUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim());
  } catch {
    return null;
  }
  const hosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
  if (!["http:", "https:"].includes(url.protocol) || !hosts.includes(url.hostname)) return null;
  const list = url.searchParams.get("list");
  return list && /^[A-Za-z0-9_-]{2,64}$/.test(list) ? list : null;
}

/** The id in a link to one YouTube video, or null. */
export function videoIdFromUrl(raw) {
  let url;
  try {
    url = new URL(String(raw).trim().replace(/[.,;:!?)\]}>"'’”]+$/, "").replace(/^[(<["'‘“]+/, ""));
  } catch {
    return null;
  }
  const hosts = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
  if (!["http:", "https:"].includes(url.protocol) || !hosts.includes(url.hostname)) return null;
  const id = url.hostname === "youtu.be"
    ? url.pathname.slice(1).split("/")[0]
    : url.searchParams.get("v") ?? /^\/(?:shorts|live)\/([^/]+)/.exec(url.pathname)?.[1] ?? "";
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/** The details of the one video a pasted link points at. */
function ytDlpVideo(id) {
  return searchCache(`video:${id}`, () =>
    searchLimit(async () => {
      const parsed = await runYtDlpJson(
        ["--dump-single-json", "--no-playlist", "--skip-download", "--no-warnings", `https://www.youtube.com/watch?v=${id}`],
        25000,
        8_000_000
      );
      return uniqueEntries([parsed]);
    })
  );
}

async function ytDlpPlaylist(listId) {
  return searchLimit(async () => {
    const parsed = await runYtDlpJson(
      [
        "--flat-playlist", "--dump-single-json", "--no-warnings",
        // One more than is taken, to know whether the list goes on.
        "--playlist-end", String(MAX_IMPORT_TRACKS + 1),
        `https://www.youtube.com/playlist?list=${listId}`,
      ],
      90000,
      20_000_000
    );
    const listed = parsed.entries ?? [];
    const entries = uniqueEntries(listed.slice(0, MAX_IMPORT_TRACKS)).filter(
      (e) => !["[Private video]", "[Deleted video]"].includes(e.title)
    );
    return { title: parsed.title || "Imported playlist", entries, more: listed.length > MAX_IMPORT_TRACKS };
  });
}

async function toTracks(entries, fallbackArtist) {
  const saved = await savedAmong(entries.map((e) => e.id));
  return entries.map((e) => toTrack(e, fallbackArtist, saved));
}

function toTrack(e, fallbackArtist, saved) {
  return {
    id: e.id,
    title: e.track || e.title || "Untitled",
    artist: (e.track && (e.artists?.[0] || e.artist)) || e.uploader || e.channel || fallbackArtist,
    duration: e.duration ?? 0,
    coverUrl: `/api/cover/${e.id}`,
    audioUrl: `/api/stream/${e.id}`,
    source: "youtube",
    cached: saved.has(e.id),
  };
}

async function resolveArchiveAudio(identifier, lossless) {
  try {
    const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`, {
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const file = pickArchiveFile(Array.isArray(data?.files) ? data.files : [], lossless);
    if (!file) return null;
    // A name can include folders; each part is encoded on its own.
    const name = String(file.name).split("/").map(encodeURIComponent).join("/");
    return {
      url: `https://archive.org/download/${encodeURIComponent(identifier)}/${name}`,
      quality: archiveQuality(file),
    };
  } catch {
    return null;
  }
}

function proxyImage(targetUrl, res) {
  const client = targetUrl.startsWith("https") ? https : http;
  const req = client.get(
    targetUrl,
    { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(10000) },
    (up) => {
      if (up.statusCode !== 200) {
        up.resume();
        res.statusCode = up.statusCode >= 400 ? up.statusCode : 502;
        res.end();
        return;
      }
      res.setHeader("Content-Type", up.headers["content-type"] || "image/jpeg");
      res.setHeader("Cache-Control", "public, max-age=86400");
      up.on("error", () => res.destroy());
      up.pipe(res);
    }
  );
  req.on("error", () => {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    res.statusCode = 502;
    res.end();
  });
  // Stop downloading once nobody is waiting for it.
  res.on("close", () => req.destroy());
}

const coverPath = (id) => path.join(OFFLINE_DIR, `${id}.jpg`);

/** Keep the artwork next to a download so it still shows without internet. */
async function saveOfflineCover(id) {
  try {
    const res = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return;
    await fsp.writeFile(coverPath(id), Buffer.from(await res.arrayBuffer()));
  } catch {}
}

async function serveAudioFile(filePath, mime, req, res) {
  const stat = await fsp.stat(filePath);
  // A stretch asked of an older copy is answered with the whole of this one.
  const since = req.headers["if-range"];
  let range = req.headers.range;
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", mime);
  // Says which copy this is, so a file that was replaced is never mixed with the old one.
  const tag = `"${stat.size.toString(16)}-${Math.floor(stat.mtimeMs).toString(16)}"`;
  res.setHeader("ETag", tag);
  if (!res.getHeader("Cache-Control")) res.setHeader("Cache-Control", "no-cache");
  if (since && since !== tag) range = undefined;

  // pipeline closes the file when the other end goes away (a skip or a seek
  // abandons the request); pipe() would leave it open.
  const send = (options) => pipeline(fs.createReadStream(filePath, options), res).catch(() => {});

  if (!range && req.headers["if-none-match"] === tag) {
    res.statusCode = 304;
    res.end();
    return;
  }
  const asked = rangeOf(range, stat.size);
  if (asked) {
    const { start, end } = asked;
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
    void send({ start, end });
  } else {
    res.statusCode = 200;
    res.setHeader("Content-Length", stat.size);
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    void send();
  }
}

function getMime(ext) {
  switch (ext.toLowerCase()) {
    case ".m4a": case ".mp4": return "audio/mp4";
    case ".webm": return "audio/webm";
    case ".mp3": return "audio/mpeg";
    case ".flac": return "audio/flac";
    case ".wav": return "audio/wav";
    case ".ogg": case ".opus": return "audio/ogg";
    case ".aac": return "audio/aac";
    default: return "application/octet-stream";
  }
}

/** Where a path really leads, following any shortcuts on the way. */
function realPath(filePath) {
  try {
    return fs.realpathSync(filePath);
  } catch {
    return path.resolve(filePath); // missing files are refused later anyway
  }
}

export function isAllowedLocalPath(filePath, roots = allowedLocalRoots) {
  const resolved = realPath(filePath);
  const lowerResolved = process.platform === "win32" ? resolved.toLowerCase() : resolved;
  for (const root of roots) {
    const r = realPath(root);
    const lowerRoot = process.platform === "win32" ? r.toLowerCase() : r;
    if (lowerResolved === lowerRoot || lowerResolved.startsWith(lowerRoot + path.sep)) return true;
  }
  return false;
}

/**
 * Whether this computer has Monkey Music installed (the Windows setup, or the
 * desktop app), so the page does not offer to install what is already there.
 */
export function installedHere(env = process.env, platform = process.platform) {
  if (env.MONKEY_INSTALLED === "1" || env.MONKEY_PARENT_PID) return true;
  // The setup's own folder: the copy run from the project folder sees it too.
  const local = platform === "win32" ? env.LOCALAPPDATA : null;
  return Boolean(local) && fs.existsSync(path.join(local, "Programs", "MonkeyMusic", "app", "start.mjs"));
}

function isLoopback(req) {
  // Handed in by Tailscale: another device, though it arrives from this one.
  if (req.viaTailscale) return false;
  const addr = req.socket?.remoteAddress || "";
  return (
    addr === "127.0.0.1" ||
    addr === "::1" ||
    addr === "::ffff:127.0.0.1"
  );
}

async function scanLocalFolder(dir) {
  const root = path.resolve(dir);
  const stat = await fsp.stat(root).catch(() => null);
  if (!stat || !stat.isDirectory()) throw new Error("Folder not found or unreadable");

  allowedLocalRoots.add(root);
  await saveRoots();

  const mm = await import("music-metadata");
  const files = [];
  let truncated = false;

  const walk = async (current, depth) => {
    if (depth > 8 || truncated) return;
    let entries;
    try {
      entries = await fsp.readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith(".")) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(full, depth + 1);
      else if (entry.isFile() && AUDIO_EXTS.has(path.extname(entry.name).toLowerCase())) {
        if (files.length >= MAX_SCAN_FILES) {
          truncated = true;
          return;
        }
        files.push(full);
      }
    }
  };

  await walk(root, 0);

  const tracks = await mapWithConcurrency(files, 6, async (file) => {
    const id = "local-" + crypto.createHash("sha1").update(file).digest("hex").slice(0, 16);
    let title = path.basename(file, path.extname(file));
    let artist = "Local File";
    let duration = 0;
    let quality;
    try {
      const meta = await mm.parseFile(file, { skipCovers: true });
      quality = localQuality(meta.format);
      if (meta.common.title) title = meta.common.title;
      artist = meta.common.artist || meta.common.albumArtist || artist;
      if (meta.format.duration) duration = meta.format.duration;
    } catch {}
    return {
      id, title, artist, duration, quality,
      coverUrl: `/api/local/cover?path=${encodeURIComponent(file)}`,
      audioUrl: `/api/local/stream?path=${encodeURIComponent(file)}`,
      source: "local",
    };
  });
  return { tracks, truncated };
}

function cleanTrackTitle(raw) {
  return raw
    .replace(/\(official\s*(music\s*)?(video|audio|lyric video|visualizer)[^)]*\)/gi, "")
    .replace(/\[official\s*(music\s*)?(video|audio)[^\]]*\]/gi, "")
    .replace(/\(shortened version\)/gi, "")
    .replace(/\(lyrics?\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchLyrics(song, duration) {
  const headers = { "User-Agent": "MonkeyMusic/1.0 (private-use)" };
  const getJson = async (url) => {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`lrclib ${res.status}`);
    return res.json();
  };
  // All lookups run at once: the worst case is one timeout, not several.
  const settled = await Promise.allSettled(lookups(song, duration).map(getJson));
  const results = settled.flatMap((r) => (r.status === "fulfilled" && r.value ? [r.value].flat() : []));
  const chosen = choose(results, song, duration);
  if (!chosen.versions.length && settled.some((r) => r.status === "rejected")) {
    throw new Error("Lyrics service unreachable");
  }
  return chosen;
}

/** Lyrics written by the uploader as captions: timed to this very video. */
function videoCaptions(id) {
  return captionsCache(
    id,
    () =>
      searchLimit(async () => {
        const info = await runYtDlpJson(
          ["--dump-single-json", "--no-playlist", "--skip-download", "--no-warnings", `https://www.youtube.com/watch?v=${id}`],
          25000,
          8_000_000
        );
        const address = captionTrack(info);
        if (!address) return { syncedLyrics: null };
        const res = await fetch(address, { signal: AbortSignal.timeout(8000), redirect: "error" });
        if (!res.ok) throw new Error(`captions ${res.status}`);
        return { syncedLyrics: captionsToLrc(await res.json()) };
      }),
    () => 60 * 60 * 1000
  );
}

function sendJson(res, status, obj) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(obj));
}

function sendError(res, status, publicMessage, err) {
  if (err instanceof BusyError) {
    sendJson(res, 429, { error: "Too many requests at once. Try again in a moment." });
    return;
  }
  if (err) console.error("[monkey-api]", err);
  sendJson(res, status, { error: publicMessage });
}

export function createMonkeyApiMiddleware({ lan = process.env.MONKEY_LAN === "1", phones = lan, lanKey = null, devices = null, awake = createKeepAwake() } = {}) {
  const jam = createJam({ search: (q) => ytDlpSearch(q, 8) });
  const connect = createConnect();
  const credits = createMusicBrainz();
  const discover = createDiscover();
  const deviceSave = createDeviceSave();
  const books = createBooks();
  const segments = createSegments();
  const savedLyrics = createSavedLyrics(LYRICS_DIR);
  const creditsCache = createTtlCache({ ttlMs: 24 * 60 * 60 * 1000, max: 200 });
  const chapterCache = createTtlCache({ ttlMs: 24 * 60 * 60 * 1000, max: 300 });
  const chaptersOfVideo = (id) =>
    chapterCache(id, () =>
      chapterLimit(async () =>
        videoChapters(
          await runYtDlpJson(
            [`https://www.youtube.com/watch?v=${id}`, "--skip-download", "--no-playlist", "--no-warnings", "--print", "%(.{chapters})j"],
            40_000,
            1_000_000
          )
        )
      )
    );

  return async function monkeyApi(req, res, next) {
    try {
      const url = new URL(req.url || "", "http://localhost");

      // Everything that is not an API call (the app's own files) passes through.
      if (!url.pathname.startsWith("/api/")) {
        if (typeof next === "function") next();
        else sendError(res, 404, "Not found");
        return;
      }
      if (!isAllowedRequest(req)) {
        sendError(res, 403, "Blocked: this request did not come from Monkey Music.");
        return;
      }
      await rootsReady;

      // While a phone is using this computer, it does not go to sleep.
      if (!isLoopback(req)) awake.touch(res);

      // Someone this computer is shared with may listen and download. They do
      // not delete what is saved here, read its files or work its player.
      if (req.monkeyGuest) {
        if (url.pathname === "/api/offline/list") { sendJson(res, 200, { files: [] }); return; }
        if (
          url.pathname.startsWith("/api/local/") ||
          url.pathname.startsWith("/api/connect/")
        ) {
          sendError(res, 403, "Only the owner of this computer can do that.");
          return;
        }
      }

      // A phone with its own copies deletes only those: nothing that comes in by
      // the https address removes what is saved here.
      if (req.viaTailscale && url.pathname.startsWith("/api/offline/delete/")) {
        sendError(res, 403, "Delete it on the computer.");
        return;
      }

      // Which devices may come in: seen and decided at the computer only.
      if (url.pathname === "/api/devices" || url.pathname.startsWith("/api/devices/")) {
        if (!isLoopback(req)) { sendError(res, 403, "Only this computer says who may connect."); return; }
        const action = url.pathname.slice("/api/devices/".length);
        if (action === "") { sendJson(res, 200, devices ? devices.show() : { waiting: [], approved: [] }); return; }
        if (req.method !== "POST" || !devices || (action !== "approve" && action !== "remove")) {
          sendError(res, 404, "Not found");
          return;
        }
        const body = await readJson(req, 2000).catch(() => null);
        const done = typeof body?.id === "string" && devices[action](body.id);
        if (done) sendJson(res, 200, devices.show());
        else sendError(res, 404, "No such device.");
        return;
      }

      // A phone that is still playing says so now and then (see above).
      if (url.pathname === "/api/awake") {
        sendJson(res, 200, { ok: true });
        return;
      }

      if (url.pathname === "/api/health") {
        // Another device on the Wi-Fi has not installed anything by this.
        sendJson(res, 200, { ok: true, service: "monkey-music-api", pid: process.pid, installed: isLoopback(req) && installedHere() });
        return;
      }

      if (url.pathname === "/api/device/save") {
        if (!isLoopback(req)) { sendError(res, 403, "Only this computer keeps a copy of its users."); return; }
        if (req.method === "GET") { sendJson(res, 200, await deviceSave.read()); return; }
        if (req.method !== "POST") { sendError(res, 405, "Use GET or POST."); return; }
        try {
          await deviceSave.write(await readJson(req, deviceSave.MOST_BYTES));
          sendJson(res, 200, { ok: true });
        } catch (err) {
          sendError(res, 400, "The copy could not be saved.", err);
        }
        return;
      }

      if (url.pathname === "/api/info") {
        const ip = lan ? lanAddress() : null;
        const away = lan ? awayAddress() : null;
        // The key is only ever shown on this computer.
        const key = lanKey && isLoopback(req) ? `/?key=${lanKey}` : "";
        const secure = phones ? await secureAddress() : null;
        sendJson(res, 200, {
          // The https one: an iPhone opened there keeps its downloads itself.
          secureUrl: secure ? `${secure}${key}` : null,
          lanUrl: ip ? `http://${ip}:${req.socket.localPort}${key}` : null,
          // The same, from anywhere, for your own devices signed in to Tailscale.
          awayUrl: away ? `http://${away}:${req.socket.localPort}${key}` : null,
          staysAwake: Boolean(awake.able),
        });
        return;
      }

      // Monkey Connect. Windows on this computer report and take orders; other
      // devices that hold the key look and press the buttons.
      if (url.pathname.startsWith("/api/connect/")) {
        const action = url.pathname.slice("/api/connect/".length);
        const here = isLoopback(req);
        if (action === "state" && req.method === "GET") {
          sendJson(res, 200, { here, lan, player: here ? null : connect.look(url.searchParams.get("full") === "1") });
          return;
        }
        if (action === "wait" && req.method === "GET") {
          if (!here) { sendError(res, 403, "Only the computer takes orders."); return; }
          // "close" also fires after an answer; by then there is nothing to let go.
          const answer = await connect.wait(url.searchParams.get("id"), (gone) => res.on("close", gone));
          if (answer) sendJson(res, 200, answer);
          else sendError(res, 429, "Too many windows are open.");
          return;
        }
        if (req.method !== "POST") { sendError(res, 405, "Use POST."); return; }
        const body = await readJson(req, 60000).catch(() => null);
        if (action === "report" && here) {
          sendJson(res, 200, { ok: connect.report(body) });
          return;
        }
        if (action === "order" && !here) {
          if (connect.order(body)) sendJson(res, 200, { ok: true });
          else sendError(res, 409, "Monkey Music is not open on the computer.");
          return;
        }
        sendError(res, 404, "Not found");
        return;
      }

      // Running a Jam is for this computer only; guests use the Jam's own port.
      if (url.pathname.startsWith("/api/jam/")) {
        if (!isLoopback(req)) { sendError(res, 403, "Start the Jam on the computer that runs Monkey Music."); return; }
        const action = url.pathname.slice("/api/jam/".length);
        if (action === "status") { sendJson(res, 200, jam.status()); return; }
        if (req.method !== "POST") { sendError(res, 405, "Use POST."); return; }
        if (action === "start") {
          const started = await jam.start();
          if (!started) { sendError(res, 409, "Connect this computer to your Wi-Fi to start a Jam."); return; }
          sendJson(res, 200, started);
          return;
        }
        if (action === "stop") { jam.stop(); sendJson(res, 200, { ok: true }); return; }
        if (action === "sync") {
          const report = await readJson(req, 20000).catch(() => ({}));
          const additions = jam.sync(report);
          sendJson(res, 200, { active: additions !== null, additions: additions ?? [] });
          return;
        }
        sendError(res, 404, "Not found");
        return;
      }

      if (url.pathname === "/api/import/playlist") {
        const listId = playlistIdFromUrl(url.searchParams.get("url") || "");
        if (!listId) {
          sendError(res, 400, "Paste a YouTube or YouTube Music playlist link (it contains list=...).");
          return;
        }
        try {
          const { title, entries, more } = await ytDlpPlaylist(listId);
          const tracks = await toTracks(entries, "Unknown Artist");
          sendJson(res, 200, { name: title, tracks, more });
        } catch (err) {
          sendError(res, 502, "Could not read that playlist. Check that it is public.", err);
        }
        return;
      }

      if (url.pathname === "/api/search") {
        const q = url.searchParams.get("q")?.trim();
        if (!q) { sendError(res, 400, "Missing query"); return; }
        try {
          const video = videoIdFromUrl(q);
          const asked = Math.trunc(Number(url.searchParams.get("limit")) || SEARCH_PAGE);
          const limit = Math.min(SEARCH_MOST, Math.max(SEARCH_PAGE, asked));
          const entries = video ? await ytDlpVideo(video) : await ytDlpSearch(q, limit);
          const results = await toTracks(entries, "Unknown Artist");
          // More is likely if this helping added to the one before it.
          sendJson(res, 200, { results, more: !video && limit < SEARCH_MOST && entries.length > limit - SEARCH_PAGE });
        } catch (err) {
          sendError(res, 500, "Search failed. Try again.", err);
        }
        return;
      }

      if (url.pathname === "/api/radio") {
        const seed = url.searchParams.get("seed")?.trim() || "chill electronic music";
        try {
          // "Some artist mix" must not become "mix mix radio".
          const entries = await ytDlpSearch(`${seed.replace(/(\s+(mix|radio))+$/i, "")} mix radio`, 25);
          const results = await toTracks(entries, "Radio");
          sendJson(res, 200, { results });
        } catch (err) {
          sendError(res, 500, "Radio mix failed. Try again.", err);
        }
        return;
      }

      if (url.pathname === "/api/archive/search") {
        const q = url.searchParams.get("q")?.trim() || "music";
        const lossless = url.searchParams.get("lossless") === "1";
        const page = Math.min(ARCHIVE_PAGES, Math.max(1, Math.trunc(Number(url.searchParams.get("page")) || 1)));
        try {
          const api = `https://archive.org/advancedsearch.php?q=${encodeURIComponent(
            `(${q}) AND mediatype:(audio)${lossless ? " AND format:(Flac)" : ""}`
          )}&fl[]=identifier&fl[]=title&fl[]=creator&rows=${ARCHIVE_PAGE}&page=${page}&output=json${
            // Most-played first finds the real recordings among the uploads.
            lossless ? "&sort[]=downloads+desc" : ""
          }`;
          const r = await fetch(api, { signal: AbortSignal.timeout(12000) });
          const data = await r.json();
          const docs = (data?.response?.docs ?? []).slice(0, ARCHIVE_PAGE);
          const resolved = await mapWithConcurrency(docs, 6, async (d) => {
              const audio = await resolveArchiveAudio(d.identifier, lossless);
              if (!audio) return null;
              return {
                id: `ia-${d.identifier}`,
                title: d.title || d.identifier,
                artist: Array.isArray(d.creator) ? d.creator[0] : d.creator || "Internet Archive",
                coverUrl: `https://archive.org/services/img/${d.identifier}`,
                audioUrl: audio.url,
                quality: audio.quality,
                source: "archive",
                cached: false,
              };
          });
          sendJson(res, 200, { results: resolved.filter(Boolean), more: page < ARCHIVE_PAGES && docs.length === ARCHIVE_PAGE });
        } catch (err) {
          sendError(res, 502, "Internet Archive search failed.", err);
        }
        return;
      }

      if (url.pathname.startsWith("/api/cover/")) {
        const id = url.pathname.replace("/api/cover/", "").split("?")[0];
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid cover id"); return; }
        try {
          const image = await fsp.readFile(coverPath(id));
          res.setHeader("Content-Type", "image/jpeg");
          res.setHeader("Cache-Control", "public, max-age=86400");
          res.end(image);
        } catch {
          proxyImage(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, res);
        }
        return;
      }

      if (url.pathname === "/api/cached/batch") {
        const ids = (url.searchParams.get("ids") || "")
          .split(",")
          .map((s) => s.trim())
          .filter((id) => SAFE_ID_RE.test(id))
          .slice(0, 500);
        const saved = await savedAmong(ids);
        const results = Object.fromEntries(ids.map((id) => [id, saved.has(id)]));
        sendJson(res, 200, { results });
        return;
      }

      if (url.pathname.startsWith("/api/cached/")) {
        const id = url.pathname.replace("/api/cached/", "");
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid id"); return; }
        sendJson(res, 200, { cached: Boolean(await findInDirAsync(OFFLINE_DIR, id)) });
        return;
      }

      if (url.pathname === "/api/stream/cleanup") {
        if (!isLoopback(req)) { sendError(res, 403, "Only this computer can clear the cache."); return; }
        await ensureDir(STREAM_DIR);
        let bytes = 0;
        try {
          const files = await fsp.readdir(STREAM_DIR);
          await Promise.all(
            files
              .filter((f) => !f.startsWith("."))
              .map(async (f) => {
                const full = path.join(STREAM_DIR, f);
                const size = await sizeOf(full);
                await fsp.rm(full, { recursive: true, force: true }).then(() => (bytes += size), () => {});
              })
          );
        } catch {}
        sendJson(res, 200, { ok: true, bytes });
        return;
      }

      if (url.pathname.startsWith("/api/stream/")) {
        const id = url.pathname.replace("/api/stream/", "").split("?")[0];
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid stream id"); return; }
        try {
          // Data saver. A copy on this very computer costs no data, so it is
          // used; a phone elsewhere gets the small version.
          const light = url.searchParams.get("quality") === "low";
          const apple = url.searchParams.get("format") === "m4a";
          const saved = !light || isLoopback(req);
          // A kept copy an iPhone cannot play does not count.
          const usable = (file) => (file && (!apple || APPLE_PLAYS.has(path.extname(file).toLowerCase())) ? file : null);
          const cacheDir = apple ? APPLE_DIR : STREAM_DIR;
          // A song's own audio played for its video: what was downloaded under
          // the video's name is that audio, and works with no signal.
          const as = url.searchParams.get("as") || "";
          // Only when that download really is this audio, not the video.
          const from = saved && SAFE_ID_RE.test(as) ? await fsp.readFile(path.join(OFFLINE_DIR, `${as}.from`), "utf8").catch(() => "") : "";
          let filePath = from === id ? usable(await findInDirAsync(OFFLINE_DIR, as)) : null;
          if (!filePath && saved) filePath = usable(await findInDirAsync(OFFLINE_DIR, id));
          if (!filePath && saved) {
            filePath = usable(await findInDirAsync(cacheDir, id));
            // Marked as just used, so songs played often stay in the cache.
            if (filePath) await fsp.utimes(filePath, new Date(), new Date()).catch(() => {});
          }
          const dir = light ? (apple ? APPLE_LIGHT_DIR : LIGHT_DIR) : cacheDir;
          if (url.searchParams.get("warm") === "1") {
            sendJson(res, 202, { warming: !filePath && warmSong(id, dir) });
            return;
          }
          if (!filePath) {
            // A long song on a slow connection needs well over the few seconds
            // a short one does.
            const key = `${dir}:${id}`;
            const coming = WAITED_ON.has(dir) ? arrival(key).told : null;
            const job = downloadToDir(id, dir, 60000);
            // Sent on as it arrives, when what arrives allows that.
            const live = coming && (await Promise.race([coming, job.then(() => null)]));
            if (live) {
              job.catch((err) => console.error("[monkey-api]", err.message));
              await serveArriving({ ...live, job }, req, res);
              return;
            }
            filePath = await job;
            arrivals.delete(key);
          }
          await serveAudioFile(filePath, getMime(path.extname(filePath)), req, res);
        } catch (err) {
          // 410 tells the player to look for another copy of the song.
          if (isGone(err?.message)) sendError(res, 410, "YouTube will not play this video.", err);
          else sendError(res, 504, "Could not load audio stream.", err);
        }
        return;
      }

      if (url.pathname.startsWith("/api/video/")) {
        const id = url.pathname.replace("/api/video/", "");
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid video id"); return; }
        try {
          const filePath = await downloadToDir(id, VIDEO_DIR, 120000);
          await serveAudioFile(filePath, "video/mp4", req, res);
        } catch (err) {
          sendError(res, 504, "Could not load the video.", err);
        }
        return;
      }

      if (url.pathname === "/api/offline/list") {
        try {
          await ensureDir(OFFLINE_DIR);
          const entries = await fsp.readdir(OFFLINE_DIR, { withFileTypes: true });
          const files = [];
          for (const e of entries) {
            if (!e.isFile() || e.name.startsWith(".")) continue;
            if (!CACHE_EXTS.includes(path.extname(e.name).toLowerCase())) continue;
            const full = path.join(OFFLINE_DIR, e.name);
            try {
              const st = await fsp.stat(full);
              files.push({
                id: e.name.replace(/\.[^.]+$/, ""),
                fileName: e.name,
                size: st.size,
                modified: st.mtimeMs,
              });
            } catch {}
          }
          files.sort((a, b) => b.modified - a.modified);
          sendJson(res, 200, { files });
        } catch (err) {
          sendError(res, 500, "Could not list offline downloads.", err);
        }
        return;
      }

      if (url.pathname.startsWith("/api/offline/delete/")) {
        const id = url.pathname.replace("/api/offline/delete/", "");
        offlineQueue.delete(id);
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid offline id"); return; }
        try {
          await ensureDir(OFFLINE_DIR);
          let deleted = false;
          await Promise.all(
            CACHE_EXTS.map(async (ext) => {
              const p = path.join(OFFLINE_DIR, `${id}${ext}`);
              try {
                await fsp.unlink(p);
                deleted = true;
              } catch {}
            })
          );
          await fsp.unlink(coverPath(id)).catch(() => {});
          await fsp.unlink(path.join(OFFLINE_DIR, `${id}.from`)).catch(() => {});
          sendJson(res, 200, { deleted });
        } catch (err) {
          sendError(res, 500, "Could not delete offline track.", err);
        }
        return;
      }

      if (url.pathname === "/api/offline/queue") {
        if (req.method !== "POST") { sendError(res, 405, "Use POST."); return; }
        const body = await readJson(req, 200000).catch(() => null);
        if (!body) { sendError(res, 400, "Nothing to save."); return; }
        for (const id of Array.isArray(body.drop) ? body.drop : []) offlineQueue.delete(id);
        const add = Array.isArray(body.add) ? body.add : [];
        const disk = add.length ? await fsp.statfs(path.dirname(OFFLINE_DIR)).catch(() => null) : null;
        if (!isLoopback(req) && disk && disk.bavail * disk.bsize < 2 * 1024 ** 3) {
          sendError(res, 507, "This computer is low on space.");
          return;
        }
        for (const song of add) {
          if (offlineQueue.size >= QUEUE_MOST) break;
          if (typeof song?.id === "string" && SAFE_ID_RE.test(song.id)) {
            offlineQueue.set(song.id, { audio: typeof song.audio === "string" ? song.audio : "" });
          }
        }
        void runOfflineQueue();
        sendJson(res, 200, { queued: offlineQueue.size });
        return;
      }

      if (url.pathname.startsWith("/api/offline/download/")) {
        const id = url.pathname.replace("/api/offline/download/", "");
        if (!SAFE_ID_RE.test(id)) { sendError(res, 400, "Invalid offline id"); return; }
        try {
          // Phones on the Wi-Fi may save songs too, but not until the disk is full.
          const disk = await fsp.statfs(path.dirname(OFFLINE_DIR)).catch(() => null);
          if (!isLoopback(req) && disk && disk.bavail * disk.bsize < 2 * 1024 ** 3) {
            sendError(res, 507, "This computer is low on space.");
            return;
          }
          const dest = await saveForOffline(id, url.searchParams.get("audio") || "");
          const st = await fsp.stat(dest);
          sendJson(res, 200, { id, size: st.size });
        } catch (err) {
          sendError(res, 500, "Download failed.", err);
        }
        return;
      }

      if (url.pathname === "/api/local/scan") {
        if (!isLoopback(req) && process.env.MONKEY_ALLOW_REMOTE_SCAN !== "1") {
          sendError(res, 403, "Local scanning is restricted to this computer.");
          return;
        }
        const dir = url.searchParams.get("dir")?.trim();
        if (!dir) { sendError(res, 400, "Missing folder path"); return; }
        try {
          sendJson(res, 200, await scanLocalFolder(dir));
        } catch (err) {
          sendError(res, 400, "Folder not found or unreadable.", err);
        }
        return;
      }

      if (url.pathname === "/api/local/stream") {
        const file = url.searchParams.get("path");
        if (!file || !isAllowedLocalPath(file)) { sendError(res, 403, "Path not allowed"); return; }
        if (!AUDIO_EXTS.has(path.extname(file).toLowerCase())) { sendError(res, 403, "Unsupported file"); return; }
        try {
          await serveAudioFile(file, getMime(path.extname(file)), req, res);
        } catch (err) {
          sendError(res, 404, "File not found", err);
        }
        return;
      }

      if (url.pathname === "/api/local/cover") {
        const file = url.searchParams.get("path");
        if (!file || !isAllowedLocalPath(file)) { sendError(res, 403, "Path not allowed"); return; }
        if (!AUDIO_EXTS.has(path.extname(file).toLowerCase())) { sendError(res, 403, "Unsupported file"); return; }
        try {
          const mm = await import("music-metadata");
          const meta = await mm.parseFile(file);
          const pic = meta.common.picture?.[0];
          if (pic) {
            res.setHeader("Content-Type", /^image\/[a-z+.-]+$/i.test(pic.format || "") ? pic.format : "image/jpeg");
            res.end(Buffer.from(pic.data));
            return;
          }
        } catch {}
        res.writeHead(302, {
          Location: "/icon-512.png",
        });
        res.end();
        return;
      }

      if (url.pathname.startsWith("/api/segments/")) {
        const id = url.pathname.slice("/api/segments/".length);
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { sendError(res, 400, "Invalid video id"); return; }
        try {
          sendJson(res, 200, await segments(id));
        } catch (err) {
          sendError(res, 502, "Could not look that up.", err);
        }
        return;
      }

      if (url.pathname.startsWith("/api/chapters/")) {
        const id = url.pathname.slice("/api/chapters/".length);
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { sendError(res, 400, "Invalid video id"); return; }
        try {
          sendJson(res, 200, { chapters: await chaptersOfVideo(id) });
        } catch (err) {
          sendError(res, err instanceof BusyError ? 503 : 502, "Could not look that up.", err);
        }
        return;
      }

      if (url.pathname.startsWith("/api/discover/")) {
        const what = url.pathname.slice("/api/discover/".length);
        const param = (name, max = 100) => (url.searchParams.get(name) || "").trim().slice(0, max);
        const id = param("id", 64);
        const validId = /^[A-Za-z0-9-]{1,64}$/.test(id);
        try {
          const bookId = param("id");
          if (what === "books") {
            sendJson(res, 200, { books: await books.search(param("q"), param("language", 2)) });
          } else if (what === "book" && BOOK_ID.test(bookId)) {
            sendJson(res, 200, await books.book(bookId));
          } else if (what === "book/save" && BOOK_ID.test(bookId)) {
            const chapter = url.searchParams.get("as") || "";
            if (!CHAPTER_ID.test(chapter)) { sendError(res, 400, "Invalid chapter"); return; }
            let saved = await findInDirAsync(OFFLINE_DIR, chapter);
            if (!saved) {
              const address = await books.address(bookId, url.searchParams.get("file") || "");
              if (!address) { sendError(res, 404, "Chapter not found"); return; }
              const disk = await fsp.statfs(path.dirname(OFFLINE_DIR)).catch(() => null);
              if (!isLoopback(req) && disk && disk.bavail * disk.bsize < 2 * 1024 ** 3) {
                sendError(res, 507, "This computer is low on space.");
                return;
              }
              await ensureDir(OFFLINE_DIR);
              // The cover first: a chapter on disk counts as complete.
              await discover.save(`https://archive.org/services/img/${bookId}`, coverPath(chapter), 5 * 1024 * 1024).catch(() => {});
              saved = path.join(OFFLINE_DIR, `${chapter}.mp3`);
              await discover.save(address, saved);
            }
            sendJson(res, 200, { id: chapter, size: (await fsp.stat(saved)).size });
          } else if (what === "book/play" && BOOK_ID.test(bookId)) {
            // A downloaded chapter needs no signal, so nothing is looked up first.
            const chapter = url.searchParams.get("as") || "";
            const saved = CHAPTER_ID.test(chapter) ? await findInDirAsync(OFFLINE_DIR, chapter) : null;
            if (saved) { await serveAudioFile(saved, "audio/mpeg", req, res); return; }
            const address = await books.address(bookId, url.searchParams.get("file") || "");
            if (!address) { sendError(res, 404, "Chapter not found"); return; }
            await discover.pipe(address, req, res);
          } else if (what === "charts") {
            const country = /^[a-z]{2}$/.test(param("country")) ? param("country") : "us";
            sendJson(res, 200, { songs: await discover.charts(country) });
          } else if (what === "albums") {
            const artist = param("artist");
            if (!artist) { sendError(res, 400, "Missing artist"); return; }
            sendJson(res, 200, { albums: await discover.albums(artist) });
          } else if (what === "song-album") {
            const title = param("title");
            const artist = param("artist");
            if (!title || !artist) { sendError(res, 400, "Missing song"); return; }
            sendJson(res, 200, { id: await discover.songAlbum(title, artist) });
          } else if (what === "album" && validId) {
            sendJson(res, 200, await discover.album(id));
          } else if (what === "new") {
            const artists = url.searchParams.getAll("artist").map((a) => a.trim().slice(0, 100)).filter(Boolean);
            sendJson(res, 200, { albums: await discover.newReleases(artists) });
          } else if (what === "radio") {
            const country = /^[A-Z]{2}$/.test(param("country")) ? param("country") : "";
            sendJson(res, 200, { stations: await discover.stations({ q: param("q"), tag: param("tag", 40), country }) });
          } else if (what === "radio/play" && validId) {
            const address = await discover.stationAddress(id);
            if (!address) { sendError(res, 404, "Station not found"); return; }
            await discover.pipe(address, req, res);
          } else if (what === "podcasts") {
            const q = param("q");
            if (!q) { sendError(res, 400, "Missing query"); return; }
            sendJson(res, 200, { shows: await discover.podcasts(q) });
          } else if (what === "podcast" && validId) {
            const show = await discover.feed(id);
            // Stream addresses stay on the server.
            sendJson(res, 200, { ...show, episodes: show.episodes.map((e) => ({ ...e, url: undefined, chapters: undefined, chaptersUrl: undefined })) });
          } else if (what === "podcast/chapters" && validId) {
            const chapters = await discover.chapters(id, url.searchParams.get("guid") || "");
            if (!chapters) { sendError(res, 404, "Episode not found"); return; }
            sendJson(res, 200, { chapters });
          } else if (what === "podcast/save" && validId) {
            const guid = url.searchParams.get("guid") || "";
            const episode = url.searchParams.get("as") || "";
            // The name must be this very episode's, so none can be saved over another.
            if (!SAFE_ID_RE.test(episode) || episode !== episodeId(id, guid)) { sendError(res, 400, "Invalid episode"); return; }
            let saved = await findInDirAsync(OFFLINE_DIR, episode);
            if (!saved) {
              const address = await discover.episodeAddress(id, guid);
              if (!address) { sendError(res, 404, "Episode not found"); return; }
              const disk = await fsp.statfs(path.dirname(OFFLINE_DIR)).catch(() => null);
              if (!isLoopback(req) && disk && disk.bavail * disk.bsize < 2 * 1024 ** 3) {
                sendError(res, 507, "This computer is low on space.");
                return;
              }
              await ensureDir(OFFLINE_DIR);
              // The cover first: an episode on disk counts as complete.
              const { artwork } = await discover.feed(id);
              if (artwork) await discover.save(artwork, coverPath(episode), 5 * 1024 * 1024).catch(() => {});
              saved = path.join(OFFLINE_DIR, `${episode}${episodeExtension(address)}`);
              await discover.save(address, saved);
            }
            sendJson(res, 200, { id: episode, size: (await fsp.stat(saved)).size });
          } else if (what === "podcast/play" && validId) {
            // A downloaded episode needs no signal, so nothing is looked up first.
            const episode = url.searchParams.get("as") || "";
            const saved = /^pod-/.test(episode) && SAFE_ID_RE.test(episode) ? await findInDirAsync(OFFLINE_DIR, episode) : null;
            if (saved) { await serveAudioFile(saved, getMime(path.extname(saved)), req, res); return; }
            const address = await discover.episodeAddress(id, url.searchParams.get("guid") || "");
            if (!address) { sendError(res, 404, "Episode not found"); return; }
            await discover.pipe(address, req, res);
          } else {
            sendError(res, 404, "Not found");
          }
        } catch (err) {
          if (res.headersSent) res.end();
          else sendError(res, 502, "That is unavailable right now. Check your connection and try again.", err);
        }
        return;
      }

      if (url.pathname === "/api/credits") {
        const title = cleanTrackTitle(url.searchParams.get("title") || "").slice(0, 200);
        const artist = (url.searchParams.get("artist") || "").replace(/\s*-\s*topic$/i, "").slice(0, 200);
        if (!title) { sendError(res, 400, "Missing title"); return; }
        // Video titles are often "Artist - Song".
        const dash = title.indexOf(" - ");
        const who = dash > 0 ? title.slice(0, dash).trim() : artist;
        const what = dash > 0 ? title.slice(dash + 3).trim() || title : title;
        try {
          const found = await creditsCache(`${who}|${what}`.toLowerCase(), () => credits(who, what));
          sendJson(res, 200, { credits: found });
        } catch (err) {
          sendError(res, 502, "Song details are unavailable right now.", err);
        }
        return;
      }

      if (url.pathname === "/api/translate") {
        if (req.method !== "POST") { sendError(res, 405, "Use POST."); return; }
        const body = await readJson(req, 20000).catch(() => null);
        const lines = Array.isArray(body?.lines) ? body.lines.slice(0, 120).map((l) => String(l).slice(0, 300)) : [];
        const lang = /^[a-z]{2,3}(-[A-Za-z]{2,4})?$|^Autodetect$/;
        if (!lines.length || !lang.test(body.from) || !lang.test(body.to)) {
          sendError(res, 400, "Nothing to translate.");
          return;
        }
        try {
          sendJson(res, 200, { lines: await translateLines(lines, body.from, body.to) });
        } catch (err) {
          if (err instanceof QuotaError) {
            sendError(res, 429, "The free translation allowance for today is used up.");
          } else sendError(res, 502, "Translation is unavailable right now.", err);
        }
        return;
      }

      if (url.pathname === "/api/concerts") {
        const artist = (url.searchParams.get("artist") || "").trim().slice(0, 100);
        const key = String(req.headers["x-monkey-ticketmaster"] || "").trim();
        if (!artist || !/^[A-Za-z0-9]{10,64}$/.test(key)) { sendError(res, 400, "Add your Ticketmaster key in Settings."); return; }
        try {
          sendJson(res, 200, { events: await findConcerts(artist, key) });
        } catch (err) {
          if (err.message === "bad key") sendError(res, 401, "Ticketmaster did not accept that key.");
          else sendError(res, 502, "Concert listings are unavailable right now.", err);
        }
        return;
      }

      if (url.pathname === "/api/lyrics") {
        const song = songFrom(
          (url.searchParams.get("artist") || "").slice(0, 200),
          (url.searchParams.get("title") || "").slice(0, 200)
        );
        const duration = Number(url.searchParams.get("duration") || "0") || 0;
        if (!song.title) { sendError(res, 400, "Missing title"); return; }
        try {
          const lyrics = await savedLyrics.keep(
            {
              key: JSON.stringify([song, Math.round(duration)]),
              loose: JSON.stringify([song]),
              good: (v) => v.exact,
              worthKeeping: (v) => v.versions.length > 0,
            },
            () =>
              lyricsCache(
                JSON.stringify([song, Math.round(duration)]).toLowerCase(),
                () => fetchLyrics(song, duration),
                // Remember "no lyrics" only briefly, in case they get added.
                (v) => (v.versions.length ? 60 : 10) * 60 * 1000
              )
          );
          sendJson(res, 200, lyrics);
        } catch (err) {
          sendError(res, 502, "Lyrics unavailable.", err);
        }
        return;
      }

      if (url.pathname === "/api/lyrics/captions") {
        const id = url.searchParams.get("id") || "";
        if (!/^[A-Za-z0-9_-]{11}$/.test(id)) { sendError(res, 400, "Invalid id"); return; }
        try {
          const timed = (v) => Boolean(v.syncedLyrics);
          sendJson(res, 200, await savedLyrics.keep(
            // Video ids are case sensitive; the store is not.
            { key: `captions:${Buffer.from(id).toString("hex")}`, good: timed, worthKeeping: timed },
            () => videoCaptions(id)
          ));
        } catch (err) {
          sendError(res, 502, "Captions unavailable.", err);
        }
        return;
      }

      if (typeof next === "function") next();
      else sendError(res, 404, "Not found");
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, 500, "Internal server error.", err);
      } else {
        try { res.end(); } catch {}
      }
    }
  };
}