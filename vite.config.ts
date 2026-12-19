// @ts-ignore - plain ESM backend module
import { createAuraApiMiddleware } from "./server/backend.mjs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "aura-music-api",
      configureServer(server) {
        server.middlewares.use(createAuraApiMiddleware());
      },
    },
  ],
  server: {
    host: true,
    port: 5173,
    strictPort: true,
  },
});