// One command that keeps the browser and the installed app on the latest code.
//
//   node scripts/app.mjs              build, (re)start the server, open the browser
//   node scripts/app.mjs --no-build   just start the server (used at Windows startup)
//   node scripts/app.mjs --no-open    do not open a browser window
//   node scripts/app.mjs --lan        also allow phones on the same Wi-Fi
//   node scripts/app.mjs --private    allow phones by Tailscale's https address only
//   node scripts/app.mjs --stop       stop the server
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setUpSecureAddress } from "../server/tailscale.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = new Set(process.argv.slice(2));
// 5173 is the address the app was installed from, so the desktop icon, your
// playlists and your likes (stored per address) all stay.
const PORT = Number(process.env.PORT || 5173);
const APP_URL = `http://localhost:${PORT}`;
const LOG_FILE = path.join(root, ".monkey-server.log");
const DIST = path.join(root, "dist");
// New builds go here first, so a failed build never damages the running app.
const NEXT = path.join(root, "dist-next");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function fail(message) {
  console.error(`\n[monkey] ${message}\n`);
  process.exit(1);
}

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
  for (const host of ["127.0.0.1", "[::1]"]) {
    try {
      const res = await fetch(`http://${host}:${PORT}/api/health`, {
        signal: AbortSignal.timeout(1500),
      });
      const data = await res.json();
      if (data?.service === "monkey-music-api") return data;
    } catch {}
  }
  return null;
}

function portBusy(host) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port: PORT });
    const done = (busy) => {
      socket.destroy();
      resolve(busy);
    };
    socket.setTimeout(800, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

const anyPortBusy = async () => (await portBusy("127.0.0.1")) || (await portBusy("::1"));

async function stopServer() {
  const running = await health();
  if (!running) return false;
  if (!running.pid) {
    fail(
      `An older Monkey Music server is still running on port ${PORT}.\n` +
        `Close the terminal window that runs "npm run dev" (or restart the PC), then try again.`
    );
  }
  try {
    killServer(running.pid);
  } catch {}
  for (let i = 0; i < 40; i++) {
    if (!(await anyPortBusy())) return true;
    await sleep(125);
  }
  fail(`Could not stop the server on port ${PORT} (process ${running.pid}).`);
}

/** After an update there may be new packages: fetch them without being asked. */
function installMissing() {
  const { dependencies = {} } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const missing = Object.keys(dependencies).filter((name) => !fs.existsSync(path.join(root, "node_modules", name, "package.json")));
  if (!missing.length) return;
  console.log(`[monkey] Installing new packages (${missing.join(", ")})...`);
  const res = spawnSync("npm install --no-fund --no-audit", { cwd: root, stdio: "inherit", shell: true });
  if (res.status !== 0) fail('Could not install the new packages. Run "npm install" and try again.');
}

function build() {
  installMissing();
  const tsc = path.join(root, "node_modules", "typescript", "bin", "tsc");
  const vite = path.join(root, "node_modules", "vite", "bin", "vite.js");
  if (!fs.existsSync(tsc) || !fs.existsSync(vite)) {
    fail('Packages are missing. Run "npm install" first.');
  }
  for (const [label, argv] of [
    ["Checking the code", [tsc, "-b"]],
    ["Building the app", [vite, "build", "--outDir", NEXT, "--emptyOutDir"]],
  ]) {
    console.log(`[monkey] ${label}...`);
    const res = spawnSync(process.execPath, argv, { cwd: root, stdio: "inherit" });
    if (res.status !== 0) fail(`${label} failed. The previous version is left untouched.`);
  }
}

/** Put the finished build in place (with the server stopped). */
function publish() {
  fs.rmSync(DIST, { recursive: true, force: true });
  try {
    fs.renameSync(NEXT, DIST);
  } catch {
    // Windows can refuse a rename while a virus scanner holds a file: copy instead.
    fs.cpSync(NEXT, DIST, { recursive: true });
    fs.rmSync(NEXT, { recursive: true, force: true });
  }
}

async function startServer() {
  if (await anyPortBusy()) {
    fail(`Port ${PORT} is being used by another program. Close it and try again.`);
  }
  const log = fs.openSync(LOG_FILE, "w");
  const child = spawn(process.execPath, [path.join(root, "server", "prod.mjs")], {
    cwd: root,
    detached: true,
    windowsHide: true,
    stdio: ["ignore", log, log],
    env: {
      ...process.env,
      PORT: String(PORT),
      MONKEY_LAN: args.has("--lan") && !args.has("--private") ? "1" : "0",
      MONKEY_PRIVATE: args.has("--private") ? "1" : "0",
    },
  });
  child.unref();
  fs.closeSync(log);

  for (let i = 0; i < 60; i++) {
    const running = await health();
    if (running?.pid === child.pid) return;
    if (child.exitCode !== null) break;
    await sleep(250);
  }
  // Not left running half started, holding the port.
  try {
    if (child.exitCode === null) killServer(child.pid);
  } catch {}
  const tail = fs.readFileSync(LOG_FILE, "utf8").split("\n").slice(-15).join("\n");
  fail(`The server did not start. Last log lines:\n${tail}`);
}

/** The https address an iPhone needs to keep songs itself. */
async function offerSecureAddress() {
  const { address, why, detail } = await setUpSecureAddress();
  if (address) {
    console.log(`[monkey] iPhone with downloads on the phone: open the ${address} link shown under Library.`);
  } else if (why === "refused") {
    console.log(`[monkey] Tailscale did not set up the https address:\n${detail}`);
  } else if (why === "full") {
    console.log("[monkey] Tailscale already serves other things on all its https ports, so none was added.");
  } else if (why === "off") {
    console.log("[monkey] Turn Tailscale on to get the https address for your iPhone, then run this again.");
  }
}

function openBrowser() {
  const [command, argv] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", APP_URL]]
      : process.platform === "darwin"
      ? ["open", [APP_URL]]
      : ["xdg-open", [APP_URL]];
  const child = spawn(command, argv, { stdio: "ignore", detached: true, windowsHide: true });
  child.on("error", () => console.log(`[monkey] Open ${APP_URL} in your browser.`));
  child.unref();
}

if (args.has("--stop")) {
  if (await stopServer()) console.log("[monkey] Server stopped.");
} else {
  const needsBuild = !args.has("--no-build") || !fs.existsSync(path.join(DIST, "index.html"));
  if (needsBuild) build();
  await stopServer();
  if (needsBuild) publish();
  await startServer();
  console.log(`\n[monkey] Monkey Music is running at ${APP_URL}`);
  console.log("[monkey] The browser and the installed app now show the same version.");
  console.log('[monkey] You can close this window. Stop it any time with "npm run app:stop".');
  if (args.has("--private")) {
    console.log("[monkey] Private: nothing is open on the Wi-Fi. Phones come in by the https address only.");
    await offerSecureAddress();
  } else if (args.has("--lan")) {
    console.log("[monkey] Phone address: see Library > Phone on same Wi-Fi.");
    await offerSecureAddress();
  }
  if (!args.has("--no-open")) openBrowser();
}
