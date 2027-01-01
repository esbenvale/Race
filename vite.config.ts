import { defineConfig } from "vitest/config";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const version = JSON.parse(
  readFileSync(new URL("./package.json", import.meta.url), "utf8"),
).version;
let revision = "local";
try {
  revision = execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
    encoding: "utf8",
  }).trim();
} catch {
  /* Source archives have no .git. */
}
export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(version),
    __BUILD_REVISION__: JSON.stringify(revision),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString()),
  },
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
  test: {
    environment: "node",
    // Heightfield/physics suites are CPU-heavy. Avoid oversubscribing shared
    // CI runners and turning valid map-generation checks into timeout failures.
    maxWorkers: process.env.CI ? 2 : undefined,
  },
});
