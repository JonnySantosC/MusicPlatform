import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { createAuraApiMiddleware } from "./backend.mjs";

const DIST = path.resolve(process.cwd(), "dist");
const api = createAuraApiMiddleware();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".mp3": "audio/mpeg",
  ".webmanifest": "application/manifest+json",
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname.startsWith("/api/")) {
      return api(req, res, () => {
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ error: "API route not found" }));
      });
    }

    let pathname = decodeURIComponent(url.pathname);
    if (pathname === "/") pathname = "/index.html";
    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    let file = path.join(DIST, safeRel);
    if (!file.startsWith(DIST)) {
      res.statusCode = 403;
      res.end("Forbidden");
      return;
    }

    try {
      const st = await fsp.stat(file);
      if (st.isDirectory()) file = path.join(file, "index.html");
    } catch {
      file = path.join(DIST, "index.html");
    }

    const ext = path.extname(file).toLowerCase();
    res.setHeader("Content-Type", MIME[ext] || "application/octet-stream");
    const stream = fs.createReadStream(file);
    stream.on("error", () => {
      res.statusCode = 404;
      res.end("Not found");
    });
    stream.pipe(res);
  } catch (err) {
    console.error("[prod]", err);
    res.statusCode = 500;
    res.end("Internal server error");
  }
});

const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "0.0.0.0";
server.listen(port, host, () => {
  console.log(`Aura Music production server running at http://${host}:${port}`);
});