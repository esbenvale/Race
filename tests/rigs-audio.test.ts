import { describe, it, expect, vi } from "vitest";
import * as T from "three";
import { SuspensionRig } from "../src/vehicle/SuspensionRig";
import { CrashRig } from "../src/vehicle/CrashRig";
import { Rider } from "../src/vehicle/Model";
import { Motorcycle, NO_INPUT } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD, loadSave, SAVE_KEY } from "../src/core/config";
import { Effects } from "../src/systems/Effects";
import { Replay } from "../src/systems/Replay";
import { RaceAudio } from "../src/systems/Audio";
const road = {
  position: new T.Vector3(),
  tangent: new T.Vector3(0, 0, 1),
  normal: new T.Vector3(1, 0, 0),
  bank: 0,
  curvature: 0,
  index: 0,
  t: 0,
  distance: 0,
};
function rider() {
  const r = new Rider({ ...DEFAULT_BUILD });
  r.group.position.y = 2;
  r.group.updateMatrixWorld(true);
  return r;
}
function release(r: Rider) {
  r.group.traverse((o) => {
    if (o instanceof T.Mesh) {
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material])
        m.dispose();
    }
  });
  r.skeleton.dispose();
}
describe("articulated suspension and impact state", () => {
  it("keeps the bars fixed while the sliders and pivoted rear axle travel; shock endpoints stay attached", () => {
    const front = new T.Group(),
      arm = new T.Group(),
      parent = new T.Group();
    parent.add(front, arm);
    const rig = new SuspensionRig(front, arm),
      wheel = new T.Object3D(),
      bars = new T.Object3D();
    wheel.position.set(0, 0.335, -0.71);
    arm.add(wheel);
    bars.position.set(0.3, 1.12, 0.48);
    front.add(bars);
    parent.add(rig.shock);
    rig.rebaseRear();
    rig.update(0.04, 0.04);
    parent.updateMatrixWorld(true);
    const initial = wheel.getWorldPosition(new T.Vector3()),
      grip = bars.getWorldPosition(new T.Vector3()),
      length = rig.shockLength;
    rig.update(0.12, 0.12);
    parent.updateMatrixWorld(true);
    expect(wheel.getWorldPosition(new T.Vector3()).y - initial.y).toBeCloseTo(
      0.08,
      6,
    );
    expect(
      bars.getWorldPosition(new T.Vector3()).distanceTo(grip),
    ).toBeLessThan(1e-9);
    expect(rig.sliders.position.y).toBeCloseTo(0.08, 6);
    expect(rig.shockLength).toBeLessThan(length);
    const endpoint = new T.Vector3(0, rig.shockLength, 0)
      .applyQuaternion(rig.shock.quaternion)
      .add(rig.shock.position);
    expect(endpoint.distanceTo(new T.Vector3(0, 0.88, -0.46))).toBeLessThan(
      1e-6,
    );
  });
  it("integrates spring velocity and settles without oscillation/exploding travel", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    for (let i = 0; i < 600; i++) b.step(1 / 120, NO_INPUT, road, 15);
    expect(b.frontCompression).toBeCloseTo(b.frontLoad / b.spec.spring, 3);
    expect(Math.abs(b.frontCompressionVelocity)).toBeLessThan(0.002);
    b.speed = 35;
    for (let i = 0; i < 90; i++)
      b.step(1 / 120, { ...NO_INPUT, brake: 1 }, road, 15);
    expect(b.frontCompression).toBeGreaterThan(b.rearCompression);
    expect(b.frontCompression).toBeLessThanOrEqual(0.13);
    expect(b.rearCompression).toBeGreaterThanOrEqual(0);
  });
  it("reports one crash transition, keeps pre-impact speed and resets velocities on recovery", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 32;
    b.crash();
    b.crash(10);
    expect(b.crashSequence).toBe(1);
    expect(b.crashSpeed).toBe(32);
    expect(b.impactSequence).toBe(1);
    b.step(1 / 120, NO_INPUT, road, 15);
    expect(b.crashTime).toBeGreaterThan(0);
    b.frontCompressionVelocity = 0.5;
    b.reset(0, 0, 0, 0);
    expect(b.crashed).toBe(false);
    expect(b.frontCompressionVelocity).toBe(0);
  });
});
describe("constrained crash rig", () => {
  it.each([30, 60, 120])(
    "detaches, retains limb lengths and rests above real terrain at %s Hz",
    (fps) => {
      const r = rider(),
        rig = new CrashRig();
      rig.start(r.bones, 24, 0, 1);
      const arm = rig.points[2].distanceTo(rig.points[3]),
        origin = rig.points[0].clone();
      for (let i = 0; i < fps * 2; i++) rig.update(1 / fps, () => 2);
      expect(rig.points[0].distanceTo(origin)).toBeGreaterThan(1);
      expect(rig.points[2].distanceTo(rig.points[3])).toBeCloseTo(arm, 2);
      expect(rig.contacts).toBeGreaterThan(0);
      rig.points.forEach((p, i) => {
        expect(Number.isFinite(p.length())).toBe(true);
        expect(p.y).toBeGreaterThanOrEqual(
          2 + (i === 14 ? 0.16 : i === 0 || i === 1 ? 0.13 : 0.065) - 1e-6,
        );
      });
      rig.reset();
      expect(rig.active).toBe(false);
      release(r);
    },
  );
});
it("emits a bounded burst with sparks and debris after the bike has stopped", () => {
  vi.stubGlobal("innerHeight", 640);
  const effects = new Effects(),
    b = new Motorcycle({ ...DEFAULT_BUILD });
  try {
    b.crash(30);
    b.speed = 0;
    effects.update(1 / 60, b, false);
    expect(effects.cursor).toBeGreaterThan(30);
    expect(effects.kind.some((k) => k === 4)).toBe(true);
    expect(effects.kind.some((k) => k === 2)).toBe(true);
    const before = effects.cursor;
    effects.update(1 / 60, b, false);
    expect(effects.cursor).toBe(before);
    for (let i = 0; i < 100; i++) effects.impact(b);
    expect(effects.positions.length).toBe(effects.capacity * 3);
    expect(effects.positions.every(Number.isFinite)).toBe(true);
    effects.clear();
    expect(effects.life.every((v) => v === 0)).toBe(true);
  } finally {
    effects.points.geometry.dispose();
    (effects.points.material as T.Material).dispose();
    effects.marks.geometry.dispose();
    (effects.marks.material as T.Material).dispose();
    vi.unstubAllGlobals();
  }
});
it("replays compression and crash/engine state rather than a frozen upright rig", () => {
  const b = new Motorcycle({ ...DEFAULT_BUILD });
  b.frontCompression = 0.1;
  b.rearCompression = 0.02;
  b.crash(25);
  b.crashTime = 0.6;
  b.rpm = 5000;
  b.gear = 3;
  const replay = new Replay(1);
  replay.record(0.05, [b]);
  b.reset(0, 0, 0, 0);
  replay.apply(0, [b]);
  expect(b.crashed).toBe(true);
  expect(b.crashTime).toBeCloseTo(0.6);
  expect(b.crashSpeed).toBe(25);
  expect(b.frontCompression).toBeCloseTo(0.1);
  expect(b.rpm).toBe(5000);
  expect(b.gear).toBe(3);
});
it("migrates old saves, sanitizes mute and preserves volume independently", () => {
  let value = JSON.stringify({ version: 1, volume: 0.65 });
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => (key === SAVE_KEY ? value : null),
  });
  try {
    expect(loadSave().muted).toBe(false);
    value = JSON.stringify({ version: 1, volume: 0.65, muted: true });
    expect(loadSave().muted).toBe(true);
    expect(loadSave().volume).toBe(0.65);
    value = JSON.stringify({ version: 1, muted: "false" });
    expect(loadSave().muted).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
it("audio is optional and safe before gesture unlock or when no Web Audio API exists", async () => {
  const audio = new RaceAudio();
  audio.setMuted(true);
  audio.setVolume(0.8);
  audio.cue("crash");
  audio.update(null, 0, false);
  await audio.unlock();
  expect(audio.ctx).toBeNull();
  expect(audio.activeVoices).toBe(0);
  expect(audio.volume).toBe(0.8);
  audio.setMuted(false);
  await audio.unlock();
  expect(audio.ctx).toBeNull();
  await audio.dispose();
  let attempts = 0;
  vi.stubGlobal(
    "AudioContext",
    class {
      constructor() {
        attempts++;
        throw new Error("Audio denied");
      }
    },
  );
  try {
    const denied = new RaceAudio();
    await Promise.all([denied.unlock(), denied.unlock()]);
    expect(attempts).toBe(1);
    expect(denied.ctx).toBeNull();
  } finally {
    vi.unstubAllGlobals();
  }
});
