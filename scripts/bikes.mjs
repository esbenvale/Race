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
    viewport: { width: 1200, height: 780 },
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
        muted: true,
        reflections: false,
      }),
    ),
  );
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/Race/`);
  await page.waitForFunction(() => !!window.__RACE__?.preview);
  await page.evaluate(() => (window.__RACE__.disposed = true));
  fs.mkdirSync(".artifacts", { recursive: true });
  await page.addStyleTag({
    content: "#app > :not(canvas){display:none!important}",
  });
  for (const bike of ["Naked", "Supersport", "Superbike"]) {
    await page.evaluate(async (bike) => {
      const [{ BikeModel }, { DEFAULT_BUILD }, T] = await Promise.all([
        import("/Race/src/vehicle/Model.ts"),
        import("/Race/src/core/config.ts"),
        import("/Race/node_modules/three/build/three.module.js"),
      ]);
      const g = window.__RACE__;
      if (window.inspectBike) {
        g.graphics.scene.remove(window.inspectBike.root);
        window.inspectBike.dispose();
      }
      const m = (window.inspectBike = new BikeModel(
        { ...DEFAULT_BUILD, bike },
        true,
      ));
      g.graphics.scene.add(m.root);
      m.rider.pose(0, 0, 0, 0, 0);
      g.preview.root.visible = false;
      window.inspectThree = T;
      g.graphics.camera.position.set(2.5, 1.65, 2.8);
      g.graphics.camera.lookAt(0, 0.9, 0);
      g.graphics.camera.fov = 36;
      g.graphics.camera.updateProjectionMatrix();
    }, bike);
    if (bike !== "Naked")
      await page.waitForFunction(
        () =>
          window.inspectBike.rider.group.userData.importedHead &&
          window.inspectBike.front.userData.importedCalipers,
      );
    const details = await page.evaluate(async () => {
      const T = window.inspectThree,
        m = window.inspectBike,
        g = window.__RACE__,
        { steeredGrip } = await import("/Race/src/vehicle/BikeArchitecture.ts");
      let maxError = 0;
      for (const steering of [-0.25, 0, 0.25]) {
        if (m.build.bike === "Naked") m.front.rotation.set(0, steering, 0);
        else {
          const { STEERING_AXIS } =
            await import("/Race/src/vehicle/BikeArchitecture.ts");
          m.front.quaternion.setFromAxisAngle(STEERING_AXIS, steering);
        }
        m.rider.pose(0, steering, 0, 0, 0);
        m.root.updateMatrixWorld(true);
        for (const [side, index] of [
          [-1, 4],
          [1, 10],
        ]) {
          const grip = steeredGrip(m.build.bike, side, steering),
            hand = m.rider.bones[index].getWorldPosition(new T.Vector3());
          maxError = Math.max(maxError, hand.distanceTo(grip));
        }
      }
      m.front.quaternion.identity();
      m.rider.pose(0, 0, 0, 0, 0);
      m.suspensionRig.update(0.12, 0.11);
      m.root.updateMatrixWorld(true);
      const caps = [];
      m.front.traverse((o) => {
        if (o.userData.importedMechanic)
          caps.push(
            new T.Box3().setFromObject(o).getSize(new T.Vector3()).toArray(),
          );
      });
      g.graphics.renderer.render(g.graphics.scene, g.graphics.camera);
      return {
        maxError,
        caps,
        head: m.rider.group.userData.importedHead,
        front: m.front.position.toArray(),
        sliders: m.suspensionRig.sliders.position.toArray(),
      };
    });
    console.log(bike, details);
    assert(details.maxError < 1e-5);
    if (bike !== "Naked") assert(details.caps.length > 0);
    await page.screenshot({
      path: `.artifacts/bike-${bike.toLowerCase()}.png`,
    });
    if (bike === "Superbike") {
      await page.evaluate(() => {
        const m = window.inspectBike,
          g = window.__RACE__;
        m.damageRig.update(0.9, 1);
        g.graphics.renderer.render(g.graphics.scene, g.graphics.camera);
      });
      await page.screenshot({ path: ".artifacts/bike-damage.png" });
    }
  }
  await page.evaluate(async () => {
    const g = window.__RACE__;
    g.graphics.scene.remove(window.inspectBike.root);
    window.inspectBike.dispose();
    g.save.current.bike = "Superbike";
    await g.startRace();
    g.running = false;
    g.countdown = 0;
  });
  await page.waitForFunction(
    () => window.__RACE__.models[0].rider.group.userData.importedHead,
  );
  const fp = await page.evaluate(async () => {
    const g = window.__RACE__,
      b = g.bikes[0],
      m = g.models[0],
      T = window.inspectThree,
      { speedCamera } = await import("/Race/src/systems/RidingCamera.ts");
    g.graphics.cameraMode = 2;
    m.setFirstPerson(true);
    b.speed = 80;
    b.acceleration = 0;
    b.lean = 0.2;
    b.pitch = 0.025;
    b.steering = 0;
    b.snapshot();
    b.x += (Math.sin(b.heading) * 80) / 120;
    b.z += (Math.cos(b.heading) * 80) / 120;
    g.graphics.camera.fov = speedCamera(
      80,
      2,
      g.graphics.options.speedSense,
    ).fov;
    const points = [];
    for (let i = 0; i < 90; i++) {
      const alpha = (i % 15) / 15;
      m.animate(b, alpha, 0, 1 / 120);
      g.graphics.raceCamera(b, 1 / 120, false, m.viewPose);
      m.root.updateMatrixWorld(true);
      points.push(
        m.leanGroup
          .localToWorld(new T.Vector3(0, 1.12, 0.4))
          .project(g.graphics.camera),
      );
    }
    const reference = points[0],
      jitter = Math.max(...points.map((p) => p.distanceTo(reference)));
    const hidden = m.rider.parts
      .filter((p) => p.userData.importedRider)
      .every((p) => !p.visible);
    g.graphics.draw(1 / 60);
    return { jitter, hidden, fov: g.graphics.camera.fov };
  });
  console.log("first-person 80 m/s", fp);
  assert(fp.jitter < 1e-5);
  assert(fp.hidden);
  await page.screenshot({ path: ".artifacts/bike-first-person.png" });
  assert.deepEqual(errors, []);
  console.log("bike models PASS");
} finally {
  await browser?.close();
  await server.close();
}
