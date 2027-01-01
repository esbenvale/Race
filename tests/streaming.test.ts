import { describe, expect, it, vi } from "vitest";
import * as T from "three";
import { WorldStream } from "../src/world/WorldStream";
import { Track, TRACKS } from "../src/world/Track";
import { Heightfield } from "../src/world/Heightfield";
import { createScattering } from "../src/world/Scattering";

describe("near-player generation, shared PC/mobile assets", () => {
  it("does no factory work at registration and respects the per-frame count", () => {
    const root = new T.Group(),
      stream = new WorldStream(root),
      build = vi.fn(() => new T.Group());
    for (let i = 0; i < 400; i++)
      stream.add(`chunk:${i}`, root, i * 100, 0, 20, build);
    expect(build).not.toHaveBeenCalled();
    expect(root.children).toHaveLength(0);
    stream.update(0, 0, 0, 0, true);
    expect(build).toHaveBeenCalledTimes(1);
    expect(stream.lastBuilt).toBe(1);
    for (let frame = 0; frame < 20; frame++) stream.update(0, 0, 0, 0, true);
    expect(build.mock.calls.length).toBeLessThan(8);
    expect(stream.stats.resident).toBeLessThan(8);
    expect(stream.chunks[100].object).toBeUndefined();
    stream.dispose();
  });
  it("evicts buffers, retains shared templates and regenerates on a return trip", () => {
    const root = new T.Group(),
      stream = new WorldStream(root);
    const geo = stream.retain(new T.BoxGeometry()),
      mat = stream.retain(new T.MeshStandardMaterial());
    const geoDispose = vi.spyOn(geo, "dispose"),
      matDispose = vi.spyOn(mat, "dispose");
    let bufferDispose = vi.fn();
    stream.add("home", root, 0, 0, 10, () => {
      const mesh = new T.InstancedMesh(geo, mat, 1);
      mesh.addEventListener("dispose", bufferDispose);
      return mesh;
    });
    stream.update(0, 0);
    const original = stream.chunks[0].object;
    stream.update(2000, 0);
    expect(stream.stats.resident).toBe(0);
    expect(bufferDispose).toHaveBeenCalledTimes(1);
    expect(geoDispose).not.toHaveBeenCalled();
    expect(matDispose).not.toHaveBeenCalled();
    stream.update(0, 0);
    expect(stream.chunks[0].object).not.toBe(original);
    expect(stream.stats.generated).toBe(2);
    stream.dispose();
    stream.dispose();
    expect(geoDispose).toHaveBeenCalledTimes(1);
    expect(matDispose).toHaveBeenCalledTimes(1);
    expect(bufferDispose).toHaveBeenCalledTimes(2);
    expect(root.children).toHaveLength(0);
    stream.update(0, 0);
    expect(stream.chunks).toHaveLength(0);
  });
  it("releases chunk-owned geometry/material/texture on eviction", () => {
    const root = new T.Group(),
      stream = new WorldStream(root);
    const texture = new T.Texture(),
      geo = new T.BoxGeometry(),
      mat = new T.MeshBasicMaterial({ map: texture });
    const disposed = [geo, mat, texture].map((r) => vi.spyOn(r, "dispose"));
    stream.add("unique", root, 0, 0, 0, () => new T.Mesh(geo, mat));
    stream.update(0, 0);
    stream.update(3000, 0);
    disposed.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1));
    stream.dispose();
  });
  it("bounds residency even when metadata contains an entire dense city", () => {
    const root = new T.Group(),
      stream = new WorldStream(root);
    for (let i = 0; i < 500; i++)
      stream.add(String(i), root, i, 0, 1, () => new T.Group());
    for (let i = 0; i < 200; i++)
      stream.update(0, 0, 0, 0, false, undefined, 2, Infinity);
    expect(stream.stats.resident).toBe(stream.maxResident);
    // Previously full old residency could starve newly-near chunks even while
    // all old ones remained inside the hysteresis radius.
    stream.update(450, 0, 0, 0, true);
    stream.update(450, 0, 0, 0, true);
    expect(stream.chunks[450].object).toBeDefined();
    expect(stream.stats.evicted).toBeGreaterThan(0);
    expect(stream.stats.resident).toBeLessThanOrEqual(stream.maxResident);
    stream.dispose();
  });
  it("prefetches ahead at speed and still loads behind for turns/replays", () => {
    const root = new T.Group(),
      stream = new WorldStream(root);
    stream.add("ahead", root, 0, 550, 0, () => new T.Group());
    stream.add("behind", root, 0, -200, 0, () => new T.Group());
    stream.update(0, 0, 0, 60, false, undefined, 10, Infinity);
    expect(stream.stats.resident).toBe(2);
    stream.dispose();
  });
  it("terrain/scenery are truly lazy; foliage is identical after low/high generation and eviction", () => {
    const track = new Track(TRACKS[7]),
      field = new Heightfield(track);
    const terrain = field.createMesh(),
      ts = terrain.userData.stream as WorldStream;
    expect(terrain.children).toHaveLength(0);
    expect(ts.stats.registered).toBe(64);
    const position = track.at(0.22).position;
    ts.update(position.x, position.z, 0, 0, true);
    expect(terrain.children).toHaveLength(1);
    expect(ts.stats.resident).toBeLessThan(64);
    ts.dispose();
    const a = createScattering(field),
      b = createScattering(field);
    const sa = a.userData.stream as WorldStream,
      sb = b.userData.stream as WorldStream;
    expect(a.children).toHaveLength(0);
    expect(b.children).toHaveLength(0);
    // Drain the same nearby set with different frame budgets, never far tiles.
    for (let i = 0; i < 160; i++) {
      sa.update(position.x, position.z, 0, 0, true);
      sb.update(position.x, position.z, 0, 0, false);
    }
    const snapshot = (s: WorldStream) =>
      s.chunks
        .filter((c) => c.object)
        .map((c) => ({
          id: c.id,
          meshes: c.object!.children.map((o) => {
            const m = o as T.InstancedMesh;
            return {
              geometry: Array.from(m.geometry.attributes.position.array),
              instances: Array.from(m.instanceMatrix.array),
            };
          }),
        }))
        .sort((x, y) => x.id.localeCompare(y.id));
    const first = snapshot(sa);
    expect(first.length).toBeGreaterThan(5);
    expect(first.length).toBeLessThan(sa.stats.registered);
    expect(snapshot(sb)).toEqual(first);
    sa.update(position.x + 10000, position.z);
    expect(sa.stats.resident).toBe(0);
    for (let i = 0; i < 160; i++) sa.update(position.x, position.z, 0, 0, true);
    expect(snapshot(sa)).toEqual(first);
    sa.dispose();
    sb.dispose();
  }, 20000);
});
