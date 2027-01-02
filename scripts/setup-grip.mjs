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
    viewport: { width: 1200, height: 780 },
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
          current: { engine: 1 },
          quality: "Low",
          muted: true,
          reflections: false,
        }),
      );
  });
  const url = `http://127.0.0.1:${server.httpServer.address().port}/Race/`;
  await page.goto(url);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => (window.__RACE__.disposed = true));
  await page.getByRole("button", { name: "MY GARAGE", exact: true }).click();
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  assert.equal(await page.locator('[data-build="frontPressure"]').count(), 1);
  await page.getByRole("button", { name: "Compliant", exact: true }).click();
  assert.equal(
    await page.locator('[data-build="frontPreload"]').inputValue(),
    "5",
  );
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.current.engine),
    1,
  );
  for (const [key, value] of [
    ["frontPressure", 2.65],
    ["frontReboundDamping", 83],
    ["gear3", 1.65],
    ["tractionControl", 72],
    ["abs", 45],
  ]) {
    await page.locator(`[data-build="${key}"]`).evaluate((el, value) => {
      el.value = String(value);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  }
  fs.mkdirSync(".artifacts", { recursive: true });
  await page.locator('[data-build="frontPressure"]').scrollIntoViewIfNeeded();
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.garageCamera(2, false);
    g.graphics.draw(0.016);
  });
  await page.screenshot({ path: ".artifacts/setup-desktop.png" });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const options = await page
    .locator('[data-setting="handling"] option')
    .allTextContents();
  assert.deepEqual(options, ["Arcade", "Assisted", "Sport", "Simulation"]);
  await page.locator('[data-setting="handling"]').selectOption("Sport");
  await page.reload();
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => (window.__RACE__.disposed = true));
  const saved = await page.evaluate(() => window.__RACE__.save);
  assert.equal(saved.handling, "Sport");
  assert(Math.abs(saved.current.frontPressure - 2.65) < 1e-6);
  assert.equal(saved.current.frontReboundDamping, 83);
  assert.equal(saved.current.gear3, 1.65);
  assert.equal(saved.current.tractionControl, 72);
  await page.getByRole("button", { name: "MY GARAGE", exact: true }).click();
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  await page.setViewportSize({ width: 844, height: 390 });
  await page.locator('[data-build="rearPressure"]').scrollIntoViewIfNeeded();
  const layout = await page
    .locator('[data-build="rearPressure"]')
    .boundingBox();
  assert(layout && layout.x >= 0 && layout.x + layout.width <= 844);
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.resize();
    g.graphics.garageCamera(2, false);
    g.graphics.draw(0.016);
  });
  await page.screenshot({ path: ".artifacts/setup-landscape.png" });
  await page.setViewportSize({ width: 1200, height: 780 });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );
  await page.addStyleTag({
    content: "#app > :not(canvas) {display:none!important}",
  });
  const rendering = await page.evaluate(async () => {
    const g = window.__RACE__,
      { Motorcycle } = await import("/Race/src/physics/Motorcycle.ts"),
      m = g.preview,
      b = new Motorcycle({ ...g.save.current });
    b.frontWear = 0.15;
    b.rearWear = 0.9;
    b.brakeTemperature = 700;
    b.exhaustTemperature = 780;
    m.animate(b, 1);
    g.graphics.garageCamera(2, false);
    g.graphics.draw(0.016);
    const result = {
      garageVisible: g.garage.visible,
      modelVisible: m.root.visible,
      sceneChildren: g.graphics.scene.children.length,
      frontNormal: m.tireMaterial.normalScale.x,
      rearNormal: m.rearTireMaterial.normalScale.x,
      brakeGlow: m.brakeHeatMaterial.emissiveIntensity,
      exhaustGlow: m.exhaustHeatMaterial.emissiveIntensity,
    };
    window.thermalInspection = { m, b };
    return result;
  });
  assert(rendering.frontNormal > rendering.rearNormal);
  assert(rendering.brakeGlow > 0.5 && rendering.exhaustGlow > 0.2);
  // Explicit material-state inspection, not a screenshot claimed to be a live heat-up run.
  await page.screenshot({ path: ".artifacts/setup-thermal-inspection.png" });
  await page.evaluate(async () => {
    const g = window.__RACE__;
    g.mode = "Practice";
    await g.startRace();
    g.running = false;
    g.countdown = -1;
  });
  const live = await page.evaluate(() => {
    const g = window.__RACE__,
      b = g.bikes[0],
      m = g.models[0];
    b.speed = 35;
    g.control = {
      throttle: 0,
      brake: 0.8,
      steer: 0.2,
      shift: 0,
      tuck: false,
      assistLevel: "Sport",
    };
    for (let i = 0; i < 120; i++) g.fixedStep(1 / 120);
    m.animate(b, 1, 1);
    g.graphics.raceCamera(b, 1 / 60, false, m.viewPose);
    g.graphics.draw(0.016);
    return {
      heat: b.brakeTemperature,
      wear: b.frontWear,
      grip: b.availableGrip,
      crashed: b.crashed,
      finite: [b.x, b.z, b.lean, b.frontLoad, b.rearLoad].every(
        Number.isFinite,
      ),
      gear3: b.spec.ratios[2],
      frontPressure: b.build.frontPressure,
    };
  });
  assert(live.finite && !live.crashed);
  assert(live.heat > 50 && live.wear > 0);
  assert.equal(live.gear3, 1.65);
  assert(Math.abs(live.frontPressure - 2.65) < 1e-6);
  assert.deepEqual(errors, []);
  console.log(
    "PASS granular setup UI/save migration, four assist tiers, landscape layout, per-axle wear/thermal materials and live Game/Rapier braking",
    { rendering, live },
  );
} finally {
  await browser?.close();
  await server.close();
}
