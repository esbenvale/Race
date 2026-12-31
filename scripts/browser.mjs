import { chromium } from "@playwright/test";
import serverChromium from "@sparticuz/chromium";
import fs from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
// The npm-distributed browser keeps verification independent of a CDN download.
const browserEnv = { ...process.env };
if (process.platform === "linux") {
  const require = createRequire(import.meta.url);
  const archive = join(
    dirname(require.resolve("@sparticuz/chromium")),
    "../bin/al2023.tar.br",
  );
  const dir = join(tmpdir(), "race-browser-libs");
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(join(dir, "lib/libnspr4.so"))) {
    execFileSync("tar", ["-xf", "-", "-C", dir], {
      input: brotliDecompressSync(fs.readFileSync(archive)),
    });
  }
  browserEnv.LD_LIBRARY_PATH =
    join(dir, "lib") +
    (process.env.LD_LIBRARY_PATH ? ":" + process.env.LD_LIBRARY_PATH : "");
}
export const launchBrowser = async () =>
  chromium.launch({
    headless: true,
    executablePath:
      process.env.CHROMIUM_PATH || (await serverChromium.executablePath()),
    args: serverChromium.args,
    env: browserEnv,
  });
