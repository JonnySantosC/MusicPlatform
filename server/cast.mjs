// Lets a TV or speaker on your Wi-Fi fetch the song being cast.
//
// The main server only answers this computer, and a cast device cannot reach
// "localhost". So a second, tiny server starts the first time you cast. It
// serves nothing but the files you cast, each behind an unguessable link.
import crypto from "node:crypto";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { isPrivateIPv4 } from "./security.mjs";

const MAX_SHARED = 50;
// Adapters made by VPNs and virtual machines, which a TV cannot reach.
const VIRTUAL_ADAPTER = /virtual|vethernet|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|vpn|^(tun|tap|utun|veth|br-)/i;

/** This computer's most likely address on the home network. */
export function lanAddress(interfaces = os.networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(interfaces)) {
    for (const net of list ?? []) {
      if (net.family !== "IPv4" || net.internal || !isPrivateIPv4(net.address)) continue;
      let score = net.address.startsWith("192.168.") ? 3 : net.address.startsWith("10.") ? 2 : 1;
      if (net.address.startsWith("169.254.")) score = 0; // no router: last resort
      if (VIRTUAL_ADAPTER.test(name)) score -= 10;
      found.push({ address: net.address, score });
    }
  }
  return found.sort((a, b) => b.score - a.score)[0]?.address ?? null;
}

/**
 * serveFile(file, mime, req, res) streams one file, including Range requests.
 * Set AURA_CAST_ADDRESS if the automatic network address is the wrong one.
 */
export function createCastShare({
  serveFile,
  findAddress = () => process.env.AURA_CAST_ADDRESS || lanAddress(),
}) {
  const shared = new Map(); // token -> { file, mime }
  let server = null;
  let starting = null;

  async function handle(req, res) {
    const token = /^\/m\/([a-f0-9]{32})\.\w+$/.exec(req.url || "")?.[1];
    const item = token && shared.get(token);
    if (!item || !["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Range, Content-Type");
    res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
    if (req.method === "OPTIONS") {
      res.statusCode = 204;
      res.end();
      return;
    }
    try {
      await serveFile(item.file, item.mime, req, res);
    } catch {
      res.statusCode = 404;
      res.end();
    }
  }

  function start() {
    starting ??= new Promise((resolve, reject) => {
      server = http.createServer((req, res) => void handle(req, res));
      server.once("error", (err) => {
        starting = null;
        reject(err);
      });
      server.listen(0, "0.0.0.0", () => {
        server.unref();
        resolve(server.address().port);
      });
    });
    return starting;
  }

  return {
    /** A link the cast device can open, or null when there is no home network. */
    async share(file, mime) {
      const address = findAddress();
      if (!address) return null;
      const port = await start();
      // The same file keeps the same link.
      let token = [...shared].find(([, item]) => item.file === file)?.[0];
      if (!token) token = crypto.randomBytes(16).toString("hex");
      shared.delete(token);
      shared.set(token, { file, mime });
      if (shared.size > MAX_SHARED) shared.delete(shared.keys().next().value);
      return `http://${address}:${port}/m/${token}${path.extname(file).toLowerCase()}`;
    },
    close() {
      server?.close();
      server?.closeAllConnections();
      server = null;
      starting = null;
      shared.clear();
    },
  };
}
