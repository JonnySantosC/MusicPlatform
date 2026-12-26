// Starts the installed Monkey Music: runs the server if needed and opens it in
// an app window. Program files stay read-only; your data lives in
// %LOCALAPPDATA%\MonkeyMusic and survives updates and reinstalls.
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const app = path.dirname(fileURLToPath(import.meta.url));
const program = path.resolve(app, "..");
const data = path.join(process.env.LOCALAPPDATA || os.homedir(), "MonkeyMusic");
const PORT = Number(process.env.MONKEY_PORT || 5173);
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
    return body?.service === "monkey-music-api" ? body : null;
  } catch {
    return null;
  }
}

/** Could the server take the port itself? */
const canListen = () =>
  new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen({ port: PORT, host: "127.0.0.1", exclusive: true }, () => probe.close(() => resolve(true)));
  });

const portBusy = () =>
  new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port: PORT });
    const done = (busy) => {
      socket.destroy();
      resolve(busy);
    };
    // No answer either way: Windows is slow to refuse, and a full queue never
    // answers. Trying to take the port tells them apart.
    socket.setTimeout(800, () => void canListen().then((free) => done(!free)));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });

const spanish = /^es\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale);
const say = (english, espanol) => (spanish ? espanol : english);

/** Shows a problem in a window, since there is no console to print to. */
function explain(message) {
  const page = path.join(data, "problem.html");
  fs.writeFileSync(page, `<meta charset="utf-8"><title>Monkey Music</title><body style="font:18px system-ui;padding:40px">${message}</body>`);
  spawn("cmd", ["/c", "start", "", page], { detached: true, stdio: "ignore", windowsHide: true }).unref();
}

async function startServer() {
  if (await portBusy()) {
    explain(
      say(
        `Another program is using port ${PORT}, so Monkey Music cannot start. Restart the computer and try again.`,
        `Otro programa está usando el puerto ${PORT}, así que Monkey Music no puede iniciar. Reinicia la computadora e inténtalo de nuevo.`
      )
    );
    process.exit(1);
  }
  const log = fs.openSync(path.join(data, "server.log"), "w");
  // The installed app is for this computer alone: nothing inherited from the
  // system may open it to the network.
  const inherited = { ...process.env };
  for (const name of ["HOST", "MONKEY_LAN", "MONKEY_ALLOW_REMOTE_SCAN", "MONKEY_LAN_ADDRESS"]) delete inherited[name];
  const server = spawn(process.execPath, [path.join(app, "server", "prod.mjs")], {
    cwd: data,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: {
      ...inherited,
      PORT: String(PORT),
      MONKEY_INSTALLED: "1",
      MONKEY_NO_UNPACKED: args.has("--no-update") ? "1" : "",
      MONKEY_DIST: path.join(app, "dist"),
      MONKEY_BIN_DIR: path.join(program, "bin"),
      // The server updates yt-dlp itself, so a download never meets a half-replaced file.
      MONKEY_UPDATE_STAMP: args.has("--no-update") ? "" : path.join(data, "yt-dlp-checked.txt"),
    },
  });
  server.unref();
  fs.closeSync(log);
  // A first start can be slow while a virus scanner looks at it: it is given a
  // minute, unless it has already given up by itself.
  const until = Date.now() + 60_000;
  while (Date.now() < until && server.exitCode === null) {
    if (await health()) return;
    await sleep(250);
  }
  // It may have come up during that last wait.
  if (await health()) return;
  // Given up on: it must not stay behind with no window, holding the port.
  try {
    killServer(server.pid);
  } catch {}
  const log_ = path.join(data, "server.log");
  explain(say(`Monkey Music did not start. Details are in ${log_}`, `Monkey Music no inició. Los detalles están en ${log_}`));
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

const running = await health();
if (args.has("--stop")) {
  if (running && !running.pid) {
    explain(
      say(
        "This copy of Monkey Music could not be stopped. Restarting the computer stops it.",
        "No se pudo detener esta copia de Monkey Music. Reiniciar la computadora la detiene."
      )
    );
    process.exit(1);
  }
  if (running?.pid) {
    try {
      killServer(running.pid);
    } catch {}
    for (let i = 0; i < 40 && (await portBusy()); i++) await sleep(125);
  }
} else {
  if (!running) await startServer();
  if (!args.has("--no-open")) openWindow();
}
