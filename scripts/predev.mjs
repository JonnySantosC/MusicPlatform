import { execSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const sidecar = path.join(
  projectRoot,
  "src-tauri",
  "binaries",
  "monkey-server-x86_64-pc-windows-msvc.exe"
);

function run(cmd) {
  try {
    execSync(cmd, { stdio: "ignore", windowsHide: true });
  } catch {}
}

// Windows only: the programs and the commands below exist nowhere else.
if (process.platform === "win32") {
  // 1. Fast kill of lingering Monkey Music processes (ignore if not running)
  run('taskkill /F /IM "monkey-music.exe" /T');
  run('taskkill /F /IM "monkey-server-x86_64-pc-windows-msvc.exe" /T');

  // 2. Free port 5173 only if something is actually listening
  try {
    const out = spawnSync("netstat", ["-ano"], {
      encoding: "utf8",
      windowsHide: true,
    }).stdout;
    const lines = (out || "").split(/\r?\n/);
    const pids = new Set();
    for (const line of lines) {
      // Columns: protocol, local address, remote address, state, process.
      const parts = line.trim().split(/\s+/);
      if (parts[1]?.endsWith(":5173") && parts[3] === "LISTENING") {
        const pid = parts[parts.length - 1];
        if (pid && pid !== "0" && Number(pid) !== process.pid) {
          pids.add(pid);
        }
      }
    }
    for (const pid of pids) {
      run(`taskkill /F /PID ${pid} /T`);
    }
  } catch {}
}

// 3. Ensure sidecar is writable/readable (fast, no PowerShell spawn)
if (fs.existsSync(sidecar)) {
  try {
    // Writable by its owner only: it is a program that gets run.
    fs.chmodSync(sidecar, 0o755);
  } catch {}
}

// 4. Only clear Vite cache when explicitly requested (keeps startup fast)
if (process.env.CLEAR_VITE === "1") {
  const viteCache = path.join(projectRoot, "node_modules", ".vite");
  if (fs.existsSync(viteCache)) {
    try {
      fs.rmSync(viteCache, { recursive: true, force: true });
    } catch {}
  }
}

console.log("[predev] Ready.");