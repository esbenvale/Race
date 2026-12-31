import { launchBrowser } from "./browser.mjs";
import assert from "node:assert/strict";
const browser = await launchBrowser();
const errors = [];
try {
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
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.goto(process.env.PRODUCTION_URL || "http://localhost:4173", {
    timeout: 90000,
    waitUntil: "domcontentloaded",
  });
  await page.locator("#loading").waitFor({ state: "detached", timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__RACE__), undefined);
  await page.getByRole("button", { name: "LET’S RIDE", exact: false }).click();
  await page.locator('[data-action="start"]').click();
  await page.locator(".race-top").waitFor({ timeout: 90000 });
  await page.locator('[data-action="pause"]').click();
  await page.locator(".pause-modal").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS production bundle: WebGL startup, selection, race, pause, no dev hook, no runtime errors",
  );
  await context.close();
  const mobileContext = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  const mobile = await mobileContext.newPage();
  mobile.on("pageerror", (e) => errors.push(e.message));
  await mobile.goto("http://localhost:5173", {
    timeout: 90000,
    waitUntil: "domcontentloaded",
  });
  await mobile.waitForFunction(() => !!window.__RACE__, null, {
    timeout: 90000,
  });
  await mobile.evaluate(() => window.__RACE__.graphics.setQuality("Low"));
  await mobile.locator('[data-action="select"]').first().click();
  await mobile.locator('[data-action="mode"][data-value="Practice"]').click();
  await mobile.locator('[data-action="start"]').click();
  await mobile.locator(".race-top").waitFor({ timeout: 90000 });
  const steer = mobile.locator('[data-control="right"]'),
    rect = await steer.boundingBox(),
    cdp = await mobileContext.newCDPSession(mobile);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id: 1 },
    ],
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
  assert.deepEqual(errors, []);
  console.log(
    "PASS mobile steering release clears both input and pressed state",
  );
} finally {
  await browser.close();
}
