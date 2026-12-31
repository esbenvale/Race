import { defineConfig } from "vitest/config";
export default defineConfig({
  // GitHub project Pages serves this repository at /Race/, not the domain root.
  base: "/Race/",
  server: { host: "0.0.0.0", allowedHosts: true },
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        manualChunks: {
          three: ["three"],
          physics: ["@dimforge/rapier3d-compat"],
        },
      },
    },
  },
  test: { environment: "node" },
});
