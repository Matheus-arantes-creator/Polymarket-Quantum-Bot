import { rmSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

function dropLegacyHero(): Plugin {
  return {
    name: "drop-legacy-hero",
    closeBundle() {
      rmSync("dist/hero", { recursive: true, force: true });
    },
  };
}

export default defineConfig({
  plugins: [react(), dropLegacyHero()],
  base: "/",
  build: {
    outDir: "dist",
    assetsDir: "assets",
  },
  server: {
    proxy: {
      "/api": {
        target: "http://127.0.0.1:8088",
        changeOrigin: true,
      },
    },
  },
});
