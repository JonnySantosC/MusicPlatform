// Starts the installed Aura Music: runs the server if needed and opens it in
// an app window. Program files stay read-only; your data lives in
// %LOCALAPPDATA%\AuraMusic and survives updates and reinstalls.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.dirname(fileURLToPath(import.meta.url));
const program = path.resolve(app, "..");
const data = path.join(process.env.LOCALAPPDATA || os.homedir(), "AuraMusic");
const PORT = Number(process.env.AURA_PORT || 5173);
const URL_ = `http://localhost:${PORT}`;
const args = new Set(process.argv.slice(2));
fs.mkdirSync(data, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Windows ends a process without letting it tidy up, so take its children
 * (yt-dlp, ffmpeg and whatever they started) down with it.
 */
function killServer(pid) {
  if (process.platform === "win32") {
    spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
  } else {
    process.kill(pid);
  }
}

async function health() {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/api/health`, { signal: AbortSignal.timeout(1500) });
    const body = await res.json();
    return body?.service === "aura-music-api" ? body : null;
  } catch {
    return null;
  }
}

const portBusy = () =>
  new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: PORT });
    const done = (busy) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(800, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });

/** Shows a problem in a window, since there is no console to print to. */
function explain(message) {
  const page = path.join(data, "problem.html");
  fs.writeFileSync(page, `<meta charset="utf-8"><title>Aura Music</title><body style="font:18px system-ui;padding:40px">${message}</body>`);
  spawn("cmd", ["/c", "start", "", page], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

async function startServer() {
  if (await portBusy()) {
    explain(`Another program is using port ${PORT}, so Aura Music cannot start. Restart the computer and try again.`);
    process.exit(1);
  }
  const log = fs.openSync(path.join(data, "server.log"), "w");
  // The installed app is for this computer alone: nothing inherited from the
  // system may open it to the network.
  const inherited = { ...process.env };
  for (const name of ["HOST", "AURA_LAN", "AURA_ALLOW_REMOTE_SCAN", "AURA_LAN_ADDRESS"]) delete inherited[name];
  spawn(process.execPath, [path.join(app, "server", "prod.mjs")], {
    cwd: data,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: {
      ...inherited,
      PORT: String(PORT),
      AURA_DIST: path.join(app, "dist"),
      AURA_BIN_DIR: path.join(program, "bin"),
    },
  }).unref();
  fs.closeSync(log);
  for (let i = 0; i < 80; i++) {
    if (await health()) return;
    await sleep(250);
  }
  explain("Aura Music did not start. Details are in " + path.join(data, "server.log"));
  process.exit(1);
}

/**
 * Your library is stored by the browser, so the same one is used every time,
 * even if another is installed later.
 */
function browser() {
  const remembered = path.join(data, "browser.txt");
  try {
    const saved = fs.readFileSync(remembered, "utf8").trim();
    if (fs.existsSync(saved)) return saved;
  } catch {}
  const roots = [process.env.ProgramFiles, process.env["ProgramFiles(x86)"], process.env.LOCALAPPDATA].filter(Boolean);
  const found = ["Google\\Chrome\\Application\\chrome.exe", "Microsoft\\Edge\\Application\\msedge.exe"]
    .flatMap((exe) => roots.map((root) => path.join(root, exe)))
    .find((file) => fs.existsSync(file));
  if (found) fs.writeFileSync(remembered, found);
  return found;
}

function openWindow() {
  const exe = browser();
  const [command, argv] = exe ? [exe, [`--app=${URL_}`]] : ["cmd", ["/c", "start", "", URL_]];
  spawn(command, argv, { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

/** YouTube changes often: update yt-dlp at most once a week, in the background. */
function updateDownloader() {
  const stamp = path.join(data, "yt-dlp-checked.txt");
  const last = Number(fs.existsSync(stamp) ? fs.readFileSync(stamp, "utf8") : 0);
  if (Date.now() - last < 7 * 24 * 60 * 60 * 1000) return;
  const exe = path.join(program, "bin", "yt-dlp.exe");
  if (!fs.existsSync(exe)) return;
  fs.writeFileSync(stamp, String(Date.now()));
  spawn(exe, ["--ignore-config", "-U"], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

const running = await health();
if (args.has("--stop")) {
  if (running?.pid) {
    try {
      killServer(running.pid);
    } catch {}
    for (let i = 0; i < 40 && (await portBusy()); i++) await sleep(125);
  }
} else {
  if (!running) await startServer();
  if (!args.has("--no-open")) openWindow();
  if (!args.has("--no-update")) updateDownloader();
}
