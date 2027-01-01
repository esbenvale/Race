import { describe, it, expect } from "vitest";
import * as T from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { Motorcycle, NO_INPUT } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
import { Track, TRACKS } from "../src/world/Track";
import { Heightfield } from "../src/world/Heightfield";
import { GroundContact } from "../src/physics/GroundContact";
import { CollisionWorld } from "../src/physics/CollisionWorld";
import { ridingCameraPose } from "../src/systems/RidingCamera";
import { wrapAngle } from "../src/core/math";

const track = new Track(TRACKS[0]),
  road = { ...track.at(0), bank: 0, distance: 0 };
describe("actual moving-camera and cornering regressions", () => {
  for (const mode of [0, 1, 2])
    for (const direction of [-1, 1])
      it(`camera ${mode}, rider ${direction < 0 ? "left" : "right"}: lean and future path agree`, () => {
        const b = new Motorcycle({ ...DEFAULT_BUILD });
        b.speed = 25;
        let heading = 0;
        const camera = new T.PerspectiveCamera(60, 1.6, 0.07, 4000);
        for (let i = 0; i < 180; i++) {
          b.step(
            1 / 120,
            { ...NO_INPUT, steer: direction * 0.7, assisted: true },
            road,
            15,
          );
          heading += wrapAngle(b.heading - heading) * (1 - Math.exp(-11 / 120));
          const pos = new T.Vector3(b.x, b.y, b.z),
            rig = ridingCameraPose(pos, heading, b.speed, mode, b.lean);
          camera.position.copy(rig.eye);
          camera.up.set(0, 1, 0);
          camera.lookAt(rig.target);
          camera.updateMatrixWorld();
          if (i > 60) {
            const body = pos.clone().add(new T.Vector3(0, 1, 0)),
              center = body.clone().project(camera);
            const top = pos
              .clone()
              .add(
                new T.Vector3(
                  -Math.sin(b.lean),
                  Math.cos(b.lean),
                  0,
                ).applyAxisAngle(new T.Vector3(0, 1, 0), b.heading),
              )
              .project(camera);
            if (mode !== 2)
              expect((top.x - center.x) * direction).toBeGreaterThan(0.001);
            const neutral = pos
              .clone()
              .add(
                new T.Vector3(Math.sin(heading) * 8, 1, Math.cos(heading) * 8),
              )
              .project(camera);
            if (mode === 2) {
              const riderRight = new T.Vector3(
                -Math.cos(heading),
                0,
                Math.sin(heading),
              );
              expect(
                rig.eye.clone().sub(pos).dot(riderRight) * direction,
              ).toBeGreaterThan(0);
            }
            const ahead = pos
              .clone()
              .add(
                new T.Vector3(
                  Math.sin(b.heading) * 8,
                  1,
                  Math.cos(b.heading) * 8,
                ),
              )
              .project(camera);
            expect((ahead.x - neutral.x) * direction).toBeGreaterThan(0);
            if (mode !== 2) expect(Math.abs(center.x)).toBeLessThan(0.001);
          }
        }
      });
  it("ordinary assisted cornering and release never inject lateral drift", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 30;
    for (let i = 0; i < 120 * 3; i++) {
      b.step(
        1 / 120,
        {
          ...NO_INPUT,
          steer: i < 120 ? 0.8 : 0,
          brake: i < 120 ? 0.2 : 0,
          assisted: true,
        },
        road,
        15,
      );
      expect(Math.abs(b.sideSpeed)).toBeLessThan(0.0001);
    }
    expect(Math.abs(b.lean)).toBeLessThan(0.001);
    expect(b.oversteer).toBe(0);
    expect(b.crashed).toBe(false);
  });
  it("countersteer is a brief bar response, not reversed sustained cornering", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 25;
    b.step(1 / 120, { ...NO_INPUT, steer: 1, assisted: true }, road, 15);
    expect(b.counterSteer).toBeGreaterThan(0);
    for (let i = 0; i < 240; i++)
      b.step(1 / 120, { ...NO_INPUT, steer: 1, assisted: true }, road, 15);
    expect(b.steering).toBeLessThan(0);
    expect(b.heading).toBeLessThan(0);
    expect(b.lean).toBeGreaterThan(0);
    expect(Math.abs(b.counterSteer)).toBeLessThan(0.001);
  });
  it("weight transfer moves load to the front under braking", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.speed = 25;
    b.step(1 / 120, { ...NO_INPUT, brake: 1, assisted: true }, road, 15);
    expect(b.frontLoad).toBeGreaterThan(b.rearLoad);
    expect(b.frontLoad + b.rearLoad).toBeCloseTo(b.spec.mass * 9.81, 3);
  });
});

describe("solid hills, not just a rendered backdrop", () => {
  const field = new Heightfield(track),
    ground = new GroundContact(track, field);
  it("off-road support comes from the hill, not the nearest road", () => {
    let significant = 0;
    for (let i = 0; i < track.count; i += 50) {
      const p = track.samples[i],
        x = p.position.x + p.normal.x * 160,
        z = p.position.z + p.normal.z * 160;
      if (Math.abs(track.nearest(x, z).distance) < track.info.width / 2 + 8)
        continue;
      expect(ground.height(x, z)).toBeCloseTo(field.height(x, z), 4);
      if (Math.abs(ground.height(x, z) - p.position.y) > 4) significant++;
    }
    expect(significant).toBeGreaterThan(4);
  });
  it("a swept steep hillside stops a bike instead of accepting a teleport through it", () => {
    const fake = {
      height: (x: number) => Math.max(0, (x - 30) * 2),
      minX: -500,
      minZ: -500,
      size: 1000,
    };
    const support = new GroundContact(track, fake),
      b = new Motorcycle({ ...DEFAULT_BUILD });
    b.reset(30, 0, 0, Math.PI / 2);
    b.speed = 40;
    b.x = 32;
    support.constrain(b, 1 / 120);
    expect(b.x).toBe(30);
    expect(b.speed).toBe(0);
    expect(b.crashed).toBe(true);
  });
  it("Rapier contains a real terrain collider at the visible hill coordinates", async () => {
    const world = new CollisionWorld();
    await world.init();
    world.setup(track, [], field);
    try {
      expect(world.terrainCollider).toBeDefined();
      for (const [u, v] of [
        [0.12, 0.24],
        [0.52, 0.68],
        [0.77, 0.83],
      ]) {
        // Probe exact grid vertices: verifies column-major orientation and world offset.
        const x =
          field.minX +
          (Math.round(field.resolution * u) / field.resolution) * field.size;
        const z =
          field.minZ +
          (Math.round(field.resolution * v) / field.resolution) * field.size;
        const height = field.height(x, z),
          ray = new RAPIER.Ray(
            { x, y: height + 300, z },
            { x: 0, y: -1, z: 0 },
          );
        const toi = world.terrainCollider!.castRay(ray, 600, true);
        expect(toi).not.toBeNull();
        expect(height + 300 - toi!).toBeCloseTo(height, 2);
      }
    } finally {
      world.dispose();
    }
  }, 20000);
});
