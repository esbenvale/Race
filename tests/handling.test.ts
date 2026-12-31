import { describe, expect, it, vi } from "vitest";
import { ControlFilter, analogSteering } from "../src/systems/ControlFilter";
import { Motorcycle, NO_INPUT, type Controls } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD, loadSave, SAVE_KEY } from "../src/core/config";
import { Track, TRACKS } from "../src/world/Track";
const road = new Track(TRACKS[0]).at(0.04);
function simulate(b: Motorcycle, seconds: number, input: Controls) {
  for (let i = 0; i < seconds * 120; i++)
    b.step(1 / 120, input, { ...road, bank: 0, distance: 0 }, 15);
}
describe("predictable handling", () => {
  it("brake takes priority even while throttle is held", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 20;
    simulate(b, 2, { ...NO_INPUT, throttle: 1, brake: 1, assisted: true });
    expect(b.speed).toBeLessThan(2);
    expect(b.acceleration).toBeLessThan(0);
  });
  it("steering releases quickly instead of carrying an unwanted held turn", () => {
    const f = new ControlFilter();
    for (let i = 0; i < 30; i++) f.update(1 / 60, 1, 1, 0);
    expect(f.steer).toBeGreaterThan(0.95);
    for (let i = 0; i < 10; i++) f.update(1 / 60, 0, 0, 0);
    expect(Math.abs(f.steer)).toBeLessThan(0.03);
    expect(f.throttle).toBeLessThan(0.02);
  });
  it("reverses direction without waiting for slow lean-in smoothing", () => {
    const f = new ControlFilter();
    for (let i = 0; i < 60; i++) f.update(1 / 60, -1, 0, 0);
    for (let i = 0; i < 5; i++) f.update(1 / 60, 1, 0, 0);
    expect(f.steer).toBeGreaterThan(0);
  });
  it("filter response is independent of render rate", () => {
    const a = new ControlFilter(),
      b = new ControlFilter();
    for (let i = 0; i < 30; i++) a.update(1 / 30, 0.7, 1, 0.5);
    for (let i = 0; i < 144; i++) b.update(1 / 144, 0.7, 1, 0.5);
    expect(a.steer).toBeCloseTo(b.steer, 6);
    expect(a.throttle).toBeCloseTo(b.throttle, 6);
  });
  it("analog steering has a deadzone and more precision near center", () => {
    expect(analogSteering(0.06)).toBe(0);
    expect(analogSteering(0.4)).toBeLessThan(0.4);
    expect(analogSteering(-1)).toBe(-1);
    expect(analogSteering(1)).toBe(1);
  });
  it("sensitivity and opposed inputs are bounded", () => {
    const f = new ControlFilter();
    for (let i = 0; i < 120; i++) f.update(1 / 120, 3, 2, -1, 1.5);
    expect(f.steer).toBeLessThanOrEqual(1);
    expect(f.throttle).toBeLessThanOrEqual(1);
    expect(f.brake).toBe(0);
    f.clear();
    expect(f.steer + f.brake + f.throttle).toBe(0);
  });
  it("roll reaches a useful bank quickly and recenters on release", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 25;
    simulate(b, 0.45, {
      ...NO_INPUT,
      steer: 0.7,
      throttle: 0.2,
      assisted: true,
    });
    expect(Math.abs(b.lean)).toBeGreaterThan(0.45);
    simulate(b, 0.7, { ...NO_INPUT, throttle: 0.2, assisted: true });
    expect(Math.abs(b.lean)).toBeLessThan(0.06);
    expect(b.crashed).toBe(false);
  });
  it("assisted corner braking reserves lateral grip without inventing grip", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 28;
    simulate(b, 0.7, {
      ...NO_INPUT,
      steer: 0.8,
      throttle: 0.1,
      assisted: true,
    });
    simulate(b, 1.2, { ...NO_INPUT, steer: 0.8, brake: 1, assisted: true });
    expect(b.crashed).toBe(false);
    expect(b.speed).toBeLessThan(25);
    expect(Math.abs(b.acceleration)).toBeLessThan(b.spec.grip * 9.81);
  });
  it("new settings migrate from an old profile and sanitize invalid values", () => {
    vi.stubGlobal("localStorage", {
      getItem: (key: string) =>
        key === SAVE_KEY
          ? JSON.stringify({
              version: 1,
              current: {},
              builds: [],
              bests: {},
              sensitivity: 9,
              motionBlur: -5,
              volumetrics: false,
            })
          : null,
    });
    const s = loadSave();
    expect(s.handling).toBe("Assisted");
    expect(s.sensitivity).toBe(1.5);
    expect(s.motionBlur).toBe(0);
    expect(s.volumetrics).toBe(false);
    expect(s.shadows).toBe(true);
    vi.unstubAllGlobals();
  });
});
