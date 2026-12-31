import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
let browser, server;
let gameURL = process.env.GAME_URL;
if (!gameURL) {
  const { createServer } = await import("vite");
  server = await createServer({
    server: { host: "127.0.0.1", port: 0, open: false, watch: null },
  });
  await server.listen();
  gameURL = `http://127.0.0.1:${server.httpServer.address().port}/Race/`;
}
const errors = [];
try {
  browser = await launchBrowser();
  const context = await browser.newContext({
    viewport: { width: 960, height: 640 },
  });
  await context.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        current: {},
        builds: [],
        bests: {},
        volume: 0,
        quality: "Low",
      }),
    ),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log("ERROR", e.message);
  });
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
      console.log("GPU ERROR", m.text().slice(0, 1800));
    }
  });
  await page.goto(gameURL, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !!window.__RACE__, null, { timeout: 90000 });
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  await page.locator('[data-action="select"]').first().click();
  await page.locator('[data-action="start"]').click();
  await page.locator(".race-top").waitFor();
  const stats = await page.evaluate(() => {
    const g = window.__RACE__;
    g.running = false;
    g.control = {
      throttle: 0.7,
      brake: 0,
      steer: 0,
      shift: 0,
      tuck: false,
      assisted: true,
    };
    g.countdown = -1;
    for (let i = 0; i < 240; i++) g.fixedStep(1 / 120);
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1));
    g.graphics.setQuality("High");
    g.graphics.raceCamera(g.bikes[0], 1);
    g.bikes[0].slip = 0.6;
    g.effects.update(0.05, g.bikes[0], true);
    g.graphics.draw(0.016);
    g.bikes[0].x += 0.2;
    g.graphics.raceCamera(g.bikes[0], 0.016);
    g.graphics.draw(0.016);
    const target = g.graphics.depthCapture.target,
      pixel = new Uint8Array(4);
    g.graphics.renderer.readRenderTargetPixels(
      target,
      Math.floor(target.width / 2),
      Math.floor(target.height / 2),
      1,
      1,
      pixel,
    );
    let instances = 0,
      lods = 0;
    g.environment.traverse((o) => {
      if (o.isInstancedMesh) instances += o.count;
      if (o.isLOD) lods++;
    });
    return {
      volume: g.graphics.volume.enabled,
      blur: g.graphics.blur.enabled,
      depth: [...pixel],
      heightmap: !!g.environment.userData.heightfield,
      instances,
      lods,
      particles: g.effects.cursor,
      rig: g.models[0].rider.bones[3].parent === g.models[0].rider.bones[2],
      sharedDepth:
        g.graphics.volume.uniforms.sceneDepth.value === target.texture,
    };
  });
  console.log("High pipeline", stats);
  assert(
    stats.volume &&
      stats.blur &&
      stats.heightmap &&
      stats.rig &&
      stats.sharedDepth,
  );
  assert(stats.instances > 1000 && stats.lods === 64 && stats.particles > 0);
  assert(stats.depth.some((v) => v > 0) && stats.depth.some((v) => v < 255));
  if (process.env.SCREENSHOTS) {
    fs.mkdirSync(".artifacts", { recursive: true });
    await page.screenshot({
      path: ".artifacts/graphics-high.png",
      timeout: 90000,
    });
  }
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.setQuality("Low");
    g.graphics.draw(0.016);
  });
  const low = await page.evaluate(() => {
    const g = window.__RACE__;
    let grassVisible = 0;
    g.environment.traverse((o) => {
      if (o.userData.detail === "grass" && o.visible) grassVisible++;
    });
    return {
      shadow: g.graphics.renderer.shadowMap.enabled,
      volume: g.graphics.volume.enabled,
      grassVisible,
    };
  });
  assert.equal(low.shadow, false);
  assert.equal(low.volume, false);
  assert.equal(low.grassVisible, 0);
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.configure({
      ...g.save,
      motionBlur: 0,
      shadows: false,
      volumetrics: false,
    });
    g.graphics.setQuality("High");
    g.graphics.raceCamera(g.bikes[0], 0.016);
    g.graphics.draw(0.016);
  });
  const disabled = await page.evaluate(() => ({
    shadow: window.__RACE__.graphics.renderer.shadowMap.enabled,
    blur: window.__RACE__.graphics.blur.enabled,
    volume: window.__RACE__.graphics.volume.enabled,
  }));
  assert.deepEqual(disabled, { shadow: false, blur: false, volume: false });
  assert.deepEqual(errors, []);
  console.log(
    "PASS high rendering, shared scene depth, skeleton, terrain, instances, particles, mobile fallback and effect toggles; no WebGL errors",
  );
} finally {
  await browser?.close();
  await server?.close();
}
