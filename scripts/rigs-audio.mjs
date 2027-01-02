import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";
import { launchBrowser } from "./browser.mjs";
const server = await createServer({
  server: { host: "127.0.0.1", port: 0, open: false, watch: null },
});
let browser;
try {
  await server.listen();
  browser = await launchBrowser();
  const page = await browser.newPage({
    viewport: { width: 1000, height: 650 },
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await page.addInitScript(
    () =>
      !localStorage.getItem("race-garage-v1") &&
      localStorage.setItem(
        "race-garage-v1",
        JSON.stringify({
          version: 1,
          current: {},
          quality: "Low",
          volume: 0.6,
          muted: false,
          reflections: false,
        }),
      ),
  );
  const url = `http://127.0.0.1:${server.httpServer.address().port}/Race/`;
  await page.goto(url);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.waitForFunction(
    () => window.__RACE__.audio.ctx?.state === "running",
  );
  await page.evaluate(() => {
    const a = window.__RACE__.audio;
    window.audioProbe = a.ctx.createAnalyser();
    window.audioProbe.fftSize = 2048;
    a.master.connect(window.audioProbe);
    a.cue("go");
  });
  await page.waitForTimeout(70);
  const audible = await page.evaluate(() => {
    const data = new Float32Array(window.audioProbe.fftSize);
    window.audioProbe.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
  });
  assert(audible > 1e-4, `actual menu/event signal missing: ${audible}`);
  await page.locator('[data-setting="muted"]').check();
  await page.waitForTimeout(150);
  const muted = await page.evaluate(() => {
    const g = window.__RACE__,
      a = g.audio,
      before = a.activeVoices;
    for (const cue of [
      "ui",
      "go",
      "impact",
      "crash",
      "finish",
      "tool",
      "checkpoint",
      "tach",
    ])
      a.cue(cue);
    const data = new Float32Array(window.audioProbe.fftSize);
    window.audioProbe.getFloatTimeDomainData(data);
    return {
      muted: g.save.muted,
      volume: g.save.volume,
      gain: a.master.gain.value,
      voices: a.activeVoices,
      before,
      rms: Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length),
    };
  });
  assert(
    muted.muted &&
      muted.volume === 0.6 &&
      muted.gain < 1e-5 &&
      muted.rms < 1e-5,
  );
  assert.equal(muted.voices, muted.before);
  await page.reload();
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  assert.equal(await page.evaluate(() => window.__RACE__.save.muted), true);
  await page
    .getByRole("button", { name: "Unmute all sounds", exact: true })
    .click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  assert.equal(await page.locator('[data-setting="muted"]').isChecked(), false);
  await page.keyboard.press("m");
  assert.equal(await page.locator('[data-setting="muted"]').isChecked(), true);
  await page.keyboard.press("m");
  assert.equal(await page.evaluate(() => window.__RACE__.save.muted), false);
  await page.evaluate(async () => {
    const g = window.__RACE__;
    await g.startRace();
    g.running = false;
    g.countdown = 0;
  });
  const suspension = await page.evaluate(async () => {
    const g = window.__RACE__,
      b = g.bikes[0],
      m = g.models[0];
    b.frontCompression = 0.12;
    b.rearCompression = 0.11;
    m.animate(b, 1, 0, 1 / 60);
    m.root.updateMatrixWorld(true);
    const { steeredGrip } =
      await import("/Race/src/vehicle/BikeArchitecture.ts");
    const grip = m.leanGroup.localToWorld(
        steeredGrip(m.build.bike, -1, b.steering),
      ),
      hand = m.rider.bones[4].getWorldPosition(m.root.position.clone());
    return {
      sliders: m.suspensionRig.frontTravel,
      shock: m.suspensionRig.shockLength,
      pivot: m.swingarm.position.toArray(),
      gripError: grip.distanceTo(hand),
      frontOffset: m.front.position.y,
    };
  });
  assert.equal(suspension.frontOffset, 1.075);
  assert(suspension.sliders > 0.07 && suspension.gripError < 1e-5);
  assert.deepEqual(suspension.pivot, [0, 0.58, -0.24]);
  // Real continuous engine/road graph plus every event category; then absolute master mute.
  await page.evaluate(() => {
    const g = window.__RACE__,
      b = g.bikes[0];
    b.rpm = 6500;
    b.speed = 28;
    g.audio.update(b, 0.7, true, {
      offroad: true,
      wet: true,
      brake: 0.5,
      opponents: g.bikes,
    });
    for (const cue of [
      "ignition",
      "checkpoint",
      "tach",
      "shift",
      "suspension",
      "impact",
      "crash",
      "recover",
      "countdown",
      "go",
      "lap",
      "best",
      "finish",
      "save",
      "tool",
      "pause",
      "resume",
      "camera",
      "shutdown",
      "confirm",
      "error",
    ])
      g.audio.cue(cue);
  });
  assert(await page.evaluate(() => window.__RACE__.audio.activeVoices <= 24));
  await page.waitForTimeout(700);
  const engineSignal = await page.evaluate(() => {
    const a = window.__RACE__.audio;
    window.audioProbe = a.ctx.createAnalyser();
    a.master.connect(window.audioProbe);
    return a.riding.gain.value;
  });
  assert(engineSignal > 0.5);
  await page.waitForTimeout(60);
  const engineRms = await page.evaluate(() => {
    const data = new Float32Array(window.audioProbe.fftSize);
    window.audioProbe.getFloatTimeDomainData(data);
    return Math.sqrt(data.reduce((s, v) => s + v * v, 0) / data.length);
  });
  assert(engineRms > 1e-4);
  await page
    .getByRole("button", { name: "Mute all sounds", exact: true })
    .click();
  await page.waitForTimeout(180);
  assert(
    await page.evaluate(() => {
      const data = new Float32Array(window.audioProbe.fftSize);
      window.audioProbe.getFloatTimeDomainData(data);
      return data.every((v) => Math.abs(v) < 1e-5);
    }),
  );
  await page
    .getByRole("button", { name: "Unmute all sounds", exact: true })
    .click();
  const crash = await page.evaluate(() => {
    const g = window.__RACE__,
      b = g.bikes[0],
      m = g.models[0];
    b.crash(28);
    b.speed = 8;
    for (let frame = 0; frame < 60; frame++) {
      g.fixedStep(1 / 120);
      g.fixedStep(1 / 120);
      m.animate(b, 1, 0, 1 / 60);
      g.effects.update(1 / 60, b, false);
    }
    m.setFirstPerson(true);
    g.graphics.cameraMode = 2;
    g.graphics.raceCamera(b, 1);
    g.graphics.draw(0.016);
    return {
      active: m.crashRig.active,
      contacts: m.crashRig.contacts,
      separation: m.crashRig.points[0].distanceTo(m.root.position),
      finite: m.crashRig.points.every((p) => Number.isFinite(p.length())),
      visible: m.rider.parts
        .filter((p) => !p.userData.replacedFace)
        .every((p) => p.visible),
      sparks: g.effects.kind.some((k) => k === 2),
      debris: g.effects.kind.some((k) => k === 4),
      camera: g.graphics.previousCameraMode,
    };
  });
  console.log("crash rig", crash);
  assert(
    crash.active &&
      crash.finite &&
      crash.visible &&
      crash.sparks &&
      crash.debris &&
      crash.contacts > 0 &&
      crash.separation > 0.5,
  );
  assert.equal(crash.camera, 0);
  if (process.env.SCREENSHOTS) {
    fs.mkdirSync(".artifacts", { recursive: true });
    await page.screenshot({ path: ".artifacts/rigs-crash.png" });
  }
  const recovery = await page.evaluate(() => {
    const g = window.__RACE__,
      b = g.bikes[0],
      m = g.models[0];
    g.recover(0, true);
    m.animate(b, 1, 0, 1 / 60);
    g.graphics.raceCamera(b, 1);
    g.graphics.draw(0.016);
    return {
      crashed: b.crashed,
      rig: m.crashRig.active,
      camera: g.graphics.previousCameraMode,
      finite: m.root.matrixWorld.elements.every(Number.isFinite),
    };
  });
  assert(
    !recovery.crashed &&
      !recovery.rig &&
      recovery.camera === 2 &&
      recovery.finite,
  );
  // Delayed voices disconnect and disappear, not permanent oscillator leaks.
  await page.waitForTimeout(1100);
  assert.equal(
    await page.evaluate(() => window.__RACE__.audio.activeVoices),
    0,
  );
  await page.evaluate(() => window.__RACE__.audio.setHidden(true));
  await page.waitForTimeout(150);
  assert(
    await page.evaluate(() => window.__RACE__.audio.master.gain.value < 1e-5),
  );
  // Audio-denied/absent browser still starts the full playable game.
  await page.close();
  const silent = await browser.newPage({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  silent.setDefaultTimeout(90000);
  await silent.addInitScript(() => {
    Object.defineProperty(window, "AudioContext", { value: undefined });
    Object.defineProperty(window, "webkitAudioContext", { value: undefined });
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({ version: 1, current: {}, quality: "Low", volume: 0.5 }),
    );
  });
  silent.on("pageerror", (e) => errors.push(e.message));
  await silent.goto(url);
  await silent.waitForFunction(() => !!window.__RACE__?.preview);
  await silent.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  await silent
    .getByRole("button", { name: "Mute all sounds", exact: true })
    .click();
  await silent
    .getByRole("button", { name: "Unmute all sounds", exact: true })
    .click();
  await silent.evaluate(async () => {
    await window.__RACE__.startRace();
    window.__RACE__.running = false;
  });
  assert(
    await silent.evaluate(
      () =>
        window.__RACE__.bikes.length === 5 &&
        window.__RACE__.audio.ctx === null &&
        !window.__RACE__.save.muted,
    ),
  );
  assert.equal(
    await silent
      .getByRole("button", { name: "Mute all sounds", exact: true })
      .count(),
    1,
  );
  await silent.close();
  assert.deepEqual(errors, []);
  console.log(
    "PASS articulated suspension, constrained crash/recovery/camera, stopped-impact particles, audible menu/engine signals, master mute/persistence/M, bounded voice cleanup, hidden-tab silence and no-audio touch startup",
    { audible, engineRms, suspension, crash, recovery },
  );
} finally {
  await browser?.close();
  await server.close();
}
