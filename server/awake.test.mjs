// The computer stays awake while a phone is using it, and only then.
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createKeepAwake, windowsScript } from "./awake.mjs";
import { createMonkeyApiMiddleware } from "./backend.mjs";

const MINUTE = 60_000;

/** A stand-in for spawn: keeps what was started. */
function starts() {
  const made = [];
  const run = (command, args) => {
    const child = Object.assign(new EventEmitter(), { command, args, killed: false, script: "", stdin: new PassThrough(), kill: () => (child.killed = true) });
    child.stdin.on("data", (d) => (child.script += d));
    made.push(child);
    return child;
  };
  return { made, run };
}

const answer = (bytes = 0) => Object.assign(new EventEmitter(), { socket: { bytesWritten: bytes } });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("keeping the computer awake", () => {
  it("does nothing on Linux, or when turned off", () => {
    for (const more of [{ platform: "linux", env: {} }, { platform: "win32", env: { MONKEY_NO_AWAKE: "1" } }]) {
      const { made, run } = starts();
      createKeepAwake({ ...more, run }).touch(answer());
      expect(made).toHaveLength(0);
    }
  });

  it("asks Windows once, and lets go ten minutes after the last request", () => {
    const { made, run } = starts();
    const awake = createKeepAwake({ platform: "win32", env: {}, run, pid: 42 });
    const first = answer();
    awake.touch(first);
    first.emit("close");
    vi.advanceTimersByTime(9 * MINUTE);
    const second = answer();
    awake.touch(second);
    second.emit("close");
    expect(made).toHaveLength(1);
    expect(made[0].command).toBe("powershell.exe");
    expect(made[0].args).toEqual(["-NoProfile", "-NonInteractive", "-Command", "-"]);
    vi.advanceTimersByTime(9 * MINUTE);
    expect(awake.awake).toBe(true);
    vi.advanceTimersByTime(MINUTE);
    expect([awake.awake, made[0].killed]).toEqual([false, true]);
    // Asked again later, it starts again.
    awake.touch(answer());
    expect(made).toHaveLength(2);
    expect(made[1].script).toBe(windowsScript(42));
    expect(made[1].script).toContain("Get-Process -Id 42");
  });

  it("counts a long download while it is moving, not once it has stopped", () => {
    const { made, run } = starts();
    const awake = createKeepAwake({ platform: "darwin", env: {}, run, pid: 7 });
    const big = answer(100);
    awake.touch(big);
    expect([made[0].command, made[0].args]).toEqual(["caffeinate", ["-i", "-w", "7"]]);
    big.socket.bytesWritten = 5000;
    vi.advanceTimersByTime(10 * MINUTE);
    expect(awake.awake).toBe(true);
    // A phone that went away without closing sends nothing more.
    vi.advanceTimersByTime(10 * MINUTE);
    expect(awake.awake).toBe(false);
  });

  it("does not keep trying where it cannot be done", () => {
    const { made, run } = starts();
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const awake = createKeepAwake({ platform: "win32", env: {}, run });
    awake.touch(answer());
    made[0].emit("exit", 1);
    awake.touch(answer());
    expect(made).toHaveLength(1);
    vi.advanceTimersByTime(11 * MINUTE);
    awake.touch(answer());
    expect(made).toHaveLength(2);
    expect(quiet).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});

describe("which requests keep it awake", () => {
  const ask = async (more) => {
    const touched = [];
    const api = createMonkeyApiMiddleware({ lan: false, awake: { touch: (res) => touched.push(res) } });
    const res = Object.assign(new EventEmitter(), { headers: {}, body: "", statusCode: 200 });
    res.setHeader = (k, v) => (res.headers[k] = v);
    res.end = (body) => (res.body = String(body ?? ""));
    res.writeHead = () => res;
    await api({ url: "/api/awake", method: "POST", headers: { host: "localhost:4173" }, socket: { remoteAddress: "127.0.0.1" }, ...more }, res);
    return { touched: touched.length, ...res };
  };

  it("are a phone's, never this computer's own", async () => {
    vi.useRealTimers();
    const own = await ask({});
    expect([own.touched, JSON.parse(own.body)]).toEqual([0, { ok: true }]);
    expect((await ask({ socket: { remoteAddress: "192.168.1.20" }, headers: { host: "192.168.1.10:4173" } })).touched).toBe(1);
    expect((await ask({ viaTailscale: true, headers: { host: "pc.tail.ts.net" } })).touched).toBe(1);
  });
});
