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
  assert.match(
    await page.getByTestId("app-version").textContent(),
    new RegExp(
      `v${JSON.parse(fs.readFileSync("package.json", "utf8")).version}`,
    ),
  );
  if (process.env.SCREENSHOTS) {
    fs.mkdirSync(".artifacts", { recursive: true });
    await page.evaluate(() => {
      const g = window.__RACE__;
      g.graphics.setQuality("High");
      g.graphics.garageYaw = -1.15;
      g.graphics.garageZoom = 3.6;
      g.graphics.garageCamera(2, false);
      g.graphics.draw(0.016);
    });
    await page.screenshot({
      path: ".artifacts/release-home.png",
      timeout: 90000,
    });
    await page.evaluate(() => {
      window.__RACE__.ui.root.style.visibility = "hidden";
    });
    await page.screenshot({
      path: ".artifacts/release-model.png",
      timeout: 90000,
    });
    await page.evaluate(() => {
      window.__RACE__.ui.root.style.visibility = "";
      window.__RACE__.graphics.setQuality("Low");
    });
  }
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const badge = page.getByTestId("app-version"),
      bounds = await badge.boundingBox();
    assert(await badge.isVisible());
    assert(
      bounds.x >= 0 && bounds.x + bounds.width <= width,
      `Version fits ${width}px portrait`,
    );
  }
  await page.setViewportSize({ width: 960, height: 640 });
  await page.locator('[data-action="select"]').first().click();
  assert.equal(await page.locator(".track-card").count(), 8);
  await page.locator('[data-action="start"]').click();
  await page.locator(".race-top").waitFor();
  // Regression: actual named buttons/keys must move the bike toward that side
  // of a frozen riding camera; checking input signs alone missed the original bug.
  for (const source of ["keyboard", "touch"])
    for (const side of ["left", "right"]) {
      await page.evaluate(() => {
        const g = window.__RACE__,
          b = g.bikes[0],
          p = g.track.at(0);
        g.running = false;
        g.input.clear();
        b.reset(
          p.position.x,
          p.position.y,
          p.position.z,
          Math.atan2(p.tangent.x, p.tangent.z),
        );
        b.speed = 25;
        g.graphics.cameraHeadingReady = false;
        g.graphics.raceCamera(b, 10);
      });
      const key = side === "left" ? "ArrowLeft" : "ArrowRight";
      if (source === "keyboard") await page.keyboard.down(key);
      else
        await page
          .locator(`[data-control="${side}"]`)
          .dispatchEvent("pointerdown", { pointerId: 7 });
      const projectedX = await page.evaluate(() => {
        const g = window.__RACE__,
          b = g.bikes[0],
          camera = g.graphics.camera;
        for (let i = 0; i < 120; i++) {
          const input = g.input.sample(1 / 120);
          b.step(
            1 / 120,
            { ...input, assisted: true },
            g.track.nearest(b.x, b.z),
            g.track.info.width,
          );
        }
        return camera.position
          .clone()
          .set(b.x, b.y + 0.7, b.z)
          .project(camera).x;
      });
      if (source === "keyboard") await page.keyboard.up(key);
      else
        await page
          .locator(`[data-control="${side}"]`)
          .dispatchEvent("pointerup", { pointerId: 7 });
      assert(
        projectedX * (side === "left" ? -1 : 1) > 0.02,
        `${source} ${side}: ${projectedX}`,
      );
    }
  console.log(
    "PASS actual keyboard/touch left and right move toward the correct screen edge",
  );
  const stats = await page.evaluate(() => {
    const g = window.__RACE__;
    const p = g.track.at(0),
      b = g.bikes[0];
    b.reset(
      p.position.x,
      p.position.y,
      p.position.z,
      Math.atan2(p.tangent.x, p.tangent.z),
    );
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
  // Start and render every new route through the real selector and lifecycle.
  for (const index of [5, 6, 7]) {
    await page.evaluate(() => {
      const g = window.__RACE__;
      g.leaveRace();
      g.show("select");
      g.graphics.setQuality("Low");
    });
    await page.locator(`[data-action="track"][data-value="${index}"]`).click();
    await page.locator('[data-action="start"]').click();
    await page.locator(".race-top").waitFor();
    const route = await page.evaluate(() => {
      const g = window.__RACE__;
      g.running = false;
      // Show the route beyond the paddock for scenery inspection.
      const p = g.track.at(0.22),
        b = g.bikes[0];
      b.reset(
        p.position.x,
        p.position.y,
        p.position.z,
        Math.atan2(p.tangent.x, p.tangent.z),
      );
      g.models[0].animate(b, 1);
      g.graphics.cameraHeadingReady = false;
      g.graphics.raceCamera(b, 10);
      g.graphics.draw(0.016);
      return {
        name: g.track.info.name,
        length: g.track.length,
        label: g.track.info.lengthLabel,
        samples: g.track.count,
        details: !!g.environment.getObjectByName(
          "Pit garages and race control",
        ),
        instances: g.graphics.renderer.info.render.triangles,
      };
    });
    assert(
      route.length > 4500 &&
        route.samples > 3000 &&
        route.details &&
        route.instances > 1000,
    );
    console.log("PASS long circuit", route);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: `.artifacts/release-route-${index}.png`,
        timeout: 90000,
      });
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS high rendering, shared scene depth, skeleton, terrain, instances, particles, mobile fallback and effect toggles; no WebGL errors",
  );
} finally {
  await browser?.close();
  await server?.close();
}
