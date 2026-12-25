import fs from "node:fs";
import path from "node:path";
import { createMonkeyApiMiddleware } from "./server/backend.mjs";
import { createLanGate, loadKey } from "./server/lan-gate.mjs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** Writes the build id and the list of built files into dist/sw.js. */
function stampServiceWorker(buildId: string): Plugin {
  let outDir = "dist";
  return {
    name: "monkey-stamp-service-worker",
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
        .replaceAll("__MONKEY_BUILD_ID__", buildId)
        .replace("/*__MONKEY_PRECACHE__*/", assets.join(", "));
      fs.writeFileSync(swFile, source);
    },
  };
}

export default defineConfig(({ command }) => {
  // Only this computer, unless MONKEY_LAN=1 asks for phones on the Wi-Fi too.
  const lan = process.env.MONKEY_LAN === "1";
  const buildId = command === "build" ? new Date().toISOString().slice(0, 19) : "dev";

  return {
    define: {
      __MONKEY_BUILD_ID__: JSON.stringify(buildId),
    },
    plugins: [
      react(),
      stampServiceWorker(buildId),
      {
        name: "monkey-music-api",
        configureServer(server) {
          // Phones on the Wi-Fi need the secret link, as with "npm run app:lan".
          const lanKey = lan ? loadKey(path.resolve(server.config.root, ".lan-key")) : null;
          if (lanKey) {
            const blocked = createLanGate(lanKey, { manifestFile: path.resolve(server.config.root, "public", "manifest.json") });
            server.middlewares.use((req, res, next) => {
              if (!blocked(req, res)) next();
            });
          }
          server.middlewares.use(createMonkeyApiMiddleware({ lan, lanKey }));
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
      host: lan ? true : "localhost",
      port: 5173,
      strictPort: true,
      watch: {
        ignored: ["**/src-tauri/**", "**/src-tauri/target/**"],
      },
    },
  };
});
