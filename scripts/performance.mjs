import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";
import { launchBrowser } from "./browser.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, watch: null, open: false },
});
let browser;
try {
  fs.mkdirSync(".artifacts", { recursive: true });
  await server.listen();
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() => {
    if (!localStorage.getItem("race-garage-v1"))
      localStorage.setItem(
        "race-garage-v1",
        JSON.stringify({
          version: 1,
          quality: "Low",
          muted: true,
          reflections: false,
        }),
      );
  });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/Race/`;
  await page.goto(url);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  // Exercise the real settings action and persistence, not only Graphics internals.
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.locator('[data-setting="quality"]').selectOption("Performance");
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("race-garage-v1")).quality,
    ),
    "Performance",
  );
  await page.reload();
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  assert.equal(
    await page.evaluate(() => window.__RACE__.graphics.quality),
    "Performance",
  );
  await page.evaluate(async () => {
    const g = window.__RACE__;
    g.disposed = true;
    g.graphics.setQuality("Low");
    g.trackIndex = 3;
    g.mode = "Quick Race";
    await g.startRace();
    g.running = false;
    g.countdown = -1;
    const b = g.bikes[0];
    g.environment.userData.stream.update(
      b.x,
      b.z,
      b.heading,
      0,
      true,
      undefined,
      160,
      Infinity,
    );
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 0.016));
    g.graphics.raceCamera(b, 2, false);
    g.environment.userData.updateLighting(b.x, b.z, 2);
  });
  await page.waitForTimeout(1500);
  const result = await page.evaluate(() => {
    const g = window.__RACE__,
      graphics = g.graphics,
      r = graphics.renderer;
    graphics.draw(0.016);
    const low = {
      calls: r.info.render.calls,
      triangles: r.info.render.triangles,
      buffer: [r.domElement.width, r.domElement.height],
      composer: [
        graphics.composer.readBuffer.width,
        graphics.composer.readBuffer.height,
      ],
      ratio: graphics.pixelRatio,
      batches: g.models.map((m) => m.root.userData.hardwareBatch),
    };
    const time = g.time,
      start = performance.now();
    for (let i = 0; i < 24; i++) g.fixedStep(1 / 120);
    const physics = {
      steps: 24,
      elapsedMs: performance.now() - start,
      simulatedSeconds: g.time - time,
    };
    graphics.setQuality("Auto");
    for (let i = 0; i < 5; i++) graphics.draw(0.25);
    const rescue = {
      tier: graphics.budget.tier,
      pixels: r.domElement.width * r.domElement.height,
      ratio: graphics.pixelRatio,
    };
    graphics.setQuality("High");
    const high = {
      low: graphics.low,
      composerWidth: graphics.composer.readBuffer.width,
    };
    graphics.setQuality("Performance");
    graphics.draw(0.016);
    const performancePreset = {
      pixels: r.domElement.width * r.domElement.height,
      composerWidth: graphics.composer.readBuffer.width,
    };
    graphics.invalidate();
    graphics.draw(0.016, false);
    const idleFrame = r.info.render.frame;
    graphics.draw(0.016, false);
    graphics.draw(0.016, false);
    return {
      low,
      physics,
      rescue,
      high,
      performancePreset,
      idleRenders: r.info.render.frame - idleFrame,
      webglError: r.getContext().getError(),
    };
  });
  assert.ok(result.low.buffer[0] * result.low.buffer[1] <= 720000);
  assert.deepEqual(result.low.composer, [1, 1]);
  assert.ok(result.low.batches.every((b) => b.removed > 0 && b.batches > 0));
  assert.ok(
    result.physics.simulatedSeconds > 0.19,
    "physics measurement must run real active fixed steps, not countdown",
  );
  assert.equal(result.rescue.tier, "rescue");
  assert.ok(result.rescue.pixels <= 360000);
  assert.equal(result.high.low, false);
  assert.ok(result.high.composerWidth > 1000);
  assert.ok(result.performancePreset.pixels <= 360000);
  assert.equal(result.performancePreset.composerWidth, 1);
  assert.equal(result.idleRenders, 0);
  assert.equal(result.webglError, 0);
  await page.screenshot({ path: ".artifacts/performance-city.png" });
  await page.close();
  const mobile = await browser.newContext({
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: true,
  });
  const phone = await mobile.newPage();
  phone.setDefaultTimeout(90000);
  await phone.goto(url);
  await phone.waitForFunction(() => !!window.__RACE__?.preview);
  const touch = await phone.evaluate(() => {
    const g = window.__RACE__;
    g.disposed = true;
    g.graphics.setQuality("Auto");
    g.graphics.draw(0.016);
    return {
      dpr: devicePixelRatio,
      low: g.graphics.low,
      pixels:
        g.graphics.renderer.domElement.width *
        g.graphics.renderer.domElement.height,
    };
  });
  assert.equal(touch.dpr, 3);
  assert.equal(touch.low, true);
  assert.ok(touch.pixels <= 720000);
  result.touch = touch;
  assert.deepEqual(errors, []);
  fs.mkdirSync(".artifacts", { recursive: true });
  fs.writeFileSync(
    ".artifacts/performance.json",
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser?.close();
  await server.close();
}
