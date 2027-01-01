import { launchBrowser } from "./browser.mjs";
import fs from "node:fs";
import assert from "node:assert/strict";
const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
page.setDefaultTimeout(90000);
const errors = [];
page.on("pageerror", (e) => {
  errors.push(e.message);
  console.log("ERROR", e.message);
});
page.on("console", (m) => {
  if (m.type() === "error") {
    errors.push(m.text());
    console.log("CONSOLE", m.text().slice(0, 300));
  }
});
fs.mkdirSync(".artifacts", { recursive: true });
const evalGame = (fn) => page.evaluate(fn);
const freeze = () =>
  page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
const thaw = () =>
  page.evaluate(() => {
    const g = window.__RACE__;
    g.disposed = false;
    g.lastTime = performance.now();
    g.frame(performance.now());
  });
const shot = async (name) => {
  if (!process.env.SCREENSHOTS) return;
  await freeze();
  await page.waitForTimeout(100);
  await page.screenshot({ path: `.artifacts/${name}.png`, timeout: 90000 });
  await thaw();
};
try {
  await page.goto(process.env.GAME_URL || "http://localhost:5173");
  await page.waitForFunction(() => !!window.__RACE__, null, { timeout: 60000 });
  await evalGame(() => {
    const g = window.__RACE__;
    g.graphics.setQuality("High");
    g.graphics.draw(0.016);
    g.graphics.setQuality("Low");
  });
  await page.waitForTimeout(800);
  await shot("home");
  console.log("PASS boot + WebGL");
  await page
    .getByRole("button", { name: "Explore garage", exact: false })
    .click();
  await page.waitForTimeout(300);
  assert.equal(await evalGame(() => window.__RACE__.ui.screen), "garage");
  await page.locator('[data-build="paint"]').fill("#d67654");
  await page.waitForTimeout(300);
  assert.equal(
    await evalGame(() => window.__RACE__.preview.build.paint),
    "#d67654",
  );
  await page
    .locator('[data-action="category"][data-value="Performance"]')
    .click();
  await page.locator('[data-build="engine"]').fill("3");
  await page.locator('[data-build="engine"]').dispatchEvent("change");
  await page.waitForTimeout(300);
  assert.equal(await evalGame(() => window.__RACE__.save.current.engine), 3);
  await shot("garage");
  await page.locator('[data-action="save-build"]').click();
  assert.equal(await evalGame(() => window.__RACE__.save.builds.length), 1);
  console.log("PASS live customization + performance + save");
  await page.locator('[data-action="select"]').click();
  await shot("circuits");
  await page.locator('[data-action="start"]').click();
  await page.waitForFunction(
    () => window.__RACE__.bikes.length === 5 && window.__RACE__.running,
    null,
    { timeout: 60000 },
  );
  await page.waitForTimeout(1000);
  await evalGame(() => {
    const g = window.__RACE__;
    g.countdown = -1;
    g.control = { throttle: 1, brake: 0, steer: 0, shift: 0, tuck: false };
    g.running = false;
    for (let i = 0; i < 360; i++) g.fixedStep(1 / 120);
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1));
    g.graphics.raceCamera(g.bikes[0], 1);
    g.graphics.draw(0.016);
  });
  const state = await evalGame(() => ({
    speed: window.__RACE__.bikes[0].speed,
    opponents: window.__RACE__.bikes.slice(1).map((b) => b.speed),
    time: window.__RACE__.time,
    finite: window.__RACE__.bikes.every((b) => Number.isFinite(b.x + b.z)),
  }));
  console.log("race state", state);
  assert(
    state.speed > 10 && state.opponents.every((s) => s > 5) && state.finite,
  );
  await shot("race");
  await evalGame(() => {
    window.__RACE__.running = true;
    window.__RACE__.pause();
  });
  assert.equal(await evalGame(() => window.__RACE__.ui.screen), "pause");
  await page.locator('[data-action="settings"]').click();
  await page.locator('[data-setting="manual"]').check();
  await page.locator('[data-action="close-overlay"]').click();
  assert.equal(await evalGame(() => window.__RACE__.ui.screen), "pause");
  console.log("PASS race + opponents + pause/settings");
  await evalGame(() => {
    window.__RACE__.finishRace();
  });
  assert.equal(await evalGame(() => window.__RACE__.ui.screen), "results");
  await page.locator('[data-action="replay"]').click();
  assert.equal(await evalGame(() => window.__RACE__.replaying), true);
  await page.locator('[data-action="end-replay"]').click();
  await page.locator('[data-action="quit"]').click();
  assert.equal(await evalGame(() => window.__RACE__.ui.screen), "garage");
  console.log("PASS results + replay + return to garage");
  await freeze();
  await page.reload({ waitUntil: "domcontentloaded", timeout: 90000 });
  await page.waitForFunction(() => !!window.__RACE__, null, { timeout: 90000 });
  assert.equal(await evalGame(() => window.__RACE__.save.current.engine), 3);
  assert.equal(
    await evalGame(() => window.__RACE__.save.current.paint),
    "#d67654",
  );
  assert.equal(await evalGame(() => window.__RACE__.save.builds.length), 1);
  console.log("PASS persisted profile after reload");
  await freeze();
  await page.close();
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const mobile = await context.newPage();
  mobile.setDefaultTimeout(90000);
  mobile.on("pageerror", (e) => errors.push(e.message));
  await mobile.goto(process.env.GAME_URL || "http://localhost:5173");
  await mobile.waitForFunction(() => !!window.__RACE__, null, {
    timeout: 60000,
  });
  await mobile.evaluate(() => window.__RACE__.graphics.setQuality("Low"));
  const version = mobile.getByTestId("app-version");
  assert(await version.isVisible());
  const vb = await version.boundingBox();
  assert(
    vb.x >= 0 && vb.x + vb.width <= 844,
    "Version badge fits mobile landscape",
  );
  await mobile.locator('[data-action="select"]').first().click();
  await mobile.locator('[data-action="mode"][data-value="Practice"]').click();
  await mobile.locator('[data-action="start"]').click();
  await mobile.waitForFunction(() => window.__RACE__.running, null, {
    timeout: 60000,
  });
  const touch = mobile.locator('[data-control="throttle"]');
  assert(await touch.isVisible());
  const cdp = await context.newCDPSession(mobile);
  const tb = await touch.boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: tb.x + tb.width / 2, y: tb.y + tb.height / 2, id: 1 }],
  });
  assert.equal(
    await mobile.evaluate(() => window.__RACE__.input.touch.throttle),
    1,
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  assert.equal(
    await mobile.evaluate(() => window.__RACE__.input.touch.throttle),
    0,
  );
  const steer = mobile.locator('[data-control="right"]');
  const sb = await steer.boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: sb.x + sb.width / 2, y: sb.y + sb.height / 2, id: 2 }],
  });
  assert.equal(
    await mobile.evaluate(() => window.__RACE__.input.touch.right),
    1,
  );
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await mobile.waitForFunction(() => window.__RACE__.input.touch.right === 0);
  assert.equal(
    await steer.evaluate((el) => el.classList.contains("pressed")),
    false,
  );
  await mobile.evaluate(() => {
    window.__RACE__.running = false;
    window.__RACE__.disposed = true;
  });
  if (process.env.SCREENSHOTS)
    await mobile.screenshot({ path: ".artifacts/mobile.png", timeout: 90000 });
  await context.close();
  console.log("PASS landscape touch press / cancel / release");
  assert.deepEqual(errors, []);
  console.log("PASS no browser runtime or WebGL errors");
} finally {
  await browser.close();
}
