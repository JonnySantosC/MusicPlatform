// The https address Tailscale gives: another device's door into this computer.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isAllowedHost } from "./security.mjs";
import { ownerLogin, secureAddress, setUpSecureAddress } from "./tailscale.mjs";

/** Stands in for the "tailscale" command. */
function fake({ running = true, config = {}, refuse = false } = {}) {
  const asked = [];
  const exec = async (args) => {
    asked.push(args.join(" "));
    const ok = (data) => ({ ok: true, stdout: JSON.stringify(data), stderr: "" });
    if (args[0] === "status") return ok({ BackendState: running ? "Running" : "Stopped", Self: { DNSName: "den.tail1.ts.net." } });
    if (args[1] === "status") return ok(config);
    if (refuse) return { ok: false, stdout: "", stderr: "Access denied" };
    const port = args.find((a) => a.startsWith("--https=")).slice(8);
    config.TCP = { ...config.TCP, [port]: { HTTPS: true } };
    config.Web = { ...config.Web, [`den.tail1.ts.net:${port}`]: { Handlers: { "/": { Proxy: args.at(-1) } } } };
    return ok({});
  };
  return { exec, asked };
}

describe("asking Tailscale for the https address", () => {
  it("sets it up once, and finds it again", async () => {
    const t = fake();
    expect(await secureAddress({}, t.exec)).toBe(null);
    expect(await setUpSecureAddress({}, t.exec)).toEqual({ address: "https://den.tail1.ts.net" });
    expect(t.asked).toContain("serve --bg --yes --https=443 http://127.0.0.1:6173");
    expect(await secureAddress({}, t.exec)).toBe("https://den.tail1.ts.net");
    const before = t.asked.length;
    await setUpSecureAddress({}, t.exec);
    expect(t.asked.slice(before).some((a) => a.startsWith("serve --bg"))).toBe(false);
  });

  it("leaves alone what Tailscale already serves", async () => {
    const config = { TCP: { 443: { HTTPS: true } }, Web: { "den.tail1.ts.net:443": { Handlers: { "/": { Proxy: "http://127.0.0.1:8080" } } } } };
    const t = fake({ config });
    expect(await setUpSecureAddress({}, t.exec)).toEqual({ address: "https://den.tail1.ts.net:8443" });
    expect(config.Web["den.tail1.ts.net:443"].Handlers["/"].Proxy).toBe("http://127.0.0.1:8080");
  });

  it("says why when it cannot", async () => {
    expect((await setUpSecureAddress({}, fake({ running: false }).exec)).why).toBe("off");
    expect(await setUpSecureAddress({}, fake({ refuse: true }).exec)).toEqual({ why: "refused", detail: "Access denied" });
    expect((await setUpSecureAddress({}, async () => ({ ok: false, missing: true, stdout: "", stderr: "" }))).why).toBe("missing");
  });
});

describe("whose computer it is", () => {
  const says = (data) => async () => ({ ok: true, stdout: JSON.stringify(data), stderr: "" });
  it("is read from Tailscale, and a tagged computer is nobody's", async () => {
    expect(await ownerLogin({}, says({ Self: { UserID: 5 }, User: { 5: { LoginName: "Me@Example.com" } } }))).toBe("me@example.com");
    expect(await ownerLogin({}, says({ Self: { UserID: 5 }, User: { 5: { LoginName: "tagged-devices" } } }))).toBe(null);
    expect(await ownerLogin({}, async () => ({ ok: false, stdout: "", stderr: "" }))).toBe(null);
  });
});

const freePort = () =>
  new Promise((resolve) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });

const ask = (port, pathname, headers = {}, send) =>
  new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: pathname, method: send ? "POST" : "GET", headers }, (res) => {
      let body = "";
      res.on("data", (d) => (body += d));
      res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end(send);
  });

// The stand-in "tailscale" is a script, which Windows cannot run as a command.
describe.skipIf(process.platform === "win32")("the door Tailscale comes in by", () => {
  let dir, child, port, secure, key;
  const name = "den.tail1.ts.net";
  const from = (who = "100.101.102.103", login = "owner@example.com") => ({ host: name, "x-forwarded-for": who, "tailscale-user-login": login });

  /** What the computer itself asks and decides. */
  const computer = async (action = "", id) => {
    const res = await ask(
      port,
      `/api/devices${action && `/${action}`}`,
      { host: `localhost:${port}`, ...(id && { "content-type": "application/json" }) },
      id && JSON.stringify({ id })
    );
    return { status: res.status, ...JSON.parse(res.body) };
  };
  /** Opens the app on a device, approves it, and gives back its cookies. */
  const approved = async (who, login) => {
    const cookie = `monkey_key=${key}`;
    const first = await ask(secure, "/", { ...from(who, login), cookie });
    const [device] = first.headers["set-cookie"][0].split(";");
    const list = await computer();
    await computer("approve", list.waiting.at(-1).id);
    return { ...from(who, login), cookie: `${cookie}; ${device}` };
  };

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "monkey-door-"));
    [port, secure] = [await freePort(), await freePort()];
    // A stand-in "tailscale" that says whose computer this is.
    const tailscale = path.join(dir, "tailscale.cjs");
    fs.writeFileSync(
      tailscale,
      `#!/usr/bin/env node\nconsole.log(JSON.stringify({ BackendState: "Running", Self: { DNSName: "${name}.", UserID: 7 }, User: { 7: { LoginName: "owner@example.com" } } }));\n`,
      { mode: 0o755 }
    );
    fs.writeFileSync(path.join(dir, ".tailscale-people"), "# my sister\nSis@Example.com\n");
    child = spawn(process.execPath, [path.join(path.dirname(fileURLToPath(import.meta.url)), "prod.mjs")], {
      cwd: dir,
      stdio: "ignore",
      env: { ...process.env, PORT: String(port), MONKEY_LAN: "1", MONKEY_SECURE_PORT: String(secure), MONKEY_NO_UNPACKED: "1", MONKEY_TAILSCALE: tailscale },
    });
    for (let i = 0; i < 100; i++) {
      try {
        await ask(secure, "/");
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    key = fs.readFileSync(path.join(dir, ".lan-key"), "utf8");
  }, 20000);

  afterAll(async () => {
    const gone = new Promise((r) => child.once("exit", r));
    child.kill();
    await gone;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it("is locked, though the connection comes from this computer", async () => {
    expect((await ask(secure, "/api/health", from())).status).toBe(403);
    const let_in = await ask(secure, `/?key=${key}`, from());
    expect(let_in.status).toBe(302);
    expect(let_in.headers["set-cookie"][0]).toContain("; Secure");
  });

  it("waits for the computer to approve each new device", async () => {
    const cookie = `monkey_key=${key}`;
    const page = await ask(secure, "/", { ...from(), cookie, "user-agent": "Mozilla/5.0 (iPhone)", "accept-language": "es-MX" });
    expect(page.status).toBe(403);
    const code = page.headers["x-monkey-code"];
    expect(code).toMatch(/^\d{4}$/);
    expect(page.body).toContain(`<b>${code}</b>`);
    expect(page.body).toContain("Falta tu aprobación");
    const set = page.headers["set-cookie"][0];
    expect(set).toContain("HttpOnly; Secure");
    const mine = `${cookie}; ${set.split(";")[0]}`;
    // Waiting: nothing else is given, and asking again adds no second request.
    expect((await ask(secure, "/api/offline/list", { ...from(), cookie: mine })).status).toBe(403);
    expect((await ask(secure, "/", { ...from(), cookie: mine })).headers["x-monkey-code"]).toBe(code);
    const { waiting } = await computer();
    expect(waiting.map((d) => [d.name, d.code, d.login])).toEqual([["iPhone", code, "owner@example.com"]]);
    // The secret itself is nowhere on the computer.
    const saved = fs.readFileSync(path.join(dir, ".devices.json"), "utf8");
    expect(saved).not.toContain(set.split(";")[0].split("=")[1]);
    expect(JSON.stringify(waiting)).not.toContain("hash");

    // A phone cannot approve itself.
    expect((await ask(secure, "/api/devices", { ...from(), cookie: mine })).status).toBe(403);
    expect((await computer("approve", waiting[0].id)).approved).toHaveLength(1);
    expect((await ask(secure, "/api/health", { ...from(), cookie: mine })).status).toBe(200);
    expect((await ask(secure, "/api/devices", { ...from(), cookie: mine })).status).toBe(403);
    // Copied to someone else's account, the same cookies open nothing.
    expect((await ask(secure, "/api/health", { ...from("100.1.1.2", "sis@example.com"), cookie: mine })).status).toBe(403);

    // Removed: shut out at once.
    expect((await computer("remove", waiting[0].id)).approved).toEqual([]);
    expect((await ask(secure, "/api/health", { ...from(), cookie: mine })).status).toBe(403);
    expect((await computer("approve", "nothing")).status).toBe(404);
  });

  it("never gives what only the computer itself may do", async () => {
    const headers = await approved();
    const health = await ask(secure, "/api/health", headers);
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body).installed).toBe(false);
    for (const only of ["/api/device/save", "/api/stream/cleanup", "/api/jam/status", "/api/local/scan?path=/"]) {
      expect([only, (await ask(secure, only, headers)).status]).toEqual([only, 403]);
    }
    expect(JSON.parse((await ask(secure, "/api/info", headers)).body).lanUrl ?? "").not.toContain(key);
  });

  it("asks for an approved account as well as the key", async () => {
    const cookie = `monkey_key=${key}`;
    for (const login of ["stranger@example.com", ""]) {
      const res = await ask(secure, "/api/health", { ...from("100.1.1.1", login), cookie });
      expect([login, res.status]).toEqual([login, 403]);
    }
    expect((await ask(secure, "/api/health", { ...from("100.1.1.1", "stranger@example.com"), cookie })).body).toContain(".tailscale-people");
    const sis = await approved("100.1.1.2", "sis@example.com");
    expect((await ask(secure, "/api/health", sis)).status).toBe(200);
    // Listed, but without the key.
    expect((await ask(secure, "/api/health", from("100.1.1.2", "sis@example.com"))).status).toBe(403);
  });

  it("is never public, even with the key and the right name", async () => {
    const res = await ask(secure, "/api/health", { ...from(), cookie: `monkey_key=${key}`, "tailscale-funnel-request": "?1" });
    expect(res.status).toBe(403);
  });

  it("lets a guest listen, not delete or look through the computer", async () => {
    const sis = await approved("100.1.1.2", "sis@example.com");
    expect(JSON.parse((await ask(secure, "/api/offline/list", sis)).body)).toEqual({ files: [] });
    for (const only of ["/api/offline/delete/vid00000001", "/api/local/stream?path=/etc/passwd", "/api/connect/state", "/api/device/save"]) {
      expect([only, (await ask(secure, only, sis)).status]).toEqual([only, 403]);
    }
    expect((await ask(secure, "/api/cached/batch?ids=vid00000001", sis)).status).toBe(200);
    // Not the owner's own phone either: what is saved here is deleted here.
    const mine = await approved();
    expect((await ask(secure, "/api/offline/delete/vid00000001", mine)).status).toBe(403);
  });

  it("shuts one guesser out without shutting out the others", async () => {
    for (let i = 0; i < 20; i++) await ask(secure, "/?key=wrongwrong", from("100.64.0.9"));
    expect((await ask(secure, `/?key=${key}`, from("100.64.0.9"))).status).toBe(429);
    expect((await ask(secure, `/?key=${key}`, from("100.64.0.10"))).status).toBe(302);
  });

  it("takes a Tailscale name only at that door", async () => {
    expect(isAllowedHost(name)).toBe(false);
    expect(isAllowedHost(name, { tailscale: true })).toBe(true);
    expect(isAllowedHost("evil.example", { tailscale: true })).toBe(false);
    expect((await ask(port, "/api/health", { host: name })).status).toBe(403);
    expect((await ask(port, "/api/health", { host: `localhost:${port}` })).status).toBe(200);
  });
});
