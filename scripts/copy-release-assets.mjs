import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(root, "src-tauri", "binaries");
const outDir = path.join(root, "src-tauri", "target", "release");
const outBinDir = path.join(outDir, "bin");

const files = ["yt-dlp.exe", "ffmpeg.exe", "ffprobe.exe"];

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(outBinDir, { recursive: true });

const missing = [];

for (const f of files) {
  const src = path.join(srcDir, f);
  if (!fs.existsSync(src)) {
    missing.push(f);
    continue;
  }
  fs.copyFileSync(src, path.join(outDir, f));
  fs.copyFileSync(src, path.join(outBinDir, f));
}

if (missing.length) console.warn(`[copy-release-assets] Missing from src-tauri/binaries, not copied: ${missing.join(", ")}`);
else console.log("[copy-release-assets] Copied media tools to release folder.");
