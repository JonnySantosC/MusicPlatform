// Tailscale can give this computer an https address of its own, which is what an
// iPhone needs before it will keep songs itself and open the app with the
// computer off. Only your own Tailscale devices can reach that address.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/**
 * Where Tailscale hands those visitors in. A door of its own: they arrive from
 * this computer itself, and must not be taken for someone sitting at it.
 */
export const securePort = (env = process.env) => Number(env.MONKEY_SECURE_PORT || 6173);

function command(env) {
  if (env.MONKEY_TAILSCALE) return env.MONKEY_TAILSCALE;
  const places =
    process.platform === "win32"
      ? [path.join(env.ProgramFiles || "C:\\Program Files", "Tailscale", "tailscale.exe")]
      : process.platform === "darwin"
      ? ["/Applications/Tailscale.app/Contents/MacOS/Tailscale"]
      : [];
  return places.find((file) => fs.existsSync(file)) ?? "tailscale";
}

const run = (args, env, timeout = 8000) =>
  new Promise((resolve) => {
    execFile(command(env), args, { timeout, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) =>
      resolve({ ok: !error, missing: error?.code === "ENOENT", stdout: String(stdout), stderr: String(stderr) })
    );
  });

const json = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

/** This computer's Tailscale name, such as "den.tail1234.ts.net". */
async function ownName(env, exec) {
  const status = await exec(["status", "--json"], env);
  if (status.missing) return { why: "missing" };
  const data = status.ok ? json(status.stdout) : null;
  const name = data?.Self?.DNSName?.replace(/\.$/, "");
  return data?.BackendState === "Running" && name?.endsWith(".ts.net") ? { name } : { why: "off" };
}

/** The Tailscale account this computer is signed in to, or null. */
export async function ownerLogin(env = process.env, exec = run) {
  const status = await exec(["status", "--json"], env);
  const data = status.ok ? json(status.stdout) : null;
  const login = data?.User?.[data?.Self?.UserID]?.LoginName?.toLowerCase();
  // A "tagged" computer belongs to no one person.
  return login && login !== "tagged-devices" ? login : null;
}

/** The https ports Tailscale serves, and which of them already leads to us. */
async function served(name, port, env, exec) {
  const status = await exec(["serve", "status", "--json"], env);
  const config = (status.ok && json(status.stdout)) || {};
  const ours = Object.entries(config.Web ?? {}).find(
    ([address, web]) =>
      address.startsWith(`${name}:`) && new RegExp(`(127\\.0\\.0\\.1|localhost):${port}/?$`).test(web?.Handlers?.["/"]?.Proxy ?? "")
  );
  return {
    taken: new Set(Object.keys(config.TCP ?? {}).map(Number)),
    ours: ours ? Number(ours[0].slice(name.length + 1)) : null,
  };
}

const addressOf = (name, https) => `https://${name}${https === 443 ? "" : `:${https}`}`;

/** The https address that already leads here, or null. */
export async function secureAddress(env = process.env, exec = run) {
  const { name } = await ownName(env, exec);
  if (!name) return null;
  const { ours } = await served(name, securePort(env), env, exec);
  return ours ? addressOf(name, ours) : null;
}

/**
 * Asks Tailscale to lead its https address here. Tailscale remembers it, so it
 * is still so after a restart. Anything else it already serves is left alone.
 * Answers { address } or { why, detail }.
 */
export async function setUpSecureAddress(env = process.env, exec = run) {
  const { name, why } = await ownName(env, exec);
  if (!name) return { why };
  const port = securePort(env);
  const now = await served(name, port, env, exec);
  if (now.ours) return { address: addressOf(name, now.ours) };
  const https = [443, 8443, 10000].find((candidate) => !now.taken.has(candidate));
  if (!https) return { why: "full" };
  const set = await exec(["serve", "--bg", "--yes", `--https=${https}`, `http://127.0.0.1:${port}`], env, 20000);
  const after = await served(name, port, env, exec);
  if (after.ours) return { address: addressOf(name, after.ours) };
  return { why: "refused", detail: (set.stderr || set.stdout).trim().split("\n").slice(-6).join("\n") };
}
