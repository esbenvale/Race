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
    hasTouch: true,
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
        volume: 0,
        quality: "Low",
        reflections: false,
        wetRoad: false,
      }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  fs.mkdirSync(".artifacts", { recursive: true });
  for (const index of process.env.REGION_IDS
    ? process.env.REGION_IDS.split(",").map(Number)
    : [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11]) {
    const stats = await page.evaluate(async (index) => {
      const g = window.__RACE__;
      g.trackIndex = index;
      g.mode = "Quick Race";
      await g.startRace();
      g.running = false;
      g.countdown = -1;
      const stream = g.environment.userData.stream;
      const chunks = stream.chunks.filter((c) =>
        c.id.startsWith("regional-kit:"),
      );
      const chunk = chunks[Math.floor(chunks.length / 3)];
      if (!chunk) throw new Error(`No regional kit on ${g.track.info.id}`);
      const anchor = g.track.nearest(chunk.x, chunk.z);
      const p = g.track.at(anchor.t - 55 / g.track.length),
        b = g.bikes[0];
      b.reset(
        p.position.x,
        p.position.y,
        p.position.z,
        Math.atan2(p.tangent.x, p.tangent.z),
      );
      stream.update(b.x, b.z, b.heading, 0, false, undefined, 160, Infinity);
      g.environment.userData.updateWater?.(2);
      g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 1 / 60));
      g.graphics.setQuality("Low");
      g.graphics.raceCamera(b, 2, false);
      document.getElementById("countdown").textContent = "";
      return {
        id: g.track.info.id,
        look: g.graphics.routeLook?.name,
        kitCount: stream.chunks.filter((c) => c.id.startsWith("regional-kit:"))
          .length,
        resident: stream.stats.resident,
        water: !!g.environment.userData.updateWater,
      };
    }, index);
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
    // Do not photograph the transient procedural foliage fallback.
    await page.waitForFunction(() => {
      const g = window.__RACE__,
        found = new Set();
      g.environment.traverse((o) => {
        if (o.userData.natureModel) found.add(o.userData.natureModel);
      });
      return (
        found.has("boulder") &&
        (g.track.info.biome === "desert" ||
          found.has(
            g.track.info.id === "alpine" || g.track.info.biome === "alpine"
              ? "pine"
              : "broadleaf",
          ))
      );
    });
    const snapshot = () =>
      page.evaluate(() => {
        const g = window.__RACE__,
          details = [];
        g.environment.traverse((o) => {
          if (o.userData.scenicKit) {
            let n = 0;
            o.traverse((m) => {
              if (m.isInstancedMesh) n += m.count;
            });
            details.push([o.userData.scenicKit, n]);
          }
        });
        g.graphics.draw(0.016);
        return details;
      });
    const low = await snapshot();
    assert(low.length > 0);
    assert(low.every(([, n]) => n > 30));
    assert(stats.look);
    assert(stats.kitCount > 3);
    assert(stats.resident <= 160);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => window.__RACE__.graphics.resize());
    await snapshot();
    await page.screenshot({
      path: `.artifacts/region-${stats.id}-touch-low.png`,
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.evaluate(() => {
      const g = window.__RACE__;
      g.graphics.resize();
      g.graphics.setQuality("High");
    });
    const high = await snapshot();
    assert.deepEqual(low, high);
    await page.screenshot({ path: `.artifacts/region-${stats.id}-high.png` });
    await page.evaluate(() => {
      const g = window.__RACE__,
        stream = g.environment.userData.stream;
      const chunks = stream.chunks.filter((c) =>
        c.id.startsWith("regional-kit:"),
      );
      const c = chunks[Math.floor(chunks.length / 3)],
        b = g.bikes[0];
      g.graphics.camera.position.set(
        b.x - Math.sin(b.heading) * 4,
        b.y + 2.5,
        b.z - Math.cos(b.heading) * 4,
      );
      g.graphics.camera.fov = 65;
      g.graphics.camera.updateProjectionMatrix();
      g.graphics.camera.lookAt(
        c.x,
        g.environment.userData.heightfield.height(c.x, c.z) + 3,
        c.z,
      );
      g.graphics.draw(0.016);
    });
    await page.screenshot({
      path: `.artifacts/region-${stats.id}-roadside.png`,
    });
    if (stats.water) {
      await page.evaluate(() => {
        const g = window.__RACE__,
          lake = g.track.info.id === "fjordline";
        const x = lake ? -930 : 300,
          z = lake ? 320 : 100;
        const level = lake ? -55 : -18;
        // Water-material inspection in the real world, not a riding-camera claim.
        g.environment.userData.stream.update(
          x,
          z,
          0,
          0,
          false,
          undefined,
          160,
          Infinity,
        );
        g.graphics.camera.position.set(x + 85, level + 110, z + 145);
        g.graphics.camera.lookAt(x, lake ? -55 : -18, z);
        g.environment.userData.updateWater(0.1);
        g.graphics.draw(0.016);
      });
      await page.screenshot({
        path: `.artifacts/region-${stats.id}-water.png`,
      });
    }
    console.log(
      "PASS regional scenery / shared Low-High models",
      JSON.stringify({ ...stats, visibleKits: high }),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS selected daylight routes, regional lighting, loaded materials, landscape-touch/desktop views; no WebGL errors",
  );
} finally {
  await browser?.close();
  await server.close();
}
