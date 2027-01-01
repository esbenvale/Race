import { describe, it, expect } from "vitest";
import * as T from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { leanAuthority } from "../src/physics/Cornering";
import { CollisionWorld } from "../src/physics/CollisionWorld";
import { Track, TRACKS } from "../src/world/Track";
import { SceneryContacts } from "../src/physics/SceneryContacts";
import { Motorcycle } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
import { Replay } from "../src/systems/Replay";
import { ridingCameraPose, speedCamera } from "../src/systems/RidingCamera";
import { CrashDamage } from "../src/vehicle/CrashDamage";

describe("racing bike correction contracts", () => {
  it("progressively banks deeper at speed, within the assisted grip budget", () => {
    const values = [0, 3, 8, 15, 30, 70].map((v) =>
      leanAuthority(v, 1.2, true),
    );
    expect(values[0]).toBe(0);
    for (let i = 1; i < values.length; i++)
      expect(values[i]).toBeGreaterThanOrEqual(values[i - 1]);
    expect(values[4]).toBeGreaterThan(0.8);
    expect(values[5]).toBeLessThanOrEqual(Math.atan(1.2 * 0.91));
  });
  it("first-person has no time-driven speed vibration or excessive FOV expansion", () => {
    const a = ridingCameraPose(
      new T.Vector3(),
      0.2,
      80,
      2,
      0.4,
      0,
      0,
      1,
      false,
      0.08,
    );
    for (const t of [0.005, 0.1, 0.3, 5]) {
      const b = ridingCameraPose(
        new T.Vector3(),
        0.2,
        80,
        2,
        0.4,
        0,
        t,
        1,
        false,
        0.08,
      );
      expect(b.eye.distanceTo(a.eye)).toBe(0);
      expect(b.target.distanceTo(a.target)).toBe(0);
    }
    expect(speedCamera(100, 2).fov - speedCamera(0, 2).fov).toBe(9);
  });
  it("records and restores damage for multiple riders and backwards scrubbing", () => {
    const bikes = [
        new Motorcycle({ ...DEFAULT_BUILD }),
        new Motorcycle({ ...DEFAULT_BUILD }),
      ],
      r = new Replay(2);
    r.record(0.05, bikes);
    bikes[0].reportImpact(45);
    bikes[0].impactSide = -1;
    bikes[1].reportImpact(20);
    r.record(0.05, bikes);
    const damage = bikes.map((b) => b.damage);
    r.apply(0, bikes);
    expect(bikes.map((b) => b.damage)).toEqual([0, 0]);
    r.apply(0.05, bikes);
    for (let i = 0; i < 2; i++)
      expect(bikes[i].damage).toBeCloseTo(damage[i], 6);
    expect(bikes[0].impactSide).toBe(-1);
  });
  it("preserves damage on recovery but clears it on a fresh grid reset", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.reportImpact(40);
    const damage = b.damage;
    expect(damage).toBeGreaterThan(0.2);
    b.reset(0, 0, 0, 0, true);
    expect(b.damage).toBe(damage);
    b.reset(0, 0, 0, 0);
    expect(b.damage).toBe(0);
  });
  it("bounded cosmetic dents are reversible and independent of update count", () => {
    const root = new T.Group(),
      paint = new T.MeshStandardMaterial(),
      geometry = new T.BoxGeometry(0.5, 0.7, 1.4),
      m = new T.Mesh(geometry, paint);
    m.name = "Superbike nose cowl";
    root.add(m);
    const original = Array.from(geometry.attributes.position.array),
      d = new CrashDamage(root, paint, []);
    d.update(0.8, 1);
    const damaged = Array.from(geometry.attributes.position.array);
    expect(damaged).not.toEqual(original);
    d.update(0.8, 1);
    expect(Array.from(geometry.attributes.position.array)).toEqual(damaged);
    expect(
      Math.max(...damaged.map((p, i) => Math.abs(p - original[i]))),
    ).toBeLessThan(0.07);
    d.update(0, 1);
    expect(Array.from(geometry.attributes.position.array)).toEqual(original);
    geometry.dispose();
    paint.dispose();
  });
  it("streamed imported-tree trunk colliders project riders and evict physics with visuals", async () => {
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 }),
      root = new T.Group(),
      tile = new T.Group();
    tile.userData.trunkColliders = [
      { x: 5, y: 2, z: 6, radius: 0.3, height: 4 },
    ];
    const stream = { generated: 1, evicted: 0, chunks: [{ object: tile }] };
    root.userData.stream = stream;
    try {
      const contacts = new SceneryContacts(world, root);
      contacts.sync();
      expect(contacts.count).toBe(1);
      expect(world.colliders.len()).toBe(1);
      const p = { x: 5, y: 3, z: 6 };
      expect(contacts.project(p, 0.15)).toBe(true);
      expect(Math.hypot(p.x - 5, p.z - 6)).toBeCloseTo(0.45, 6);
      expect(contacts.project({ x: 5, y: 10, z: 6 }, 0.15)).toBe(false);
      stream.chunks = [];
      stream.evicted++;
      contacts.sync();
      expect(contacts.count).toBe(0);
      expect(world.colliders.len()).toBe(0);
    } finally {
      world.free();
    }
  });
  it("a real trunk contact stops the compound bike and records cosmetic damage", async () => {
    const track = new Track(TRACKS[0]),
      p = track.at(0),
      b = new Motorcycle({ ...DEFAULT_BUILD }),
      root = new T.Group(),
      world = new CollisionWorld();
    const heading = Math.atan2(p.tangent.x, p.tangent.z);
    b.reset(p.position.x, p.position.y, p.position.z, heading);
    b.speed = 30;
    root.userData.trunkColliders = [
      {
        x: b.x + Math.sin(heading) * 4,
        y: b.y,
        z: b.z + Math.cos(heading) * 4,
        radius: 0.3,
        height: 5,
      },
    ];
    await world.init();
    world.setup(track, [b], undefined, root);
    try {
      for (let i = 0; i < 50 && !b.crashed; i++) {
        b.snapshot();
        b.x += (Math.sin(heading) * b.speed) / 120;
        b.z += (Math.cos(heading) * b.speed) / 120;
        world.step(1 / 120);
      }
      expect(world.sceneryContacts?.count).toBe(1);
      expect(b.impactSequence).toBeGreaterThan(0);
      expect(b.damage).toBeGreaterThan(0);
      expect(b.speed).toBeLessThan(20);
      expect(b.crashed).toBe(true);
    } finally {
      world.dispose();
    }
  });
  it("lowside abrasion follows lean unless a solid collision already supplied a side", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD });
    b.lean = 0.6;
    b.crash(30);
    expect(b.impactSide).toBe(-1);
    b.reset(0, 0, 0, 0);
    b.lean = 0.6;
    b.impactSide = 1;
    b.reportImpact(30);
    b.crash(30);
    expect(b.impactSide).toBe(1);
  });
  it("licensed model bytes match their pinned manifest", () => {
    const root = "public/assets/models/bike/",
      manifest = JSON.parse(readFileSync(root + "MANIFEST.json", "utf8"));
    for (const entry of manifest) {
      const data = readFileSync(root + entry.file);
      expect(data.length).toBe(entry.bytes);
      expect(createHash("sha256").update(data).digest("hex")).toBe(
        entry.sha256,
      );
      expect(entry.ref).toMatch(/^[a-f0-9]{40}$/);
    }
  });
});
