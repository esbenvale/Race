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
  assert.equal(await page.locator(".track-card").count(), 12);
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
  // Exercise Game.fixedStep + Rapier + the LIVE following camera, not just
  // a detached Motorcycle against a frozen camera.
  for (const mode of [0, 1, 2])
    for (const side of ["left", "right"]) {
      await page.evaluate((mode) => {
        const g = window.__RACE__,
          b = g.bikes[0],
          p = g.track.at(0);
        g.input.clear();
        g.countdown = -1;
        g.running = false;
        b.reset(
          p.position.x,
          p.position.y,
          p.position.z,
          Math.atan2(p.tangent.x, p.tangent.z),
        );
        b.speed = 22;
        g.graphics.cameraMode = mode;
        g.graphics.cameraHeadingReady = false;
      }, mode);
      await page.keyboard.down(side === "left" ? "ArrowLeft" : "ArrowRight");
      const moving = await page.evaluate(() => {
        const g = window.__RACE__,
          b = g.bikes[0];
        let peakSlide = 0,
          leanProjection = 0,
          futureProjection = 0,
          centerProjection = 0;
        for (let frame = 0; frame < 60; frame++) {
          g.control = { ...g.input.sample(1 / 60), assisted: true };
          g.fixedStep(1 / 120);
          g.fixedStep(1 / 120);
          g.models[0].animate(b, 1, 0, 1 / 60);
          g.graphics.raceCamera(b, 1 / 60, false, g.models[0].viewPose);
          peakSlide = Math.max(peakSlide, Math.abs(b.sideSpeed));
        }
        const camera = g.graphics.camera,
          pos = camera.position.clone().set(b.x, b.y, b.z);
        const model = g.models[0];
        model.root.updateMatrixWorld(true);
        const center = model.leanGroup.localToWorld(
          pos.clone().set(0, 0.33, 0),
        );
        const torsoTop = model.leanGroup.localToWorld(
          pos.clone().set(0, 1.3, 0),
        );
        const path = pos
          .clone()
          .add(
            camera.position
              .clone()
              .set(Math.sin(b.heading) * 8, 1, Math.cos(b.heading) * 8),
          );
        // Camera-heading reference ray: remains valid even when the body is
        // behind the eye in rider/cockpit mode.
        const neutral = pos
          .clone()
          .add(
            camera.position
              .clone()
              .set(
                Math.sin(g.graphics.cameraHeading) * 8,
                1,
                Math.cos(g.graphics.cameraHeading) * 8,
              ),
          );
        return {
          peakSlide,
          lean: torsoTop.project(camera).x - center.project(camera).x,
          path: path.project(camera).x - neutral.project(camera).x,
          crashed: b.crashed,
        };
      });
      await page.keyboard.up(side === "left" ? "ArrowLeft" : "ArrowRight");
      const direction = side === "left" ? -1 : 1;
      assert(
        moving.peakSlide < 0.001 && !moving.crashed,
        JSON.stringify(moving),
      );
      if (mode !== 2)
        assert(
          moving.lean * direction > 0.005,
          `Live camera ${mode}/${side}: ${JSON.stringify(moving)}`,
        );
      // First-person deliberately follows the displayed heading without lag;
      // its forward ray and camera-heading ray must now agree, not sweep aside.
      assert(
        mode === 2 ? Math.abs(moving.path) < 1e-8 : moving.path * direction > 0,
        `Following camera path ${mode}/${side}: ${JSON.stringify(moving)}`,
      );
    }
  console.log(
    "PASS full Game/Rapier moving-camera turns in all 3 riding cameras; no assisted side drift",
  );
  const support = await page.evaluate(() => {
    const g = window.__RACE__,
      f = g.environment.userData.heightfield,
      b = g.bikes[0];
    let x = f.minX + f.size * 0.28,
      z = f.minZ + f.size * 0.28;
    for (let i = 0; i < g.track.count; i += 40) {
      const p = g.track.samples[i],
        tx = p.position.x + p.normal.x * 120,
        tz = p.position.z + p.normal.z * 120;
      if (
        f.clearance(tx, tz) > 40 &&
        f.slope(tx, tz) < 0.35 &&
        Math.abs(f.height(tx, tz) - p.position.y) > 5
      ) {
        x = tx;
        z = tz;
        break;
      }
    }
    b.reset(x, f.height(x, z), z, 0);
    g.control = {
      throttle: 0,
      brake: 0,
      steer: 0,
      shift: 0,
      tuck: false,
      assisted: true,
    };
    for (let i = 0; i < 10; i++) g.fixedStep(1 / 120);
    g.graphics.raceCamera(b, 1 / 60, false, g.models[0].viewPose);
    return {
      terrainCollider: !!g.collision.terrainCollider,
      bodyHeight: b.y,
      ground: f.height(b.x, b.z),
      cameraHeight: g.graphics.camera.position.y,
      cameraGround: f.height(
        g.graphics.camera.position.x,
        g.graphics.camera.position.z,
      ),
    };
  });
  assert(
    support.terrainCollider &&
      Math.abs(support.bodyHeight - support.ground) < 0.02,
    JSON.stringify(support),
  );
  assert(
    support.cameraHeight >= support.cameraGround + 0.6,
    JSON.stringify(support),
  );
  console.log(
    "PASS real game off-road terrain support and camera ground clearance",
    support,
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
    g.graphics.cameraMode = 0;
    g.graphics.cameraHeadingReady = false;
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
    for (let i = 0; i < 100; i++) g.updateWorldStream();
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
  assert(
    stats.instances > 500 &&
      stats.lods > 0 &&
      stats.lods < 64 &&
      stats.particles > 0,
  );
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
  assert(
    low.grassVisible > 0,
    "Low quality keeps the SAME grass geometry, not a different mobile world",
  );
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
  for (const index of [3, 5, 6, 7]) {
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
      for (let i = 0; i < 160; i++) g.updateWorldStream();
      g.models[0].animate(b, 1);
      g.graphics.cameraHeadingReady = false;
      g.graphics.raceCamera(b, 10);
      g.graphics.draw(0.016);
      return {
        name: g.track.info.name,
        length: g.track.length,
        label: g.track.info.lengthLabel,
        samples: g.track.count,
        details: g.environment.userData.stream.chunks.some(
          (c) => c.id === "pits",
        ),
        streaming: g.environment.userData.stream.stats,
        instances: g.graphics.renderer.info.render.triangles,
      };
    });
    assert(
      route.length > (index === 3 ? 800 : 4500) &&
        route.samples > (index === 3 ? 1000 : 3000) &&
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
  const streaming = await page.evaluate(() => {
    const g = window.__RACE__,
      s = g.environment.userData.stream,
      b = g.bikes[0];
    const before = s.stats;
    const snapshot = () => {
      const values = [];
      g.environment.traverse((o) => {
        if (o.isMesh)
          values.push(
            `${o.geometry.uuid}:${o.geometry.attributes.position.count}:${o.count ?? 1}:${o.visible}`,
          );
      });
      return values.join("|");
    };
    const lowModels = snapshot();
    g.graphics.setQuality("High");
    const highModels = snapshot();
    g.graphics.setQuality("Low");
    const p = g.track.at(0.72);
    b.reset(
      p.position.x,
      p.position.y,
      p.position.z,
      Math.atan2(p.tangent.x, p.tangent.z),
    );
    g.updateWorldStream();
    const first = s.stats;
    for (let i = 0; i < 180; i++) g.updateWorldStream();
    const after = s.stats;
    const active = s.chunks.filter((c) => c.object);
    const farBuilt = active.filter(
      (c) =>
        Math.hypot(c.x - b.x, c.z - b.z) - c.radius > s.unloadDistance + 0.01,
    ).length;
    g.models[0].animate(b, 1);
    g.graphics.raceCamera(b, 1);
    g.graphics.draw(0.016);
    const old = g.environment;
    g.leaveRace();
    return {
      before,
      first,
      after,
      farBuilt,
      sameGeometry: lowModels === highModels,
      disposed:
        s.disposed && s.stats.resident === 0 && old.children.length === 0,
    };
  });
  assert(
    streaming.sameGeometry,
    "PC/mobile quality must preserve model geometry and placement",
  );
  assert(
    streaming.first.lastBuilt <= 1,
    "Low-end work is limited to one local factory per frame",
  );
  assert(
    streaming.after.evicted > streaming.before.evicted &&
      streaming.after.generated > streaming.before.generated,
  );
  assert(
    streaming.after.resident <= 160 &&
      streaming.after.resident < streaming.after.registered,
  );
  assert(streaming.farBuilt === 0 && streaming.disposed);
  console.log(
    "PASS streaming: distant meshes unbuilt, near-player regeneration, bounded residency, shared PC/mobile geometry, garage cleanup",
    streaming,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS high rendering, shared scene depth, skeleton, terrain, instances, particles, mobile fallback and effect toggles; no WebGL errors",
  );
} finally {
  await browser?.close();
  await server?.close();
}
