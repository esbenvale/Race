import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";
import { launchBrowser } from "./browser.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, watch: null, open: false },
});
let browser;
try {
  await server.listen();
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1366, height: 860 },
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        quality: "Low",
        muted: true,
        reflections: false,
      }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  fs.mkdirSync(".artifacts", { recursive: true });
  await page.screenshot({ path: ".artifacts/valezor-home-desktop.png" });
  assert.equal(
    await page.title(),
    "VΛLΞZ∅R GT — Presented by Vale Corporations",
  );
  const career = page.locator('button[data-action="career"]');
  await career.dispatchEvent("pointerdown", { pointerId: 21, button: 0 });
  assert(await career.evaluate((b) => b.classList.contains("app-pressed")));
  await career.dispatchEvent("pointerup", { pointerId: 21, button: 0 });
  assert(!(await career.evaluate((b) => b.classList.contains("app-pressed"))));
  // Feedback tracks separate pointers and native keyboard activation without synthetic clicks.
  await career.dispatchEvent("pointerdown", { pointerId: 31, button: 0 });
  await career.dispatchEvent("pointerdown", { pointerId: 32, button: 0 });
  await career.dispatchEvent("pointerup", { pointerId: 31, button: 0 });
  assert(await career.evaluate((b) => b.classList.contains("app-pressed")));
  await career.dispatchEvent("pointercancel", { pointerId: 32, button: 0 });
  assert(!(await career.evaluate((b) => b.classList.contains("app-pressed"))));
  await career.dispatchEvent("keydown", { code: "Space", repeat: false });
  assert(await career.evaluate((b) => b.classList.contains("app-pressed")));
  await career.dispatchEvent("keyup", { code: "Space" });
  assert(!(await career.evaluate((b) => b.classList.contains("app-pressed"))));
  await career.click();
  await page.waitForSelector(".career-page");
  assert.equal(await page.locator(".career-grid button").count(), 6);
  assert.equal(
    await page.locator('[data-action="career-event"]:enabled').count(),
    1,
  );
  await page
    .locator('[data-action="career-upgrade"][data-value="engine"]')
    .click();
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.career.credits),
    1000,
  );
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.career.upgrades.engine),
    1,
  );
  await page.screenshot({ path: ".artifacts/valezor-career-desktop.png" });
  await page.locator('[data-action="settings"]').click();
  await page.locator(".binding-settings summary").click();
  await page.locator('[data-binding="throttle"]').selectOption("KeyT");
  assert.equal(
    await page.evaluate(() => window.__RACE__.input.bindings.throttle),
    "KeyT",
  );
  await page.locator('[data-binding="brake"]').selectOption("KeyT");
  assert.equal(
    await page.locator('[data-binding="brake"]').inputValue(),
    "KeyS",
  );
  await page.locator('[data-setting="weather"]').selectOption("Rain");
  await page.locator('[data-setting="daylightCycle"]').check();
  await page.locator('[data-action="close-overlay"]').click();
  await page
    .locator('[data-action="career-event"][data-value="rookie"]')
    .click();
  await page.waitForFunction(
    () => window.__RACE__.running && window.__RACE__.bikes.length === 5,
  );
  // Stop rAF for deterministic fixed-step checks and capture manually.
  const result = await page.evaluate(() => {
    const g = window.__RACE__;
    g.disposed = true;
    g.countdown = 0;
    g.input.keys.add("KeyT");
    for (let i = 0; i < 180; i++) {
      g.control = g.input.sample(1 / 120);
      g.fixedStep(1 / 120);
    }
    g.input.clear();
    g.environment.userData.stream.update(
      g.bikes[0].x,
      g.bikes[0].z,
      g.bikes[0].heading,
      0,
      true,
      undefined,
      160,
      Infinity,
    );
    g.graphics.raceCamera(g.bikes[0], 1, false, g.models[0].viewPose);
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 0.016));
    g.environment.userData.setWater(g.weather.water);
    g.environment.userData.setWet(true);
    g.rainFX.update(g.time, g.weather.rain, g.graphics.camera);
    g.graphics.draw(0.016);
    return {
      speed: g.bikes[0].speed,
      bike: g.bikes[0].build.bike,
      stage: g.bikes[0].build.engine,
      wet: g.bikes[0].surfaceWetness,
      rain: g.weather.rain,
      count: g.replay.count,
      hasWater: g.replay.waterFrames.some((v) => v > 0),
    };
  });
  console.log("career and wet session", result);
  assert(
    result.speed > 1 &&
      result.wet > 0.6 &&
      result.rain > 0.5 &&
      result.hasWater,
  );
  assert.equal(result.bike, "Naked");
  assert.equal(result.stage, 1);
  const conditions = await page.evaluate(() => {
    const g = window.__RACE__;
    g.running = false;
    g.disposed = false;
    g.frame(performance.now());
    g.disposed = true;
    g.running = true;
    return {
      fog: g.graphics.scene.fog.density,
      light: g.graphics.sky.material.uniforms.illumination.value,
      expected: g.weather.daylight,
      rainVisible: g.rainFX.group.visible,
    };
  });
  assert.equal(conditions.light, conditions.expected);
  assert(conditions.fog > 0.002 && conditions.rainVisible);
  await page.screenshot({ path: ".artifacts/valezor-rain-inspection.png" });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.entries[0].tracker.finished = true;
    g.entries[0].tracker.best = 95;
    g.entries[0].tracker.finishTime = 100;
    g.entries[0].tracker.completed = 1;
    g.finishRace();
  });
  assert(
    (await page.locator(".career-reward").textContent()).includes("1,200"),
  );
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.career.credits),
    2200,
  );
  await page.locator('[data-action="replay"]').click();
  const replay = await page.evaluate(() => {
    const g = window.__RACE__;
    const live = g.time;
    g.seekReplay(0.5);
    return {
      rain: g.replay.playbackConditions.rain,
      wet: g.bikes[0].surfaceWetness,
      live,
      gtime: g.time,
    };
  });
  assert(replay.rain > 0.5 && replay.wet > 0.6);
  assert.equal(replay.live, replay.gtime);
  await page.locator('[data-action="end-replay"]').click();
  await page.locator('[data-action="quit"]').click();
  // Inspect portrait/landscape bounds and verify reduced motion suppresses spring.
  for (const [name, width, height] of [
    ["landscape", 844, 390],
    ["portrait", 390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.__RACE__.show("home"));
    await page.screenshot({ path: `.artifacts/valezor-home-${name}.png` });
    const bounds = await page
      .locator(".topbar button:visible,.hero-actions button:visible")
      .evaluateAll((bs) =>
        bs.map((b) => ({
          action: b.dataset.action,
          x: b.getBoundingClientRect().x,
          y: b.getBoundingClientRect().y,
          w: b.getBoundingClientRect().width,
          h: b.getBoundingClientRect().height,
        })),
      );
    assert(
      bounds.every(
        (b) =>
          b.x >= -1 &&
          b.x + b.w <= width + 1 &&
          b.y >= 0 &&
          b.y + b.h <= height,
      ),
      JSON.stringify(bounds),
    );
    await page.locator('[data-action="career"]').click();
    await page.screenshot({ path: `.artifacts/valezor-career-${name}.png` });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  const home = page.locator('.brand[data-action="home"]');
  await home.dispatchEvent("pointerdown", { pointerId: 24, button: 0 });
  await home.dispatchEvent("pointerup", { pointerId: 24, button: 0 });
  assert.equal(await home.evaluate((b) => b.getAnimations().length), 0);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.show("garage");
    g.graphics.resize();
  });
  await page.locator('[data-build="bike"]').selectOption("Superbike");
  await page.locator('[data-build="model"]').selectOption("Endurance");
  await page.waitForFunction(
    () => window.__RACE__.preview.build.model === "Endurance",
  );
  const variant = await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.garageCamera(2, false);
    g.graphics.draw(0.016);
    const names = [];
    g.preview.root.traverse((o) => {
      if (o.name.includes("Endurance")) names.push(o.name);
    });
    return { names, model: g.save.current.model };
  });
  assert(
    variant.names.includes("Endurance high-volume nose cowl") &&
      variant.names.includes("Endurance tail cowl"),
  );
  await page.screenshot({ path: ".artifacts/valezor-endurance.png" });
  await page.locator('[data-build="bike"]').selectOption("Naked");
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.current.model),
    "Factory",
  );
  assert.deepEqual(errors, []);
  const fallback = await browser.newPage({
    viewport: { width: 844, height: 390 },
  });
  const fallbackErrors = [];
  fallback.on("pageerror", (e) => fallbackErrors.push(e.message));
  await fallback.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        quality: "Low",
        muted: true,
        reflections: false,
      }),
    ),
  );
  await fallback.route("**/assets/models/**", (r) => r.abort());
  await fallback.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/Race/`,
  );
  await fallback.waitForFunction(() => !!window.__RACE__?.preview);
  await fallback.waitForFunction(() =>
    document.querySelector(".asset-status")?.textContent.includes("FALLBACK"),
  );
  await fallback.evaluate(async () => {
    const g = window.__RACE__;
    g.disposed = true;
    g.mode = "Practice";
    await g.startRace();
    g.countdown = 0;
    g.control = { ...g.control, throttle: 1 };
    for (let i = 0; i < 120; i++) g.fixedStep(1 / 120);
  });
  assert(await fallback.evaluate(() => window.__RACE__.bikes[0].speed > 1));
  assert.deepEqual(fallbackErrors, []);
  await fallback.close();
  console.log(
    "VALEZOR UI / career / remapping / wet grip / replay / reduced motion PASS",
  );
} finally {
  await browser?.close();
  await server.close();
}
