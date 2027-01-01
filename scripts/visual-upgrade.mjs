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
  const page = await browser.newPage({ viewport: { width: 960, height: 640 } });
  page.setDefaultTimeout(90000);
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
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => {
    if (m.type() === "error") {
      errors.push(m.text());
      console.log(m.text());
    }
  });
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(
    () => !!window.__RACE__?.graphics.hdrEnvironment,
    null,
    { timeout: 90000 },
  );
  await page.evaluate(() => {
    window.__RACE__.disposed = true;
  });
  fs.mkdirSync(".artifacts", { recursive: true });
  const designs = [];
  for (const bike of ["Superbike", "Supersport", "Naked"]) {
    const design = await page.evaluate((bike) => {
      const g = window.__RACE__;
      g.save.current.bike = bike;
      g.rebuildPreview();
      g.graphics.garageYaw = -0.8;
      g.graphics.garageZoom = 3.7;
      g.graphics.garageCamera(2, false);
      g.graphics.draw(0.016);
      const names = [];
      let vertices = 0;
      g.preview.root.traverse((o) => {
        if (o.isMesh) {
          names.push(o.name);
          vertices += o.geometry.attributes.position.count;
        }
      });
      return { bike, names, vertices };
    }, bike);
    assert(design.names.some((n) => n.includes(bike)));
    for (const name of [
      "Through-drilled stainless brake rotor",
      "Steel drive-chain link plates",
      "Continuous rear suspension coil",
      "Recessed optical visor",
    ])
      assert(design.names.includes(name), `${bike}: missing ${name}`);
    const garment = await page.evaluate(
      () =>
        window.__RACE__.preview.rider.parts.filter(
          (p) => p.userData.continuousGarment,
        ).length,
    );
    assert.equal(garment, 8);
    await page.waitForFunction(() => {
      let ready = true;
      window.__RACE__.preview.root.traverse((o) => {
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
    await page.evaluate(() => window.__RACE__.graphics.draw(0.016));
    if (bike !== "Naked")
      await page.waitForFunction(
        () =>
          window.__RACE__.preview.rider.group.userData.importedHead &&
          window.__RACE__.preview.front.userData.importedCalipers,
      );
    design.vertices = await page.evaluate(() => {
      let vertices = 0;
      window.__RACE__.preview.root.traverse((o) => {
        if (o.isMesh) vertices += o.geometry.attributes.position.count;
      });
      return vertices;
    });
    designs.push(design);
    if (process.env.SCREENSHOTS)
      await page.screenshot({
        path: `.artifacts/v14-${bike.toLowerCase()}.png`,
      });
  }
  assert(new Set(designs.map((d) => d.vertices)).size === 3);
  console.log(
    "PASS distinct bike silhouettes/headlamp/frame/cockpit geometry",
    designs.map(({ bike, vertices }) => ({ bike, vertices })),
  );
  // Touch/mobile runs the same model constructors and photographic surfaces.
  const mobile = await browser.newContext({
    viewport: { width: 844, height: 390 },
    isMobile: true,
    hasTouch: true,
  });
  const touch = await mobile.newPage();
  touch.on("pageerror", (e) => errors.push(e.message));
  await touch.addInitScript(() =>
    localStorage.setItem(
      "race-garage-v1",
      JSON.stringify({
        version: 1,
        current: { bike: "Superbike" },
        quality: "Low",
        volume: 0,
        reflections: false,
      }),
    ),
  );
  await touch.goto(
    `http://127.0.0.1:${server.httpServer.address().port}/Race/`,
  );
  await touch.waitForFunction(() => !!window.__RACE__?.graphics.hdrEnvironment);
  await touch.waitForFunction(
    () =>
      window.__RACE__.preview.rider.group.userData.importedHead &&
      window.__RACE__.preview.front.userData.importedCalipers,
  );
  const mobileModel = await touch.evaluate(() => {
    const g = window.__RACE__;
    g.disposed = true;
    let vertices = 0;
    g.preview.root.traverse((o) => {
      if (o.isMesh) vertices += o.geometry.attributes.position.count;
    });
    const leather = g.preview.root.getObjectByName(
      "Tailored leather torso",
    ).material;
    return {
      vertices,
      normal: !!leather.normalMap,
      roughness: !!leather.roughnessMap,
      color: !!leather.map,
    };
  });
  assert.equal(mobileModel.vertices, designs[0].vertices);
  assert(mobileModel.normal && mobileModel.roughness && mobileModel.color);
  await mobile.close();
  console.log(
    "PASS deformed rider garments, true mechanical geometry, complete leather PBR and identical mobile/desktop models",
    mobileModel,
  );
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.save.current.bike = "Superbike";
    g.show("settings");
  });
  await page.locator('[data-setting="speedUnit"]').selectOption("mph");
  assert.equal(
    await page.evaluate(() => window.__RACE__.save.speedUnit),
    "mph",
  );
  assert.equal(
    await page.evaluate(
      () => JSON.parse(localStorage.getItem("race-garage-v1")).speedUnit,
    ),
    "mph",
  );
  await page.evaluate(async () => {
    const g = window.__RACE__;
    g.show("select");
    await g.startRace();
    g.running = false;
  });
  await page.waitForFunction(() => {
    let ready = true;
    window.__RACE__.environment.traverse((o) => {
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        if (m?.map?.image instanceof HTMLImageElement && !m.map.image.complete)
          ready = false;
    });
    return ready;
  });
  const cockpit = await page.evaluate(() => {
    const g = window.__RACE__,
      p = g.track.at(0.22),
      b = g.bikes[0],
      m = g.models[0];
    b.reset(
      p.position.x,
      p.position.y,
      p.position.z,
      Math.atan2(p.tangent.x, p.tangent.z),
    );
    for (let i = 0; i < 150; i++) g.updateWorldStream();
    b.speed = 35;
    m.animate(b, 1);
    m.setFirstPerson(true);
    m.updateInstruments(b, "mph");
    g.graphics.cameraMode = 2;
    g.graphics.cameraHeadingReady = false;
    g.graphics.raceCamera(b, 1);
    g.graphics.draw(0.016);
    g.ui.hud(
      {
        bike: b,
        time: 0,
        lapTime: 0,
        lap: 1,
        laps: 3,
        position: 1,
        entries: g.entries,
        countdown: -1,
        track: g.track,
        fps: 60,
        manual: false,
        mode: g.mode,
        speedUnit: "mph",
      },
      0,
      0,
    );
    const dash = m.root.getObjectByName("Live rider instruments");
    m.root.updateMatrixWorld(true);
    const projected = dash
      .getWorldPosition(g.graphics.camera.position.clone())
      .project(g.graphics.camera);
    return {
      projected: { x: projected.x, y: projected.y, z: projected.z },
      arms: m.rider.parts.filter((p) => p.visible).length,
      hidden: m.rider.parts.filter((p) => !p.visible).length,
      instruments: m.instrumentCanvas.dataset.value,
      hdr: g.graphics.scene.environment === g.graphics.hdrEnvironment.texture,
    };
  });
  console.log("Cockpit", cockpit);
  assert(cockpit.arms > 0 && cockpit.hidden > 0 && cockpit.hdr);
  assert(
    Math.abs(cockpit.projected.x) < 1 &&
      Math.abs(cockpit.projected.y) < 1 &&
      cockpit.projected.z < 1,
  );
  assert.equal(await page.locator("#hud-speed").textContent(), "078");
  assert.equal(await page.locator("#hud-speed-unit").textContent(), "MPH");
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: ".artifacts/v14-cockpit.png" });
  if (process.env.SCREENSHOTS) {
    await page.evaluate(() => {
      const g = window.__RACE__;
      g.models[0].setFirstPerson(false);
      g.graphics.cameraMode = 1;
      g.graphics.cameraHeadingReady = false;
      g.graphics.raceCamera(g.bikes[0], 1);
      g.graphics.draw(0.016);
    });
    await page.screenshot({ path: ".artifacts/realism-chase.png" });
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(() => {
      const g = window.__RACE__;
      g.models[0].setFirstPerson(true);
      g.graphics.cameraMode = 2;
      g.graphics.cameraHeadingReady = false;
      g.graphics.raceCamera(g.bikes[0], 1);
      g.graphics.draw(0.016);
    });
    await page.screenshot({ path: ".artifacts/realism-mobile-cockpit.png" });
  }
  // Full shader pipeline, SSR and PBR at a bounded readback resolution.
  await page.setViewportSize({ width: 480, height: 320 });
  await page.evaluate(() => {
    const g = window.__RACE__;
    g.graphics.configure({ ...g.save, reflections: true, motionBlur: 0 });
    g.graphics.setQuality("High");
    g.graphics.cameraMode = 0;
    g.graphics.cameraHeadingReady = false;
    g.models[0].setFirstPerson(false);
    g.graphics.raceCamera(g.bikes[0], 1);
    g.ui.root.style.visibility = "hidden";
    g.graphics.draw(0.016);
  });
  const wet = await page.evaluate(() => {
    const g = window.__RACE__,
      ssr = g.graphics.ssr;
    const target = ssr.ssrRenderTarget;
    const pixels = new Uint8Array(target.width * target.height * 4);
    g.graphics.renderer.readRenderTargetPixels(
      target,
      0,
      0,
      target.width,
      target.height,
      pixels,
    );
    let reflectedPixels = 0;
    for (let i = 0; i < pixels.length; i += 4)
      if (
        pixels[i + 3] > 0 &&
        (pixels[i] > 0 || pixels[i + 1] > 0 || pixels[i + 2] > 0)
      )
        reflectedPixels++;
    const road = g.environment.getObjectByName("PBR asphalt section");
    const terrainMaterials = [];
    g.environment.traverse((o) => {
      if (
        o.isMesh &&
        o.material.vertexColors &&
        o.material.userData.photoSurface
      )
        terrainMaterials.push(o.material);
    });
    g.effects.update(0.04, g.bikes[0], false, true);
    return {
      ssr: ssr.enabled,
      reflectedPixels,
      reflectors: ssr.selects.length,
      roughness: !!road.material.roughnessMap,
      roadNormal: !!road.material.normalMap,
      terrainPBR:
        terrainMaterials.length > 0 &&
        terrainMaterials.every((m) => m.map && m.normalMap && m.roughnessMap),
      photo: road.material.map.image.naturalWidth,
      coat: road.material.clearcoat,
      spray: Array.from(g.effects.kind).filter((k) => k === 3).length,
      volume: g.graphics.volume.enabled,
      grade: g.graphics.grade.uniforms.grade.value,
    };
  });
  console.log("Wet PBR pipeline", wet);
  assert(
    wet.ssr &&
      wet.reflectedPixels > 5 &&
      wet.reflectors > 0 &&
      wet.roughness &&
      wet.roadNormal &&
      wet.terrainPBR &&
      wet.photo > 0 &&
      wet.coat === 1 &&
      wet.spray > 0 &&
      wet.volume &&
      wet.grade === 1,
  );
  if (process.env.SCREENSHOTS)
    await page.screenshot({ path: ".artifacts/v14-wet-high.png" });
  const dry = await page.evaluate(() => {
    const g = window.__RACE__;
    g.environment.userData.setWet(false);
    g.graphics.configure({ ...g.save, wetRoad: false, colorGrade: "Neutral" });
    g.graphics.draw(0.016);
    return {
      ssr: g.graphics.ssr.enabled,
      coat: g.environment.getObjectByName("PBR asphalt section").material
        .clearcoat,
      grade: g.graphics.grade.uniforms.grade.value,
    };
  });
  assert.deepEqual(dry, { ssr: false, coat: 0, grade: 0 });
  assert.deepEqual(errors, []);
  console.log(
    "PASS HDR sky lighting, live cockpit visibility, persisted units, photo PBR, wet SSR, wheel spray, fog and grading; no WebGL errors",
  );
} finally {
  await browser?.close();
  await server.close();
}
