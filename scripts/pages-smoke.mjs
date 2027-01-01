import { createServer } from "node:http";
import { readFile, readdir } from "node:fs/promises";
import { join, extname } from "node:path";
import { once } from "node:events";
import assert from "node:assert/strict";
import { launchBrowser } from "./browser.mjs";

// GitHub Pages has no Vite transformation or SPA fallback: reproduce that here.
const files = new Map();
async function collect(dir, prefix = "") {
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const relative = `${prefix}/${file.name}`;
    if (file.isDirectory()) await collect(join(dir, file.name), relative);
    else files.set(`/Race${relative}`, await readFile(join(dir, file.name)));
  }
}
await collect("dist");
const html = files.get("/Race/index.html").toString();
const entry = html.match(/<script\b[^>]*type="module"[^>]*src="([^"]+)"/)[1];
assert(entry.startsWith("/Race/assets/"), "Entry must resolve under /Race/");
assert(!html.includes('src="/src/'), "Never publish uncompiled TypeScript");
assert(html.includes('href="/Race/favicon.svg"'));
assert(html.match(/href="\/Race\/assets\/[^\"]+\.css"/));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
};
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  const filePath = path === "/Race/" ? "/Race/index.html" : path;
  const body = files.get(filePath);
  response.writeHead(body ? 200 : 404, {
    "Content-Type": types[extname(filePath)] || "application/octet-stream",
  });
  response.end(body || "Not found");
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const url = `http://127.0.0.1:${server.address().port}/Race/`;
let browser;
try {
  browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 1000, height: 700 },
  });
  await context.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        current: {},
        builds: [],
        bests: {},
        quality: "Low",
        volume: 0,
        manual: false,
      }),
    ),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  const errors = [];
  const badResponses = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("response", (response) => {
    if (response.status() >= 400) badResponses.push(response.url());
  });
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 90000 });
  await page.locator("#loading").waitFor({ state: "detached", timeout: 90000 });
  assert.equal(
    await page.locator("html").getAttribute("data-race-boot"),
    "ready",
  );
  assert.equal(await page.evaluate(() => window.__RACE__), undefined);
  const { version } = JSON.parse(await readFile("package.json", "utf8"));
  assert(
    (await page.getByTestId("app-version").innerText()).includes(`v${version}`),
    "Version must be rendered by the deployed bundle",
  );
  assert.equal(
    await page
      .locator("body")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(17, 24, 20)",
  );
  await page.getByRole("button", { name: "LET’S RIDE", exact: false }).click();
  await page.locator('[data-action="start"]').click();
  await page.locator(".race-top").waitFor({ timeout: 90000 });
  await page.locator('[data-action="pause"]').click();
  await page.locator(".pause-modal").waitFor();
  assert.deepEqual(
    badResponses,
    [],
    "All deployed assets must return HTTP 200",
  );
  assert.deepEqual(
    errors,
    [],
    "The deployed artifact must not log startup errors",
  );
  console.log(
    "PASS /Race/ static deployment: compiled JS/CSS, WebGL startup, race, pause, no 404s or runtime errors",
  );
  await context.close();

  // A broken entry is handled by the inline guard even when none of the bundle runs.
  const broken = await browser.newPage();
  await broken.route(`**${entry}`, (route) =>
    route.fulfill({ status: 404, body: "Missing bundle" }),
  );
  await broken.goto(url, { waitUntil: "domcontentloaded" });
  await broken.getByRole("alert").waitFor();
  assert.match(
    await broken.getByRole("alert").innerText(),
    /game files could not load/i,
  );
  assert.equal(
    await broken.locator("html").getAttribute("data-race-boot"),
    "failed",
  );
  assert(await broken.getByRole("button", { name: "RELOAD GAME" }).isVisible());
  await broken.close();
  console.log(
    "PASS missing-module regression: actionable error instead of an endless loading screen",
  );

  // A network request which never resolves must also have a bounded loading state.
  const slow = await browser.newPage();
  await slow.clock.install();
  await slow.route(`**${entry}`, (route) => route.abort("blockedbyclient"));
  // Remove the module script before parsing, so there is no immediate resource error.
  await slow.route(url, (route) =>
    route.fulfill({
      contentType: "text/html",
      body: html.replace(/<script\b[^>]*type="module"[^>]*><\/script>/, ""),
    }),
  );
  await slow.goto(url, { waitUntil: "domcontentloaded" });
  await slow.clock.runFor(46000);
  assert.match(await slow.getByRole("alert").innerText(), /taking too long/i);
  await slow.close();
  console.log("PASS startup timeout regression: stalled startup offers reload");
} finally {
  await browser?.close();
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}
