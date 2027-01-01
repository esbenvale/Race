import assert from "node:assert/strict";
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
    viewport: { width: 1280, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({ version: 1, current: {}, quality: "Low", volume: 0 }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  for (const [width, height] of [
    [1280, 720],
    [844, 390],
    [390, 844],
    [320, 740],
  ]) {
    await page.setViewportSize({ width, height });
    const tab = page.getByRole("button", { name: "CREDITS", exact: true });
    assert(await tab.isVisible());
    const bounds = await tab.boundingBox();
    assert(
      bounds.x >= 0 && bounds.x + bounds.width <= width,
      `Credits tab fits ${width}px`,
    );
    assert(
      bounds.width >= 44 && bounds.height >= 44,
      "Credits has a touch-sized target",
    );
    await tab.click();
    await page
      .getByRole("heading", { name: "Credits.", exact: true })
      .waitFor();
    assert.equal(await tab.getAttribute("aria-current"), "page");
    assert(await page.getByText("Vaelric", { exact: true }).isVisible());
    assert(
      await page
        .getByText("Game Testing and Suggestions", { exact: true })
        .isVisible(),
    );
    // Selecting the current tab must not overwrite its Back destination.
    await tab.click();
    const licenses = page.getByRole("link", {
      name: /Third-party visual assets and licenses/,
    });
    assert.equal(
      await licenses.getAttribute("href"),
      "/Race/assets/CREDITS.md",
    );
    const overflow = await page
      .locator(".credits-page")
      .evaluate((el) => el.scrollWidth > el.clientWidth);
    assert(!overflow, `Credits content fits ${width}px`);
    await page.getByRole("button", { name: "Back", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__RACE__.ui.screen), "home");
    const badge = await page.getByTestId("app-version").boundingBox();
    assert(
      badge.x >= 0 && badge.x + badge.width <= width,
      `Version still fits ${width}px`,
    );
  }
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.getByRole("button", { name: "Explore garage" }).click();
  await page.getByRole("button", { name: "CREDITS", exact: true }).click();
  await page.getByRole("button", { name: "Back", exact: true }).click();
  assert.equal(await page.evaluate(() => window.__RACE__.ui.screen), "garage");
  assert.deepEqual(errors, []);
  console.log(
    "PASS Credits navigation, formal contributor acknowledgement, repeat selection, return navigation, mobile layout and asset-license link",
  );
} finally {
  await browser?.close();
  await server.close();
}
