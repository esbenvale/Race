import { describe, expect, it, vi } from "vitest";
import * as T from "three";
import { speedText, speedValue } from "../src/core/units";
import { speedCamera, ridingCameraPose } from "../src/systems/RidingCamera";
import { loadSave } from "../src/core/config";
import { Effects } from "../src/systems/Effects";
import { Motorcycle } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";

describe("speed feedback and persisted display units", () => {
  it.each([
    ["km/h", 100],
    ["mph", 62.13711922],
    ["m/s", 27.77777778],
    ["kn", 53.99568035],
  ] as const)("converts physical speed to %s", (unit, expected) => {
    expect(speedValue(100 / 3.6, unit)).toBeCloseTo(expected, 5);
    expect(speedText(0, unit)).toBe("000");
  });
  it("does not display negative/non-finite speed", () => {
    expect(speedValue(-3, "mph")).toBe(0);
    expect(speedText(NaN, "km/h")).toBe("000");
  });
  it("separates slow, medium and fast camera feedback in each riding view", () => {
    for (const mode of [0, 1, 2]) {
      const a = speedCamera(0, mode),
        b = speedCamera(25, mode),
        c = speedCamera(70, mode);
      expect(b.fov - a.fov).toBeGreaterThan(mode === 2 ? 2 : 5);
      expect(c.fov - b.fov).toBeGreaterThan(mode === 2 ? 2 : 7);
      expect(speedCamera(10000, mode).fov).toBeLessThanOrEqual(90);
    }
  });
  it("zero speed-sense removes velocity/load vibration rather than moving the world", () => {
    const pos = new T.Vector3(10, 4, 20);
    expect(speedCamera(0, 2, 0)).toEqual(speedCamera(70, 2, 0));
    const still = ridingCameraPose(pos, 1, 0, 2, 0.3, 0, 0, 0);
    const fast = ridingCameraPose(pos, 1, 70, 2, 0.3, -10, 10, 0);
    expect(still.eye.distanceTo(fast.eye)).toBeLessThan(1e-9);
    expect(still.target.distanceTo(fast.target)).toBeLessThan(1e-9);
  });
  it("camera is behind the bars with visible instrument placement", () => {
    const pose = ridingCameraPose(new T.Vector3(), 0, 35, 2);
    const camera = new T.PerspectiveCamera(
      speedCamera(35, 2).fov,
      1.5,
      0.07,
      1000,
    );
    camera.position.copy(pose.eye);
    camera.lookAt(pose.target);
    camera.updateMatrixWorld();
    const dash = new T.Vector3(0, 1.13, 0.49).project(camera);
    expect(dash.y).toBeGreaterThan(-0.9);
    expect(dash.y).toBeLessThan(-0.15);
    expect(dash.z).toBeLessThan(1);
    expect(Math.abs(dash.x)).toBeLessThan(0.01);
  });
  it("old saves migrate and new preferences are sanitized", () => {
    try {
      vi.stubGlobal("localStorage", {
        getItem: () =>
          JSON.stringify({
            version: 1,
            current: {},
            speedUnit: "invalid",
            colorGrade: "invalid",
            speedSense: 55,
            wetRoad: false,
            reflections: false,
          }),
      });
      let save = loadSave();
      expect(save.speedUnit).toBe("km/h");
      expect(save.colorGrade).toBe("Natural");
      expect(save.speedSense).toBe(1);
      expect(save.wetRoad).toBe(false);
      vi.stubGlobal("localStorage", {
        getItem: () =>
          JSON.stringify({
            version: 1,
            current: {},
            speedUnit: "kn",
            colorGrade: "Cinema",
            speedSense: 0,
            wetRoad: true,
          }),
      });
      save = loadSave();
      expect(save.speedUnit).toBe("kn");
      expect(save.speedSense).toBe(0);
      expect(save.colorGrade).toBe("Cinema");
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("wet wheel spray is bounded, emitted at both tires, and stops when dry", () => {
    vi.stubGlobal("innerHeight", 640);
    const effects = new Effects(),
      bike = new Motorcycle({ ...DEFAULT_BUILD });
    bike.speed = 40;
    try {
      for (let i = 0; i < 100; i++) effects.update(0.02, bike, false, true);
      expect(effects.cursor).toBeGreaterThan(200);
      expect(effects.kind.some((k) => k === 3)).toBe(true);
      const before = effects.cursor;
      effects.update(0.02, bike, false, false);
      expect(effects.cursor).toBe(before);
      effects.clear();
      effects.emit(bike, 3);
      effects.emit(bike, 3);
      effects.emit(bike, 3);
      const z = [
        effects.positions[2],
        effects.positions[5],
        effects.positions[8],
      ];
      expect(Math.min(...z)).toBeLessThan(-0.6);
      expect(Math.max(...z)).toBeGreaterThan(0.6);
      expect(effects.positions.length).toBe(effects.capacity * 3);
    } finally {
      effects.points.geometry.dispose();
      effects.marks.geometry.dispose();
      vi.unstubAllGlobals();
    }
  });
});
