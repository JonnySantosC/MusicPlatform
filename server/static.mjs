// Serves the built web app (the dist/ folder).
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream";
import { PAGE_HEADERS } from "./headers.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".map": "application/json; charset=utf-8",
};

async function fileAt(distDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const full = path.join(distDir, path.normalize(`/${decoded}`));
  if (full !== distDir && !full.startsWith(distDir + path.sep)) return null;
  const stat = await fsp.stat(full).catch(() => null);
  return stat?.isFile() ? full : null;
}

export function createStaticHandler(distDir) {
  const root = path.resolve(distDir);

  return async function serveStatic(req, res) {
    const { pathname } = new URL(req.url || "/", "http://localhost");
    if (req.method !== "GET" && req.method !== "HEAD") return false;

    let file = await fileAt(root, pathname);
    // Page addresses (no file extension) get the app shell.
    if (!file && !path.extname(pathname)) file = await fileAt(root, "/index.html");
    if (!file) return false;

    const hashed = file.startsWith(path.join(root, "assets") + path.sep);
    res.statusCode = 200;
    for (const [name, value] of Object.entries(PAGE_HEADERS)) res.setHeader(name, value);
    res.setHeader("Content-Type", TYPES[path.extname(file).toLowerCase()] || "application/octet-stream");
    // Hashed bundles never change; everything else must be re-checked so a
    // new build shows up immediately in both the browser and the installed app.
    res.setHeader("Cache-Control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
    if (req.method === "HEAD") {
      res.end();
      return true;
    }
    // pipeline closes the file when the other end goes away; pipe() does not.
    pipeline(fs.createReadStream(file), res, () => {});
    return true;
  };
}
