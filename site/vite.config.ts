import { rmSync } from "node:fs";
import { resolve } from "node:path";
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

export default defineConfig(({ mode }) => {
  const admin = mode === "admin";
  return {
    plugins: [react(), ...(admin ? [] : [dropLegacyHero()])],
    base: "/",
    build: {
      outDir: admin ? "dist-admin" : "dist",
      assetsDir: "assets",
      rollupOptions: {
        input: resolve(admin ? "admin.html" : "index.html"),
      },
    },
    server: {
      proxy: {
        "/api": {
          target: "http://127.0.0.1:8088",
          changeOrigin: true,
        },
      },
    },
  };
});
