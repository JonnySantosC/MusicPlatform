// Builds release/MonkeyMusic-Setup.exe. Needs makensis (NSIS) on the PATH.
//   npm run installer
import { execFileSync, execSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cutLockfile } from "./lockfile.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const work = path.join(root, "release", "windows");
const stage = path.join(work, "stage");
const cache = path.join(root, "release", "cache");
const NODE = "https://nodejs.org/dist/latest-v22.x";
const YTDLP = "https://github.com/yt-dlp/yt-dlp/releases/latest/download";

const run = (command, args, cwd = root) => execFileSync(command, args, { cwd, stdio: "inherit" });

async function get(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} for ${url}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Downloads a program and refuses it unless its published checksum matches. */
async function download(url, sumsUrl, entry, to) {
  const sums = (await get(sumsUrl)).toString();
  const want = sums.split("\n").map((l) => l.trim().split(/\s+\*?/)).find(([, name]) => name === entry)?.[0];
  if (!want) throw new Error(`No checksum listed for ${entry}`);
  const saved = path.join(cache, `${want.slice(0, 16)}-${path.basename(to)}`);
  const sha = (body) => crypto.createHash("sha256").update(body).digest("hex");
  // A kept copy is checked again: it may have been cut short or changed since.
  if (!fs.existsSync(saved) || sha(fs.readFileSync(saved)) !== want) {
    const body = await get(url);
    if (sha(body) !== want) throw new Error(`Checksum mismatch for ${url}`);
    fs.writeFileSync(saved, body);
  }
  fs.copyFileSync(saved, to);
}

fs.rmSync(work, { recursive: true, force: true });
for (const dir of [cache, path.join(stage, "runtime"), path.join(stage, "bin"), path.join(stage, "app")]) {
  fs.mkdirSync(dir, { recursive: true });
}

console.log("Building the app...");
run(process.execPath, [path.join(root, "node_modules", "typescript", "bin", "tsc"), "-b"]);
run(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build"]);

console.log("Fetching Node.js and yt-dlp...");
await download(`${NODE}/win-x64/node.exe`, `${NODE}/SHASUMS256.txt`, "win-x64/node.exe", path.join(stage, "runtime", "node.exe"));
await download(`${YTDLP}/yt-dlp.exe`, `${YTDLP}/SHA2-256SUMS`, "yt-dlp.exe", path.join(stage, "bin", "yt-dlp.exe"));

const app = path.join(stage, "app");
fs.cpSync(path.join(root, "dist"), path.join(app, "dist"), { recursive: true });
fs.cpSync(path.join(root, "server"), path.join(app, "server"), {
  recursive: true,
  filter: (file) => !file.endsWith(".d.mts") && !file.endsWith(".test.mjs"),
});
fs.copyFileSync(path.join(root, "installer", "start.mjs"), path.join(app, "start.mjs"));

// The server needs a few libraries; everything else is already inside dist.
const libraries = ["music-metadata", "fast-xml-parser"];
// The app's own version, then the hour it was built, so each build is newer.
const [major, minor] = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).version.split(".");
const version = `${major}.${minor}.${Math.floor(Date.now() / 1000 / 60 / 60)}`;
const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
const { manifest, lockfile } = cutLockfile(lock, libraries, { name: "monkey-music-app", version });
fs.writeFileSync(path.join(app, "package.json"), JSON.stringify(manifest, null, 2));
fs.writeFileSync(path.join(app, "package-lock.json"), JSON.stringify(lockfile, null, 2));
// Through a shell: Node refuses to start npm.cmd on Windows without one.
// "ci" installs exactly what the lockfile says, or stops.
execSync("npm ci --omit=dev --no-audit --no-fund --ignore-scripts", { cwd: app, stdio: "inherit" });

const output = path.join(root, "release", "MonkeyMusic-Setup.exe");
const option = process.platform === "win32" ? "/" : "-";
run("makensis", [
  `${option}V2`,
  `${option}DOUTFILE=${output}`,
  `${option}DSTAGE=${stage}`,
  `${option}DICON=${path.join(root, "src-tauri", "icons", "icon.ico")}`,
  `${option}DVERSION=${version}`,
  path.join(root, "installer", "monkey.nsi"),
]);
console.log(`\nDone: ${output} (${(fs.statSync(output).size / 1e6).toFixed(0)} MB)`);
