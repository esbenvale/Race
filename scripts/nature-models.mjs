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
  const errors = [],
    requests = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("request", (r) => {
    if (/models\/nature\/.*glb/.test(r.url())) requests.push(r.url());
  });
  await page.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        current: {},
        quality: "Low",
        volume: 0,
        reflections: false,
      }),
    ),
  );
  const url = `http://127.0.0.1:${server.httpServer.address().port}/Race/`;
  await page.goto(url);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    const g = window.__RACE__,
      draw = g.graphics.draw.bind(g.graphics);
    window.renderNature = () => draw(0.016);
    g.graphics.draw = () => {};
  });
  assert.equal(requests.length, 0, "garage must not request forest models");
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.mode = "Practice";
    g.show("select");
  });
  await page.getByRole("button", { name: "TO THE GRID" }).click();
  await page.waitForFunction(
    () => window.__RACE__.running && !!window.__RACE__.environment,
  );
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.running = false;
    g.countdown = 0;
    g.disposed = true;
    const b = g.bikes[0],
      s = g.environment.userData.stream;
    s.update(b.x, b.z, b.heading, 0, false, undefined, 160, 1000);
  });
  await page.waitForFunction(() => {
    const g = window.__RACE__;
    const found = new Set();
    g.environment.traverse((o) => {
      if (o.userData.natureModel) found.add(o.userData.natureModel);
    });
    return ["broadleaf", "boulder", "ground-pine"].every((k) => found.has(k));
  });
  const desktop = await page.evaluate(() => {
    const g = window.__RACE__,
      kinds = {},
      failures = [];
    g.environment.traverse((o) => {
      if (o.userData.natureError) failures.push(o.userData.natureError);
      if (o.isInstancedMesh && o.userData.natureModel) {
        const key = o.userData.natureModel;
        const record = (kinds[key] ||= {
          parts: [],
          instances: 0,
          textures: true,
        });
        record.parts.push(o.geometry.index.count);
        record.instances += o.count;
        record.textures &&= !!o.material.map;
      }
    });
    for (const r of Object.values(kinds))
      r.parts = [...new Set(r.parts)].sort((a, b) => a - b);
    const b = g.bikes[0];
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 1 / 60));
    g.graphics.raceCamera(b, 1, false);
    g.graphics.renderer.setPixelRatio(1);
    document.getElementById("countdown").textContent = "";
    window.renderNature();
    return { kinds, failures, stream: g.environment.userData.stream.stats };
  });
  assert.deepEqual(desktop.failures, []);
  assert(desktop.stream.resident <= 160);
  assert(Object.values(desktop.kinds).every((r) => r.textures));
  assert.equal(
    new Set(requests).size,
    requests.length,
    "one request per model per stream",
  );
  fs.mkdirSync(".artifacts", { recursive: true });
  await page.screenshot({ path: ".artifacts/nature-road.png" });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.setQuality("High");
    window.renderNature();
  });
  await page.screenshot({ path: ".artifacts/nature-road-high.png" });
  // Dedicated roadside view of real resident tiles; no separately composed showcase.
  await page.evaluate(() => {
    const g = window.__RACE__;
    let tree;
    g.environment.traverse((o) => {
      if (!tree && o.isInstancedMesh && o.userData.natureModel === "broadleaf")
        tree = o;
    });
    const m = tree.instanceMatrix.array;
    const x = m[12],
      y = m[13],
      z = m[14];
    g.graphics.setQuality("Low");
    g.graphics.camera.position.set(x + 12, y + 5, z + 18);
    g.graphics.camera.lookAt(x, y + 4.5, z);
    g.graphics.camera.fov = 52;
    g.graphics.camera.updateProjectionMatrix();
    window.renderNature();
  });
  await page.screenshot({ path: ".artifacts/nature-roadside.png" });
  // Eviction must dispose instance buffers, while retained prototype geometry survives.
  const eviction = await page.evaluate(async () => {
    const g = window.__RACE__,
      stream = g.environment.userData.stream;
    let instance, geometry;
    g.environment.traverse((o) => {
      if (!instance && o.isInstancedMesh && o.userData.natureModel) {
        instance = o;
        geometry = o.geometry;
      }
    });
    let instancesDisposed = 0,
      geometryDisposed = 0;
    instance.addEventListener("dispose", () => instancesDisposed++);
    geometry.addEventListener("dispose", () => geometryDisposed++);
    stream.update(1e6, 1e6, 0, 0, false, undefined, 160, 1000);
    const atEviction = {
      instancesDisposed,
      geometryDisposed,
      resident: stream.stats.resident,
    };
    stream.dispose();
    await new Promise((resolve) => setTimeout(resolve, 150));
    return {
      atEviction,
      geometryDisposed,
      shared: stream.shared.size,
      children: stream.owner.children.length,
    };
  });
  assert.equal(eviction.atEviction.instancesDisposed, 1);
  assert.equal(eviction.atEviction.geometryDisposed, 0);
  assert.equal(eviction.atEviction.resident, 0);
  assert.equal(eviction.geometryDisposed, 1);
  assert.equal(eviction.shared, 0);
  assert.equal(eviction.children, 0);
  async function alpineParts(target) {
    await target.evaluate(async () => {
      const g = window.__RACE__;
      g.trackIndex = 1;
      await g.startRace();
      g.running = false;
      g.disposed = true;
      const b = g.bikes[0];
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
    });
    await target.waitForFunction(() => {
      const found = new Set();
      window.__RACE__.environment.traverse((o) => {
        if (o.userData.natureModel) found.add(o.userData.natureModel);
      });
      return found.has("pine") && found.has("fir");
    });
    return target.evaluate(() => {
      const parts = {};
      window.__RACE__.environment.traverse((o) => {
        if (o.isInstancedMesh && o.userData.natureModel)
          (parts[o.userData.natureModel] ||= []).push(o.geometry.index.count);
      });
      for (const k in parts)
        parts[k] = [...new Set(parts[k])].sort((a, b) => a - b);
      return parts;
    });
  }
  const alpineDesktop = await alpineParts(page);
  // Touch uses identical source parts, not a low-poly alternate model.
  await page.close();
  const context = await browser.newContext({
    viewport: { width: 960, height: 540 },
    isMobile: true,
    hasTouch: true,
  });
  const touch = await context.newPage();
  touch.on("pageerror", (e) => errors.push(e.message));
  await touch.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        current: {},
        quality: "Low",
        volume: 0,
        reflections: false,
      }),
    ),
  );
  await touch.goto(url);
  await touch.waitForFunction(() => !!window.__RACE__?.preview);
  await touch.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.draw = () => {};
    g.mode = "Practice";
    g.show("select");
  });
  await touch.getByRole("button", { name: "TO THE GRID" }).click();
  await touch.waitForFunction(
    () => window.__RACE__.running && !!window.__RACE__.environment,
  );
  await touch.evaluate(() => {
    const g = window.__RACE__;
    g.running = false;
    g.disposed = true;
    const b = g.bikes[0];
    g.environment.userData.stream.update(
      b.x,
      b.z,
      b.heading,
      0,
      true,
      undefined,
      160,
      1000,
    );
  });
  await touch.waitForFunction(() => {
    const found = new Set();
    window.__RACE__.environment.traverse((o) => {
      if (o.userData.natureModel) found.add(o.userData.natureModel);
    });
    return found.size === 3;
  });
  const mobile = await touch.evaluate(() => {
    const kinds = {};
    window.__RACE__.environment.traverse((o) => {
      if (o.isInstancedMesh && o.userData.natureModel)
        (kinds[o.userData.natureModel] ||= []).push(o.geometry.index.count);
    });
    for (const k in kinds)
      kinds[k] = [...new Set(kinds[k])].sort((a, b) => a - b);
    return kinds;
  });
  for (const k in mobile) assert.deepEqual(mobile[k], desktop.kinds[k].parts);
  const alpineMobile = await alpineParts(touch);
  assert.deepEqual(alpineMobile, alpineDesktop);
  assert.deepEqual(errors, []);
  console.log(
    "PASS lazy licensed PBR nature models, instancing, eviction/disposal and identical desktop/touch geometry",
    JSON.stringify({ desktop, mobile, alpineDesktop, alpineMobile, eviction }),
  );
} finally {
  await browser?.close();
  await server.close();
}
