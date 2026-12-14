import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    testTimeout: 20000,
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/test/**/*.{test,spec}.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: [
        "src/engine/**/*.{ts,tsx}",
        "src/persistence/**/*.{ts,tsx}",
        "src/store/**/*.{ts,tsx}",
      ],
      exclude: ["src/test/**", "src/**/*.d.ts", "src/engine/types.ts"],
      reporter: ["text", "json", "html"],
    },
  },
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "./src") },
  },
});
