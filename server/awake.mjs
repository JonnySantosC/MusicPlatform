// Keeps this computer from going to sleep while a phone is using it, so the next
// song is still there to be fetched. Windows and macOS; the screen may still
// turn off, and closing a laptop's lid still puts it to sleep.
import { spawn } from "node:child_process";

/** How long it stays awake after a phone last asked for something. */
const STAY = 10 * 60_000;

// 2147483649 is ES_CONTINUOUS | ES_SYSTEM_REQUIRED: no sleep while this runs.
// It ends by itself if the server that started it is gone.
export const windowsScript = (pid) =>
  `Add-Type -Namespace Monkey -Name Power -MemberDefinition '[System.Runtime.InteropServices.DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'\n` +
  `& { [void][Monkey.Power]::SetThreadExecutionState([uint32]2147483649); while (Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue) { Start-Sleep -Seconds 20 } }\n`;

export function createKeepAwake({ platform = process.platform, env = process.env, run = spawn, stayFor = STAY, pid = process.pid } = {}) {
  const able = env.MONKEY_NO_AWAKE !== "1" && (platform === "win32" || platform === "darwin");
  /** Answers still being sent, with how much had gone when last looked at. */
  const open = new Map();
  let child = null;
  let timer = null;
  let failedAt = -Infinity;

  function start() {
    if (child || Date.now() - failedAt < stayFor) return;
    const made =
      platform === "win32"
        ? run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "-"], { stdio: ["pipe", "ignore", "ignore"], windowsHide: true })
        : run("caffeinate", ["-i", "-w", String(pid)], { stdio: "ignore" });
    child = made;
    const gone = () => {
      // One stopped on purpose is no longer the current one.
      if (child !== made) return;
      child = null;
      failedAt = Date.now();
      console.error("[monkey-server] could not keep this computer awake");
    };
    made.on("error", gone);
    made.on("exit", gone);
    made.unref?.();
    if (platform === "win32") {
      made.stdin.on("error", () => {});
      made.stdin.end(windowsScript(pid));
    }
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
    const was = child;
    child = null;
    was?.kill();
  }

  function later() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      // A long download still coming down counts; one that has stopped does not.
      let moving = false;
      for (const [res, seen] of open) {
        const now = res.socket?.bytesWritten ?? 0;
        if (now <= seen) continue;
        moving = true;
        open.set(res, now);
      }
      if (moving) later();
      else stop();
    }, stayFor);
    timer.unref?.();
  }

  return {
    /** Whether this computer can be kept awake at all. */
    able,
    /** A phone asked for something; `res` is the answer to it. */
    touch(res) {
      if (!able) return;
      start();
      if (res) {
        open.set(res, res.socket?.bytesWritten ?? 0);
        res.once("close", () => {
          open.delete(res);
          if (child) later();
        });
      }
      later();
    },
    stop,
    get awake() {
      return child !== null;
    },
  };
}
