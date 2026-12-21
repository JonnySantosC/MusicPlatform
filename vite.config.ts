// @ts-ignore - plain ESM backend module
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
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**", "**/src-tauri/target/**"],
    },
  },
});