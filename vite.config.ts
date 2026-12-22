import fs from "node:fs";
import path from "node:path";
import { createAuraApiMiddleware } from "./server/backend.mjs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Writes the build id and the list of built files into dist/sw.js. */
function stampServiceWorker(buildId: string): Plugin {
  let outDir = "dist";
  return {
    name: "aura-stamp-service-worker",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swFile = path.join(outDir, "sw.js");
      const assetDir = path.join(outDir, "assets");
      if (!fs.existsSync(swFile) || !fs.existsSync(assetDir)) return;
      const assets = fs.readdirSync(assetDir).map((f) => JSON.stringify(`/assets/${f}`));
      const source = fs
        .readFileSync(swFile, "utf8")
        .replace("__AURA_BUILD_ID__", buildId)
        .replace("/*__AURA_PRECACHE__*/", assets.join(", "));
      fs.writeFileSync(swFile, source);
    },
  };
}

export default defineConfig(({ command }) => {
  const buildId = command === "build" ? new Date().toISOString().slice(0, 19) : "dev";

  return {
    define: {
      __AURA_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      stampServiceWorker(buildId),
      {
        name: "aura-music-api",
        configureServer(server) {
          // The dev server listens on the network, so phones can reach it.
          server.middlewares.use(createAuraApiMiddleware({ lan: true }));
        },
      },
    ],
    optimizeDeps: {
      include: ["react", "react-dom", "framer-motion", "lucide-react", "zustand"],
    },
    build: {
      // Split the bundle into parallel chunks so the main app chunk stays
      // small. Vendor libs (react, framer-motion, zustand) change far less
      // often than app code, so they also stay cached between releases.
      rollupOptions: {
        output: {
          codeSplitting: {
            groups: [
              { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
              { name: "motion", test: /[\\/]node_modules[\\/](framer-motion|motion|popmotion|framesync)[\\/]/ },
              { name: "vendor", test: /[\\/]node_modules[\\/]/ },
            ],
          },
        },
      },
    },
    server: {
      host: true,
      port: 5173,
      strictPort: true,
      watch: {
        ignored: ["**/src-tauri/**", "**/src-tauri/target/**"],
      },
    },
  };
});
