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
    viewport: { width: 1100, height: 720 },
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
        current: {},
        quality: "Low",
        volume: 0,
        routeEvents: true,
        reflections: false,
      }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  // Exercise the real frame/model/UI loop without saturating software WebGL.
  // Explicit captures below render the actual scene once.
  await page.evaluate(() => {
    const g = window.__RACE__,
      draw = g.graphics.draw.bind(g.graphics);
    window.renderRoadcraft = () => draw(0.016);
    g.graphics.draw = () => {};
  });
  assert.match(
    await page.locator('[data-testid="app-version"]').innerText(),
    new RegExp(
      JSON.parse(fs.readFileSync("package.json", "utf8")).version.replaceAll(
        ".",
        "\\.",
      ),
    ),
  );
  await page.getByRole("button", { name: "Explore garage" }).click();
  await page.getByLabel("Motorcycle class").selectOption("Supersport");
  await page.getByRole("button", { name: "Performance", exact: true }).click();
  await page.getByRole("slider", { name: "Engine stage" }).fill("2");
  await page
    .getByRole("slider", { name: "Engine stage" })
    .dispatchEvent("change");
  const comparison = await page.locator("#upgrade-comparison").innerText();
  assert.match(comparison, /STOCK SUPERSPORT/);
  assert.match(comparison, /\+16 HP/);
  await page.getByRole("button", { name: "TEST YOUR BUILD" }).click();
  await page.getByRole("tab", { name: "Time Trial", exact: true }).click();
  assert(await page.getByLabel("Roadcraft work zones").isDisabled());
  await page.getByRole("button", { name: "TO THE GRID" }).click();
  await page.waitForFunction(
    () => window.__RACE__.running && window.__RACE__.bikes.length === 1,
  );
  assert.equal(
    await page.evaluate(() => window.__RACE__.routeEvents.obstacles.length),
    0,
  );
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.leaveRace();
    g.mode = "Quick Race";
    g.save.current.engine = 0;
    g.show("select");
  });
  await page.getByRole("button", { name: "TO THE GRID" }).click();
  await page.waitForFunction(
    () => window.__RACE__.running && window.__RACE__.bikes.length === 5,
  );
  console.log("Roadcraft grid ready");
  const features = await page.evaluate(() => {
    const g = window.__RACE__;
    g.running = false;
    g.countdown = 0;
    const b = g.bikes[0];
    for (let i = 0; i < 1200; i++) {
      g.control = {
        throttle: i < 900 ? 0.65 : 0,
        brake: i >= 900 ? 0.5 : 0,
        steer: 0,
        shift: 0,
        tuck: false,
        assisted: true,
      };
      g.fixedStep(1 / 120);
    }
    g.replay.mark("Lap 1", 4);
    const z = g.routeEvents.zones[0],
      p = g.track.at(z.t - 35 / g.track.length);
    b.reset(
      p.position.x,
      p.position.y,
      p.position.z,
      Math.atan2(p.tangent.x, p.tangent.z),
    );
    g.entries[0].t = p.t;
    g.ui.hud(
      {
        bike: b,
        time: g.time,
        lapTime: 0,
        lap: 1,
        laps: 3,
        position: 1,
        entries: g.entries,
        countdown: -1,
        track: g.track,
        fps: 60,
        manual: false,
        speedUnit: g.save.speedUnit,
        mode: g.mode,
        routeWarning: g.routeEvents.warning(p.t),
      },
      0,
      0,
    );
    const stream = g.environment.userData.stream;
    stream.update(b.x, b.z, b.heading, 0, true, undefined, 160, 1000);
    g.models.forEach((m, i) => m.animate(g.bikes[i], 1, 0, 1 / 60));
    g.graphics.raceCamera(b, 1, false);
    g.graphics.draw(0.016);
    const chunks = stream.chunks.filter(
      (c) => c.id.startsWith("work-prop:") && c.object,
    );
    const shapes = chunks.map((c) => {
      let v = 0;
      c.object.traverse((o) => {
        if (o.isMesh) v += o.geometry.attributes.position.count;
      });
      return { id: c.id, v };
    });
    const cone = chunks.find(
      (c) => c.object.userData.routeObstacle.kind === "cone",
    );
    g.routeEvents.hits.set(cone.object.userData.routeObstacle.id, 2);
    g.environment.userData.updateEvents(3);
    const knocked = cone.object.children[0].rotation.z;
    g.environment.userData.updateEvents(1);
    const restored = cone.object.children[0].rotation.z;
    return {
      zones: g.routeEvents.zones.length,
      props: chunks.length,
      shapes,
      knocked,
      restored,
      styles: g.entries.slice(1).map((e) => e.style),
      frames: g.replay.count,
      warning: g.routeEvents.warning(p.t),
      resident: stream.stats.resident,
    };
  });
  assert.equal(features.zones, 2);
  assert(
    features.props >= 9 && features.frames >= 195 && features.resident <= 160,
  );
  assert(features.knocked > 1 && features.restored === 0);
  assert(new Set(features.styles).size >= 2);
  assert.match(features.warning, /KEEP LEFT/);
  fs.mkdirSync(".artifacts", { recursive: true });
  await page.evaluate(() => window.renderRoadcraft());
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: ".artifacts/roadcraft-workzone.png" });
  await page.evaluate(() => window.__RACE__.finishRace());
  await page.getByRole("button", { name: "WATCH REPLAY" }).click();
  await page.getByRole("button", { name: "Pause replay", exact: true }).click();
  console.log("Roadcraft replay open");
  const timeBefore = await page.evaluate(() => window.__RACE__.time);
  const timeline = page.getByLabel("Replay timeline");
  await timeline.fill("6");
  await timeline.dispatchEvent("input");
  await page.getByLabel("Replay speed", { exact: true }).selectOption("0.5");
  await page.getByLabel("Replay rider", { exact: true }).selectOption("2");
  await page.getByLabel("Replay camera", { exact: true }).selectOption("Rider");
  await page.waitForFunction(
    () =>
      window.__RACE__.replayClock.time === 6 &&
      window.__RACE__.graphics.cameraMode === 2,
  );
  console.log("Roadcraft transport configured");
  const transport = await page.evaluate(() => {
    const g = window.__RACE__;
    return {
      time: g.replayClock.time,
      paused: g.replayClock.paused,
      rate: g.replayClock.rate,
      focus: g.replayFocus,
      camera: g.graphics.cameraMode,
      raceTime: g.time,
      position: g.bikes[0].x,
    };
  });
  console.log("Transport snapshot", transport);
  assert.equal(transport.time, 6);
  assert.equal(transport.rate, 0.5);
  assert.equal(transport.focus, 2);
  assert.equal(transport.camera, 2);
  assert(transport.paused);
  assert.equal(transport.raceTime, timeBefore);
  assert.match(
    await page.locator("#replay-inputs").innerText(),
    /THR \d+% · BRAKE \d+%/,
  );
  const crashSeek = await page.evaluate(() => {
    const g = window.__RACE__,
      r = g.replay;
    for (let frame = 120; frame <= 150; frame++) {
      const i = frame * r.stride;
      r.data[i + 11] = 1;
      r.data[i + 12] = (frame - 120) * 0.05;
      r.data[i + 13] = 30;
    }
    g.seekReplay(6.8);
    const first = g.models[0].crashRig.points.map((p) => p.toArray());
    g.seekReplay(8);
    g.seekReplay(6.8);
    const second = g.models[0].crashRig.points.map((p) => p.toArray());
    let error = 0;
    first.forEach((p, i) =>
      p.forEach(
        (v, j) => (error = Math.max(error, Math.abs(v - second[i][j]))),
      ),
    );
    g.seekReplay(6);
    return { error, active: g.models[0].crashRig.active };
  });
  assert(
    crashSeek.error < 0.02,
    `repeat crash seeks must not seed from future bones: ${crashSeek.error}`,
  );
  await page.getByRole("button", { name: "Rewind five seconds" }).click();
  assert.equal(await page.evaluate(() => window.__RACE__.replayClock.time), 1);
  await page.getByRole("button", { name: "Forward five seconds" }).click();
  assert.equal(await page.evaluate(() => window.__RACE__.replayClock.time), 6);
  await page.getByLabel("Replay camera", { exact: true }).selectOption("Orbit");
  await page.getByLabel("Replay orbit distance").fill("1.4");
  await page.getByLabel("Replay orbit distance").dispatchEvent("input");
  assert.equal(
    await page.evaluate(() => window.__RACE__.graphics.replayZoom),
    1.4,
  );
  await page.evaluate(() => window.renderRoadcraft());
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: ".artifacts/roadcraft-line-lab.png" });
  await page.getByRole("button", { name: "Play replay", exact: true }).click();
  await page.waitForFunction(() => window.__RACE__.replayClock.time > 6.1);
  await page.getByRole("button", { name: "Pause replay", exact: true }).click();
  await page.setViewportSize({ width: 960, height: 540 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled", {
    enabled: true,
    maxTouchPoints: 5,
  });
  const slider = await timeline.boundingBox();
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [
      { x: slider.x + slider.width * 0.35, y: slider.y + slider.height / 2 },
    ],
  });
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForFunction(() => window.__RACE__.replayClock.time < 5);
  const bounds = await page.locator(".replay-panel").boundingBox();
  assert(
    bounds &&
      bounds.x >= 0 &&
      bounds.x + bounds.width <= 960 &&
      bounds.y > 70 &&
      bounds.y + bounds.height <= 540,
  );
  const targets = await page
    .locator(".replay-buttons button,.replay-buttons select")
    .evaluateAll((es) => es.map((e) => e.getBoundingClientRect().height));
  assert(targets.every((h) => h >= 44));
  await page.evaluate(() => window.renderRoadcraft());
  if (process.env.SCREENSHOTS)
    await page.screenshot({
      path: ".artifacts/roadcraft-line-lab-landscape.png",
    });
  await page.getByRole("button", { name: "BACK TO RESULTS" }).click();
  assert.equal(await page.evaluate(() => window.__RACE__.replaying), false);
  assert(await page.getByRole("button", { name: "WATCH REPLAY" }).isVisible());
  assert.deepEqual(errors, []);
  console.log(
    "PASS same-class upgrade comparison, Time Trial exclusion, real streamed workzone geometry and reversible cones, rival personalities, replay scrub/pause/rate/rider/cameras/zoom/highlights, unchanged race clock, landscape control bounds and browser errors",
    JSON.stringify({ features, transport, crashSeek, bounds }, null, 2),
  );
} catch (error) {
  console.error("Roadcraft failure", error);
  throw error;
} finally {
  await browser?.close();
  await server.close();
}
