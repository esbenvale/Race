import { describe, it, expect, vi } from "vitest";
import {
  BrushPatch,
  patchGrip,
  damperCoefficient,
  assistIntervention,
} from "../src/physics/TireModel";
import { Motorcycle, NO_INPUT, type Controls } from "../src/physics/Motorcycle";
import {
  DEFAULT_BUILD,
  SETUP_FIELDS,
  HANDLING_LEVELS,
  cleanBuild,
  getSpec,
  loadSave,
  setupPreset,
} from "../src/core/config";
import { Track, TRACKS } from "../src/world/Track";
import { Replay } from "../src/systems/Replay";
const road = { ...new Track(TRACKS[0]).at(0), bank: 0, distance: 0 };
function run(b: Motorcycle, seconds: number, input: Controls) {
  for (let i = 0; i < seconds * 120; i++) b.step(1 / 120, input, road, 15);
  return b;
}

describe("required roadmap: setup and grip increment", () => {
  it("brush is finite, signed and bounded by the combined contact limit", () => {
    const p = new BrushPatch();
    for (const slip of [-1, -0.1, 0, 0.1, 1])
      for (const alpha of [-0.6, 0, 0.6])
        for (const load of [0, 50, 1500, 3000]) {
          p.evaluate(slip, alpha, 0, load, 1.2);
          expect(Number.isFinite(p.fx + p.fy + p.slipAngle)).toBe(true);
          expect(Math.hypot(p.fx, p.fy)).toBeLessThanOrEqual(load * 1.2 + 1e-8);
          expect(p.fx * Math.sign(slip)).toBeGreaterThanOrEqual(0);
          expect(p.fy * Math.sign(alpha)).toBeLessThanOrEqual(0);
        }
  });
  it("camber thrust exists at zero slip angle and reverses with camber", () => {
    const p = new BrushPatch(),
      left = p.evaluate(0, 0, 0.4, 1300, 1.2).fy,
      right = p.evaluate(0, 0, -0.4, 1300, 1.2).fy;
    expect(left).toBeGreaterThan(0);
    expect(right).toBeCloseTo(-left, 8);
  });
  it("longitudinal and lateral slips share traction rather than separate unlimited budgets", () => {
    const p = new BrushPatch(),
      straight = p.evaluate(0.1, 0, 0, 1500, 1.2).fx,
      corner = p.evaluate(0.1, 0.3, 0, 1500, 1.2).fx;
    expect(corner).toBeLessThan(straight);
    expect(Math.abs(p.fy)).toBeGreaterThan(0);
  });
  it("inverse steady-state brush reproduces sublimit demands, including camber", () => {
    const p = new BrushPatch();
    for (const camber of [-0.5, 0, 0.5]) {
      p.solveDemand(200, -450, camber, 1400, 1.2);
      expect(p.fx).toBeCloseTo(200, 6);
      expect(p.fy).toBeCloseTo(-450, 6);
      expect(Number.isFinite(p.slipAngle + p.slipRatio)).toBe(true);
    }
  });
  it("extra normal load increases capacity sublinearly", () => {
    const base = patchGrip(1.2, 1400, 1400, 2.2, 2.2, 0),
      loaded = patchGrip(1.2, 2800, 1400, 2.2, 2.2, 0);
    expect(loaded).toBeLessThan(base);
    expect(loaded * 2800).toBeGreaterThan(base * 1400);
    expect(loaded * 2800).toBeLessThan(base * 2800);
  });
  it("pressure error, wear and abrupt suspension travel reduce available grip", () => {
    const nominal = patchGrip(1.3, 1400, 1400, 2.2, 2.2, 0);
    expect(patchGrip(1.3, 1400, 1400, 3.2, 2.2, 0)).toBeLessThan(nominal);
    expect(patchGrip(1.3, 1400, 1400, 2.2, 2.2, 1)).toBeLessThan(
      nominal * 0.75,
    );
    expect(patchGrip(1.3, 1400, 1400, 2.2, 2.2, 0, 0.8, 0.13)).toBeLessThan(
      nominal,
    );
  });
  it("compression and rebound use independent damping coefficients", () => {
    expect(damperCoefficient(3000, 0.1, 100, 0)).toBeGreaterThan(
      damperCoefficient(3000, 0.1, 0, 100),
    );
    expect(damperCoefficient(3000, -0.1, 100, 0)).toBeLessThan(
      damperCoefficient(3000, -0.1, 0, 100),
    );
  });
  it("migrates old builds and clamps all granular fields, retaining descending gears", () => {
    const b = cleanBuild({
      name: "Old",
      frontPressure: 99,
      rearPressure: NaN,
      frontPreload: -10,
      gear1: 0,
      gear2: 99,
    });
    expect(b.name).toBe("Old");
    expect(b.frontPressure).toBe(3.2);
    expect(b.rearPressure).toBe(DEFAULT_BUILD.rearPressure);
    expect(b.frontPreload).toBe(0);
    const gears = getSpec(b).ratios;
    for (let i = 1; i < 6; i++) expect(gears[i]).toBeLessThan(gears[i - 1]);
    for (const key of Object.keys(SETUP_FIELDS))
      expect(Number.isFinite(b[key as keyof typeof SETUP_FIELDS])).toBe(true);
  });
  it.each(HANDLING_LEVELS)(
    "persists the %s assist tier without corrupting old builds",
    (level) => {
      vi.stubGlobal("localStorage", {
        getItem: () =>
          JSON.stringify({
            version: 1,
            current: { paint: "#112233" },
            handling: level,
          }),
      });
      try {
        const save = loadSave();
        expect(save.handling).toBe(level);
        expect(save.current.frontPreload).toBe(8);
        expect(save.current.paint).toBe("#112233");
      } finally {
        vi.unstubAllGlobals();
      }
    },
  );
  it("setup presets change only setup, preserving purchased parts and styling", () => {
    const b = setupPreset(
      { ...DEFAULT_BUILD, paint: "#112233", engine: 3, number: 77 },
      "Compliant",
    );
    expect(b.frontCompressionDamping).toBe(30);
    expect(b.frontPreload).toBe(5);
    expect(b.engine).toBe(3);
    expect(b.paint).toBe("#112233");
    expect(b.number).toBe(77);
    expect(setupPreset(b, "unknown")).toBe(b);
    expect(setupPreset(b, "Balanced").frontCompressionDamping).toBe(50);
  });
  it("preload changes measured sag rather than spring rate", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD, frontPreload: 0 }),
      b = new Motorcycle({ ...DEFAULT_BUILD, frontPreload: 20 });
    run(a, 3, { ...NO_INPUT });
    run(b, 3, { ...NO_INPUT });
    expect(a.spec.spring).toBe(b.spec.spring);
    expect(a.frontCompression - b.frontCompression).toBeGreaterThan(0.01);
  });
  it("compression damping changes live travel velocity and contact grip", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD, frontCompressionDamping: 0 }),
      b = new Motorcycle({ ...DEFAULT_BUILD, frontCompressionDamping: 100 });
    a.speed = b.speed = 30;
    run(a, 0.25, { ...NO_INPUT, brake: 0.8, assisted: true });
    run(b, 0.25, { ...NO_INPUT, brake: 0.8, assisted: true });
    expect(Math.abs(a.frontCompression - b.frontCompression)).toBeGreaterThan(
      0.001,
    );
    expect(Math.abs(a.availableGrip - b.availableGrip)).toBeGreaterThan(0.0001);
  });
  it("per-gear ratios change physical engine speed in manual mode", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD, gear3: 1.55 }),
      b = new Motorcycle({ ...DEFAULT_BUILD, gear3: 1.79 });
    a.speed = b.speed = 30;
    a.gear = b.gear = 3;
    for (let i = 0; i < 30; i++) {
      a.step(1 / 120, { ...NO_INPUT }, road, 15, true);
      b.step(1 / 120, { ...NO_INPUT }, road, 15, true);
    }
    expect(b.rpm).toBeGreaterThan(a.rpm + 500);
  });
  it("worn tires have measurably worse stopping performance on the same road", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD }),
      b = new Motorcycle({ ...DEFAULT_BUILD });
    a.speed = b.speed = 30;
    b.frontWear = b.rearWear = 1;
    run(a, 1, { ...NO_INPUT, brake: 1 });
    run(b, 1, { ...NO_INPUT, brake: 1 });
    expect(b.speed).toBeGreaterThan(a.speed + 1);
  });
  it("load transfer conserves support and recovers with brake release", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 30;
    run(b, 0.4, { ...NO_INPUT, brake: 1, assisted: true });
    expect(b.frontLoad).toBeGreaterThan(b.rearLoad);
    expect(b.frontLoad + b.rearLoad).toBeCloseTo(b.spec.mass * 9.81, 5);
    run(b, 0.5, { ...NO_INPUT, throttle: 0.2, assisted: true });
    expect(b.rearLoad).toBeGreaterThan(b.frontLoad);
  });
  it("wear and heat develop in live physics; brake heat cools and wear does not heal", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 50;
    run(b, 2, { ...NO_INPUT, brake: 1, assisted: true });
    expect(b.frontWear).toBeGreaterThan(0);
    expect(b.rearWear).toBeGreaterThan(0);
    const wear = b.frontWear,
      temp = b.brakeTemperature;
    expect(temp).toBeGreaterThan(100);
    b.speed = 0;
    run(b, 5, { ...NO_INPUT });
    expect(b.brakeTemperature).toBeLessThan(temp);
    expect(b.frontWear).toBeGreaterThanOrEqual(wear);
  });
  it("recovery preserves wear/heat and fresh races reset consumables", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.frontWear = 0.5;
    b.rearWear = 0.7;
    b.brakeTemperature = 400;
    b.exhaustTemperature = 600;
    b.reset(0, 0, 0, 0, true);
    expect(b.frontWear).toBe(0.5);
    expect(b.brakeTemperature).toBe(400);
    b.reset(0, 0, 0, 0);
    expect(b.frontWear + b.rearWear).toBe(0);
    expect(b.brakeTemperature).toBe(25);
  });
  it("backwards replay restores wear/heat/flex/load without advancing physics", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD }),
      r = new Replay(1);
    r.record(0.05, [b]);
    b.frontWear = 0.4;
    b.rearWear = 0.7;
    b.brakeTemperature = 650;
    b.exhaustTemperature = 700;
    b.frameDeflection = 0.015;
    b.frontLoad = 1800;
    b.rearLoad = 900;
    r.record(0.05, [b]);
    r.apply(0.05, [b]);
    expect(b.frontWear).toBeCloseTo(0.4, 6);
    expect(b.brakeTemperature).toBe(650);
    expect(b.frameDeflection).toBeCloseTo(0.015, 6);
    expect(b.frontLoad).toBe(1800);
    r.apply(0, [b]);
    expect(b.frontWear).toBe(0);
    expect(b.brakeTemperature).toBe(25);
  });
  it("tiers intervene differently without inventing grip; garage electronics are a minimum", () => {
    expect(assistIntervention("Arcade", 0, 0).bank).toBeLessThan(1);
    expect(assistIntervention("Assisted", 0, 0).traction).toBe(1);
    expect(assistIntervention("Sport", 0, 0).traction).toBe(0.4);
    expect(assistIntervention("Simulation", 0, 0).traction).toBe(0);
    expect(assistIntervention("Simulation", 80, 70)).toMatchObject({
      traction: 0.8,
      braking: 0.7,
    });
    for (const level of HANDLING_LEVELS) {
      const b = new Motorcycle({ ...DEFAULT_BUILD });
      b.speed = 25;
      run(b, 1, { ...NO_INPUT, steer: 0.5, brake: 0.4, assistLevel: level });
      expect(Number.isFinite(b.speed + b.heading + b.lean)).toBe(true);
      for (const p of [b.frontPatch, b.rearPatch])
        expect(Math.hypot(p.fx, p.fy)).toBeLessThanOrEqual(p.limit + 1e-6);
    }
  });
  it("elastic compliance is bounded and changes steady corner response", () => {
    const a = new Motorcycle({ ...DEFAULT_BUILD, frameFlex: 0 }),
      b = new Motorcycle({ ...DEFAULT_BUILD, frameFlex: 100 });
    a.speed = b.speed = 25;
    run(a, 2, { ...NO_INPUT, steer: 0.4, throttle: 0.2, assisted: true });
    run(b, 2, { ...NO_INPUT, steer: 0.4, throttle: 0.2, assisted: true });
    expect(Math.abs(b.frameDeflection)).toBeGreaterThan(0.001);
    expect(Math.abs(b.frameDeflection)).toBeLessThan(0.0361);
    expect(Math.abs(a.heading - b.heading)).toBeGreaterThan(0.001);
  });
});
