import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const srcDir = path.join(root, "src-tauri", "binaries");
const outDir = path.join(root, "src-tauri", "target", "release");
const outBinDir = path.join(outDir, "bin");

const files = ["yt-dlp.exe", "ffmpeg.exe", "ffprobe.exe"];

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(outBinDir, { recursive: true });

for (const f of files) {
  const src = path.join(srcDir, f);
  if (!fs.existsSync(src)) continue;
  fs.copyFileSync(src, path.join(outDir, f));
  fs.copyFileSync(src, path.join(outBinDir, f));
}

console.log("[copy-release-assets] Copied media tools to release folder.");
