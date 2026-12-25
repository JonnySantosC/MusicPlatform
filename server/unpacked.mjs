// The one-file yt-dlp.exe unpacks itself into a temporary folder every time it
// starts, which on Windows costs seconds before each search and song. The same
// release also comes already unpacked: that copy is fetched here and used when
// it is ready. Anything going wrong leaves the one-file program in charge.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

const RELEASE = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";
const ASSET = "yt-dlp_win.zip";

/** The checksum a SHA2-256SUMS file gives for one name. */
export function checksumFor(sums, name) {
  const line = sums.split("\n").map((l) => l.trim().split(/\s+\*?/)).find(([, file]) => file === name);
  return /^[0-9a-f]{64}$/i.test(line?.[0] ?? "") ? line[0].toLowerCase() : null;
}

/** The unpacked copy that is ready to use, or null. */
export function unpackedCopy(dir) {
  try {
    const version = fs.readFileSync(path.join(dir, "current.txt"), "utf8").trim();
    if (!/^[0-9a-f]{16}$/.test(version)) return null;
    const exe = path.join(dir, version, "yt-dlp.exe");
    return fs.existsSync(exe) ? exe : null;
  } catch {
    return null;
  }
}

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

const run = (command, args) =>
  new Promise((resolve, reject) =>
    execFile(command, args, { windowsHide: true, timeout: 120_000 }, (err) => (err ? reject(err) : resolve()))
  );

// Windows' own tar reads zip files. Named in full, so no other "tar" answers.
const unzip = (archive, to) =>
  run(path.join(process.env.SystemRoot || "C:\\Windows", "System32", "tar.exe"), ["-xf", archive, "-C", to]);

const starts = (exe) => run(exe, ["--ignore-config", "--version"]);

/**
 * Makes the unpacked copy the newest one and returns where it is. Only the short
 * list of checksums is fetched while there is nothing new.
 */
export async function fetchUnpacked(dir, { get = download, unpack = unzip, check = starts } = {}) {
  await fsp.mkdir(dir, { recursive: true });
  // Left from an earlier change. The one in use now stays: something may be running from it.
  const kept = unpackedCopy(dir);
  for (const name of await fsp.readdir(dir)) {
    if (name === "current.txt" || (kept && path.join(dir, name) === path.dirname(kept))) continue;
    await fsp.rm(path.join(dir, name), { recursive: true, force: true }).catch(() => {});
  }

  const want = checksumFor((await get(`${RELEASE}/SHA2-256SUMS`)).toString(), ASSET);
  if (!want) throw new Error(`no checksum listed for ${ASSET}`);
  const version = want.slice(0, 16);
  const folder = path.join(dir, version);
  const exe = path.join(folder, "yt-dlp.exe");
  if (kept === exe) return exe;

  const zip = await get(`${RELEASE}/${ASSET}`);
  if (createHash("sha256").update(zip).digest("hex") !== want) throw new Error(`checksum mismatch for ${ASSET}`);
  const archive = path.join(dir, `${version}.zip`);
  const staging = `${folder}.new`;
  try {
    await fsp.writeFile(archive, zip);
    await fsp.mkdir(staging, { recursive: true });
    await unpack(archive, staging);
    await check(path.join(staging, "yt-dlp.exe"));
    await fsp.rm(folder, { recursive: true, force: true });
    await fsp.rename(staging, folder);
  } finally {
    await fsp.rm(archive, { force: true });
    await fsp.rm(staging, { recursive: true, force: true });
  }
  // Only now does anything start using it.
  await fsp.writeFile(path.join(dir, "current.txt"), version);
  return exe;
}
