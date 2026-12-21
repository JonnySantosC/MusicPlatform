import { createAuraApiMiddleware } from "./server/backend.mjs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function injectProdApiPatchPlugin(): Plugin {
  return {
    name: "aura-inject-prod-api-patch",
    enforce: "pre",
    transform(code, id) {
      const clean = id.replace(/\\/g, "/");
      if (!/\/src\/main\.(tsx?|jsx?)$/.test(clean)) return null;
      if (code.includes("prodApiPatch")) return null;
      return {
        code: `import "./prodApiPatch";\n${code}`,
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [
    injectProdApiPatchPlugin(),
    react(),
    {
      name: "aura-music-api",
      configureServer(server) {
        server.middlewares.use(createAuraApiMiddleware());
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
});