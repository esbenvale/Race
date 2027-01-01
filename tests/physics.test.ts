import { describe, it, expect } from "vitest";
import * as T from "three";
import { DEFAULT_BUILD, getSpec, cleanBuild } from "../src/core/config";
import { Motorcycle, NO_INPUT } from "../src/physics/Motorcycle";
import { Track, TRACKS, type RoadPoint } from "../src/world/Track";
const road: RoadPoint = {
  position: new T.Vector3(),
  tangent: new T.Vector3(0, 0, 1),
  normal: new T.Vector3(1, 0, 0),
  bank: 0,
  curvature: 0,
  index: 0,
  t: 0,
  distance: 0,
};
const run = (
  bike: Motorcycle,
  seconds: number,
  control = { ...NO_INPUT, throttle: 1 },
  surface = road,
) => {
  for (let i = 0; i < seconds * 120; i++)
    bike.step(1 / 120, control, surface, 15);
  return bike;
};
describe("dedicated motorcycle dynamics", () => {
  it("accelerates, changes gears and stays finite", () => {
    const b = run(new Motorcycle({ ...DEFAULT_BUILD }), 20);
    expect(b.speed).toBeGreaterThan(60);
    expect(b.gear).toBeGreaterThan(3);
    expect(b.rpm).toBeLessThan(b.spec.redline + 400);
    expect(Number.isFinite(b.x + b.z + b.lean)).toBe(true);
  });
  it("engine/ECU/exhaust upgrades measurably improve acceleration", () => {
    const stock = run(new Motorcycle({ ...DEFAULT_BUILD }), 8),
      tuned = run(
        new Motorcycle({ ...DEFAULT_BUILD, engine: 3, ecu: 3, pipe: 3 }),
        8,
      );
    expect(tuned.speed).toBeGreaterThan(stock.speed + 2);
  });
  it("countersteers before establishing a stable bank and force-driven turn", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 25;
    run(b, 0.15, { ...NO_INPUT, throttle: 0.3, steer: 0.6 });
    expect(b.lean).toBeGreaterThan(0);
    expect(b.steering).toBeGreaterThan(0);
    run(b, 2, { ...NO_INPUT, throttle: 0.3, steer: 0.6 });
    expect(b.heading).toBeLessThan(-0.1);
    expect(b.x).toBeLessThan(-1);
  });
  it("loads the front spring under braking and upgraded brakes stop sooner", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD }),
      b = new Motorcycle({ ...DEFAULT_BUILD, brakes: 3 });
    a.speed = b.speed = 30;
    run(a, 1, { ...NO_INPUT, brake: 1 });
    run(b, 1, { ...NO_INPUT, brake: 1 });
    expect(b.speed).toBeLessThan(a.speed);
    expect(a.frontCompression).toBeGreaterThan(a.rearCompression);
  });
  it("surface grip changes stopping performance", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD }),
      b = new Motorcycle({ ...DEFAULT_BUILD });
    a.speed = b.speed = 30;
    run(a, 1, { ...NO_INPUT, brake: 1 });
    run(b, 1, { ...NO_INPUT, brake: 1 }, { ...road, distance: 10 });
    expect(b.speed).toBeGreaterThan(a.speed + 3);
  });
  it("suspension and gearing affect real specifications", () => {
    const a = getSpec(DEFAULT_BUILD),
      b = getSpec({ ...DEFAULT_BUILD, suspension: 100, gearing: 100 });
    expect(b.spring).toBeGreaterThan(a.spring);
    expect(b.finalDrive).toBeGreaterThan(a.finalDrive);
    expect(getSpec({ ...DEFAULT_BUILD, tire: "Slick" }).grip).toBeGreaterThan(
      a.grip,
    );
  });
  it("is repeatable at fixed timestep", () => {
    const a = run(new Motorcycle({ ...DEFAULT_BUILD }), 4),
      b = run(new Motorcycle({ ...DEFAULT_BUILD }), 4);
    expect(a.z).toBe(b.z);
    expect(a.rpm).toBe(b.rpm);
  });
  it("recovers without inherited angular velocity", () => {
    const b = run(new Motorcycle({ ...DEFAULT_BUILD }), 2);
    b.crashed = true;
    b.leanVelocity = 9;
    b.reset(0, 2, 4, 1);
    expect(b.crashed).toBe(false);
    expect(b.leanVelocity).toBe(0);
    expect(b.previous.z).toBe(4);
  });
});
describe("track and configuration validation", () => {
  it.each(TRACKS)(
    "$name is closed and elevation/banking are finite",
    (info) => {
      const track = new Track(info);
      expect(track.length).toBeGreaterThan(800);
      expect(
        track.curve.getPointAt(0).distanceTo(track.curve.getPointAt(1)),
      ).toBeLessThan(0.01);
      for (const p of track.samples) {
        expect(Number.isFinite(p.bank + p.position.y + p.curvature)).toBe(true);
      }
      const p = track.at(0.3),
        n = track.nearest(p.position.x, p.position.z);
      expect(Math.abs(n.t - 0.3)).toBeLessThan(0.004);
    },
  );
  it("rejects corrupt saved data and HTML in names", () => {
    const b = cleanBuild({
      name: "<b>abc</b>",
      paint: "javascript:bad",
      engine: 99,
      bike: "Nope" as any,
      number: NaN,
    });
    expect(b.paint).toBe(DEFAULT_BUILD.paint);
    expect(b.engine).toBe(3);
    expect(b.bike).toBe("Superbike");
    expect(b.number).toBe(27);
    expect(b.name).not.toContain("<");
  });
});
