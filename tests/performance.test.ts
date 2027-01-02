import { describe, it, expect } from "vitest";
import * as T from "three";
import { PerformanceBudget } from "../src/systems/PerformanceBudget";
import { NearestIndex } from "../src/world/NearestIndex";
import { Track, TRACKS } from "../src/world/Track";
import { batchStaticHardware } from "../src/vehicle/StaticBatch";
import { cityLightPool } from "../src/world/UrbanGeometry";

describe("weak-device render budgets", () => {
  it("starts conservatively on touch, low-memory and low-core devices", () => {
    for (const hints of [
      { coarse: true, floatTargets: true },
      { coarse: false, floatTargets: true, cores: 4 },
      { coarse: false, floatTargets: true, memory: 4 },
    ])
      expect(new PerformanceBudget("Auto", hints).low).toBe(true);
    const low = new PerformanceBudget("Low");
    expect(low.ratio(1920, 1080, 3) ** 2 * 1920 * 1080).toBeCloseTo(720000);
    expect(new PerformanceBudget("Performance").pixels).toBe(360000);
    expect(
      new PerformanceBudget("High", { coarse: false, floatTargets: false }).low,
    ).toBe(true);
  });
  it("rescues sustained 2–5fps using unclamped wall time, then continues reducing pixels", () => {
    const p = new PerformanceBudget("Auto");
    for (let i = 0; i < 5; i++) p.observe(0.25);
    expect(p.tier).toBe("rescue");
    expect(p.pixels).toBeLessThanOrEqual(360000);
    for (let i = 0; i < 40; i++) p.observe(0.25);
    expect(p.pixels).toBe(180000);
    expect(p.ratio(3840, 2160, 2) ** 2 * 3840 * 2160).toBeCloseTo(180000);
  });
  it("does not react to isolated stalls, suspended tabs or manual High", () => {
    const p = new PerformanceBudget("Auto");
    p.observe(1);
    p.observe(1 / 60);
    expect(p.tier).toBe("balanced");
    for (let i = 0; i < 20; i++) p.observe(8);
    expect(p.pixels).toBe(1400000);
    p.reset("High");
    for (let i = 0; i < 40; i++) p.observe(0.5);
    expect(p.tier).toBe("high");
    expect(p.pixels).toBe(2600000);
  });
  it("recovers resolution slowly within its tier and resets on explicit preset selection", () => {
    const p = new PerformanceBudget("Low");
    for (let i = 0; i < 60; i++) p.observe(0.05);
    const reduced = p.pixels;
    expect(reduced).toBeLessThan(720000);
    for (let i = 0; i < 600; i++) p.observe(1 / 60);
    expect(p.pixels).toBe(reduced);
    for (let i = 0; i < 6000; i++) p.observe(1 / 60);
    expect(p.pixels).toBeGreaterThan(reduced);
    expect(p.pixels).toBeLessThanOrEqual(720000);
    p.reset("Performance");
    expect(p.pixels).toBe(360000);
  });
});

describe("exact route query acceleration", () => {
  it("matches the old coarse scan including tie order without scanning the whole route", () => {
    const points = Array.from({ length: 24000 }, (_, i) => ({
      position: { x: i % 200, z: Math.floor(i / 200) },
    }));
    const index = new NearestIndex(points);
    for (let q = 0; q < 100; q++) {
      const x = ((q * 31.219) % 230) - 15,
        z = ((q * 17.63) % 140) - 10;
      let best = Infinity,
        expected = 0;
      for (let i = 0; i < points.length; i += 3) {
        const p = points[i].position,
          d = (x - p.x) ** 2 + (z - p.z) ** 2;
        if (d < best) {
          best = d;
          expected = i;
        }
      }
      expect(index.nearest(x, z)).toBe(expected);
      expect(index.visits).toBeLessThan(points.length / 12);
    }
  });
  it("preserves refined and hinted road results on every route", () => {
    for (const info of TRACKS) {
      const track = new Track(info);
      const old = (x: number, z: number, hint?: number) => {
        let best = Infinity,
          idx = 0;
        const scan = (i: number) => {
          i = (i + track.count) % track.count;
          const p = track.samples[i].position,
            d = (p.x - x) ** 2 + (p.z - z) ** 2;
          if (d < best) {
            best = d;
            idx = i;
          }
        };
        if (hint !== undefined) {
          for (let i = hint - 65; i <= hint + 65; i++) scan(i);
          if (best > 10000) for (let i = 0; i < track.count; i += 3) scan(i);
        } else for (let i = 0; i < track.count; i += 3) scan(i);
        const base = idx;
        for (let i = base - 3; i <= base + 3; i++) scan(i);
        return idx;
      };
      for (let i = 0; i < 12; i++) {
        const p = track.at(i / 12),
          x = p.position.x + (i - 6) * 30,
          z = p.position.z + 57;
        for (const hint of [undefined, p.index, 0])
          expect(track.nearest(x, z, hint).index).toBe(old(x, z, hint));
      }
    }
  });
});

describe("geometry-preserving rigid hardware batches", () => {
  it("preserves triangles, UVs and transformed vertices in the same animated parent", () => {
    const root = new T.Group(),
      front = new T.Group();
    root.add(front);
    const material = new T.MeshStandardMaterial(),
      original: T.Vector3[] = [];
    for (let i = 0; i < 6; i++) {
      const mesh = new T.Mesh(new T.BoxGeometry(), material);
      mesh.position.set(i, 2, i * 0.3);
      mesh.rotation.z = i * 0.1;
      mesh.scale.set(1, 0.8, 1.2);
      mesh.updateMatrix();
      const attr = mesh.geometry.getAttribute("position");
      for (let j = 0; j < attr.count; j++)
        original.push(
          new T.Vector3()
            .fromBufferAttribute(attr, j)
            .applyMatrix4(mesh.matrix),
        );
      front.add(mesh);
    }
    const result = batchStaticHardware(root);
    expect(result.removed).toBe(6);
    expect(result.batches).toBe(1);
    expect(result.retired).toHaveLength(6);
    const batch = front.children[0] as T.Mesh;
    expect(batch.material).toBe(material);
    expect(batch.geometry.index!.count).toBe(6 * 36);
    expect(batch.geometry.getAttribute("uv").count).toBe(original.length);
    const positions = batch.geometry.getAttribute("position");
    original.forEach((p, i) =>
      expect(
        new T.Vector3().fromBufferAttribute(positions, i).distanceTo(p),
      ).toBeLessThan(1e-5),
    );
    front.rotation.y = 1;
    expect(batch.parent).toBe(front);
  });
  it("never merges named/damage, transparent, skinned, instanced or custom-shader parts", () => {
    const root = new T.Group(),
      mat = new T.MeshStandardMaterial();
    for (let i = 0; i < 3; i++) {
      const named = new T.Mesh(new T.BoxGeometry(), mat);
      named.name = "fairing";
      root.add(named);
      root.add(
        new T.Mesh(
          new T.BoxGeometry(),
          new T.MeshStandardMaterial({ transparent: true }),
        ),
      );
      root.add(new T.SkinnedMesh(new T.BoxGeometry(), mat));
      root.add(new T.InstancedMesh(new T.BoxGeometry(), mat, 1));
      const custom = mat.clone();
      custom.onBeforeCompile = () => {};
      root.add(new T.Mesh(new T.BoxGeometry(), custom));
    }
    const count = root.children.length;
    expect(batchStaticHardware(root).removed).toBe(0);
    expect(root.children.length).toBe(count);
  });
  it("reduces only the city light budget, not fixture geometry, and restores it", () => {
    const root = new T.Group(),
      fixtures = Array.from({ length: 10 }, (_, i) => ({
        position: new T.Vector3(i, 3, 0),
        color: 0xffffff,
        intensity: 30,
        distance: 20,
      }));
    const update = cityLightPool(root, fixtures);
    update(0, 0, 2);
    expect(root.children.filter((c) => c.visible)).toHaveLength(2);
    expect(root.children).toHaveLength(8);
    update(0, 0);
    expect(root.children.filter((c) => c.visible)).toHaveLength(8);
  });
});
