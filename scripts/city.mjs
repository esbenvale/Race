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
    viewport: { width: 1280, height: 720 },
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
        current: {
          bike: "Supersport",
          paint: "#d8d2c5",
          accent: "#d6dce0",
          suitColor: "#30383f",
        },
        volume: 0,
        quality: "Low",
        reflections: false,
      }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(async () => {
    const g = window.__RACE__;
    g.disposed = true;
    g.trackIndex = 3;
    g.mode = "Quick Race";
    await g.startRace();
    g.running = false;
    g.countdown = -1;
  });
  fs.mkdirSync(".artifacts", { recursive: true });
  async function place(t) {
    await page.evaluate((t) => {
      const g = window.__RACE__,
        p = g.track.at(t),
        b = g.bikes[0];
      b.reset(
        p.position.x,
        p.position.y,
        p.position.z,
        Math.atan2(p.tangent.x, p.tangent.z),
      );
      g.environment.userData.stream.update(
        b.x,
        b.z,
        b.heading,
        0,
        false,
        undefined,
        160,
        1000,
      );
      g.environment.userData.updateLighting(b.x, b.z);
      g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 1 / 60));
      g.graphics.raceCamera(b, 2, false);
      document.getElementById("countdown").textContent = "";
    }, t);
    await page.waitForFunction(() => {
      let ready = true;
      window.__RACE__.environment.traverse((o) => {
        for (const m of Array.isArray(o.material) ? o.material : [o.material])
          for (const t of [m?.map, m?.normalMap, m?.roughnessMap])
            if (
              t?.image instanceof HTMLImageElement &&
              (!t.image.complete || !t.image.naturalWidth)
            )
              ready = false;
      });
      return ready;
    });
  }
  await place(0.075);
  const stats = await page.evaluate(() => {
    const g = window.__RACE__,
      city = g.environment.userData.city;
    let windows = 0,
      cityBlocks = 0,
      signs = 0;
    city.traverse((o) => {
      if (o.userData.cityBlock) cityBlocks++;
      if (o.name === "Recessed room windows") windows += o.count;
      if (o.name.includes("KITA COFFEE")) signs++;
    });
    g.graphics.draw(0.016);
    return {
      windows,
      cityBlocks,
      signs,
      lightCount: city.children.filter((o) => o.isPointLight).length,
      lit: city.children.filter((o) => o.isPointLight && o.intensity > 0)
        .length,
      headlamp: g.graphics.headlamp.visible,
      probe: !!g.graphics.cityProbe,
      stats: g.environment.userData.stream.stats,
    };
  });
  assert(stats.windows > 100);
  assert(stats.cityBlocks > 8);
  assert.equal(stats.lightCount, 8);
  assert(stats.lit > 0);
  assert(stats.headlamp && stats.probe);
  assert(stats.stats.resident <= 160);
  await page.screenshot({ path: ".artifacts/city-boulevard-low.png" });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.setQuality("High");
    g.graphics.options.reflections = true;
    g.graphics.draw(0.016);
  });
  await page.screenshot({ path: ".artifacts/city-boulevard-high.png" });
  await place(0.35);
  await page.evaluate(() => window.__RACE__.graphics.draw(0.016));
  await page.screenshot({ path: ".artifacts/city-corner-high.png" });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.cameraMode = 2;
    g.graphics.raceCamera(g.bikes[0], 2, false);
    g.models[0].setFirstPerson(true);
    g.graphics.draw(0.016);
  });
  await page.screenshot({ path: ".artifacts/city-cockpit-high.png" });
  assert.deepEqual(errors, []);
  console.log(
    "PASS city material loading, architecture, fixed local light budget, headlamp, reflection probe and High/Low rendering",
    JSON.stringify(stats),
  );
} finally {
  await browser?.close();
  await server.close();
}
