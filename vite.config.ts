import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";

// https://vitejs.dev/config/
// Vite 8 / Rolldown: chunk splitting is declarative via output.codeSplitting.
// Localhost-only binding + strictPort: the dev server must never listen on
// external interfaces, and Electron/Playwright both expect exactly :8081.
export default defineConfig(() => ({
  server: {
    host: "127.0.0.1",
    port: 8081,
    strictPort: true,
    hmr: {
      overlay: false,
    },
  },
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: "react",
              test: /[\\/]node_modules[\\/](react|react-dom|scheduler|@tanstack)/,
              priority: 30,
            },
            {
              name: "motion",
              test: /[\\/]node_modules[\\/](framer-motion|motion)[\\/]/,
              priority: 30,
            },
            {
              name: "charts",
              test: /[\\/]node_modules[\\/](recharts|d3-|victory-vendor)/,
              priority: 30,
            },
            {
              name: "radix",
              test: /[\\/]node_modules[\\/]@radix-ui/,
              priority: 30,
            },
            {
              name: "icons",
              test: /[\\/]node_modules[\\/]lucide/,
              priority: 30,
            },
            {
              name: "engine-systems",
              test: /src[\\/]engine[\\/]systems[\\/]/,
              priority: 20,
            },
            {
              name: "engine",
              test: /src[\\/]engine[\\/]/,
              priority: 15,
            },
            {
              name: "vendor",
              test: /[\\/]node_modules[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
}));
