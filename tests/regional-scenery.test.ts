import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { roadEdgeSpan } from "../src/world/RoadDetail";
import * as T from "three";
import { Track, TRACKS } from "../src/world/Track";
import { Heightfield } from "../src/world/Heightfield";
import { WorldStream } from "../src/world/WorldStream";
import { createScenicRoutes, SCENIC_KITS } from "../src/world/ScenicRoutes";
import { ROUTE_LOOKS } from "../src/world/RouteLook";
import { scenicWater } from "../src/world/ScenicWater";

describe("regional scenery", () => {
  it.each(TRACKS.filter((t) => t.id !== "metro"))(
    "$id is lazy, clear of all road sections, and reproducible across quality budgets",
    (info) => {
      const track = new Track(info),
        field = new Heightfield(track),
        owner = new T.Group(),
        stream = new WorldStream(owner);
      const root = createScenicRoutes(track, field, stream);
      owner.add(root);
      expect(root.children).toHaveLength(0);
      expect(stream.shared.size).toBe(0);
      expect(root.userData.kit).toBe(SCENIC_KITS[info.id]);
      expect(root.userData.kitCount).toBeGreaterThan(3);
      for (const c of stream.chunks)
        expect(field.clearance(c.x, c.z)).toBeGreaterThan(info.width / 2 + 20);
      const c = stream.chunks[Math.floor(stream.chunks.length / 3)];
      stream.update(c.x, c.z, 0, 0, true, undefined, 160, Infinity);
      const signature = () => {
        const a: number[] = [];
        root.traverse((o) => {
          if (o instanceof T.InstancedMesh) {
            expect(o.boundingSphere?.radius).toBeGreaterThan(0);
            a.push(o.count, ...Array.from(o.instanceMatrix.array));
          }
        });
        return a;
      };
      const low = signature();
      expect(low.length).toBeGreaterThan(100);
      const resources = [...stream.shared];
      const disposed = resources.map((r) => vi.spyOn(r, "dispose"));
      stream.update(10000, 10000, 0, 0, false, undefined, 160, Infinity);
      expect(stream.stats.resident).toBe(0);
      expect(disposed.every((s) => s.mock.calls.length === 0)).toBe(true);
      stream.update(c.x, c.z, 0, 0, false, undefined, 160, Infinity);
      expect(signature()).toEqual(low);
      expect(stream.stats.resident).toBeLessThanOrEqual(160);
      stream.dispose();
      expect(disposed.every((s) => s.mock.calls.length === 1)).toBe(true);
    },
  );
  it.each(
    JSON.parse(
      readFileSync("public/assets/regional/MANIFEST.json", "utf8"),
    ) as { file: string; bytes: number; sha256: string; license: string }[],
  )("ships the intact CC0 regional texture $file", (entry) => {
    const bytes = readFileSync(`public/assets/regional/${entry.file}`);
    expect(bytes.length).toBe(entry.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.sha256);
    expect(entry.license).toBe("CC0-1.0");
  });
  it("joins mountain guardrail spans at their banked, graded endpoints", () => {
    const track = new Track(TRACKS[1]);
    for (let i = 0; i < track.count; i += 9) {
      const a = track.samples[i],
        b = track.samples[(i + 3) % track.count],
        c = track.samples[(i + 6) % track.count];
      for (const side of [-1, 1]) {
        const lateral = side * (track.info.width / 2 + 3);
        const first = roadEdgeSpan(a, b, lateral, 0.8),
          next = roadEdgeSpan(b, c, lateral, 0.8);
        const end = new T.Vector3(0, 0, first.length / 2)
          .applyQuaternion(first.q)
          .add(first.p);
        const start = new T.Vector3(0, 0, -next.length / 2)
          .applyQuaternion(next.q)
          .add(next.p);
        expect(end.distanceTo(start)).toBeLessThan(1e-8);
      }
    }
  });
  it("has eleven distinct daylight rigs and no accidental city override", () => {
    expect(Object.keys(ROUTE_LOOKS).sort()).toEqual(
      Object.keys(SCENIC_KITS).sort(),
    );
    expect(new Set(Object.values(ROUTE_LOOKS).map((l) => l.name)).size).toBe(
      11,
    );
    for (const look of Object.values(ROUTE_LOOKS)) {
      expect(look.exposure).toBeGreaterThan(0.7);
      expect(look.exposure).toBeLessThan(1.1);
      expect(look.haze).toBeLessThan(0.003);
      expect(look.direction[1]).toBeGreaterThan(50);
    }
  });
  it("keeps analytic water dielectric and independently timed", () => {
    const ocean = scenicWater("ocean"),
      lake = scenicWater("lake");
    expect(ocean.material.metalness).toBe(0);
    expect(lake.material.clearcoat).toBe(1);
    expect(ocean.material.customProgramCacheKey()).not.toBe(
      lake.material.customProgramCacheKey(),
    );
    ocean.update(1 / 60);
    ocean.material.dispose();
    lake.material.dispose();
  });
  it("excavates the fjord lake underneath its water surface", () => {
    const field = new Heightfield(new Track(TRACKS[7]));
    expect(field.height(-930, 320)).toBeLessThan(-55);
    // Road corridor is still bound to the existing drivable track.
    for (const p of field.track.samples.filter((_, i) => i % 40 === 0))
      expect(
        Math.abs(field.height(p.position.x, p.position.z) - p.position.y),
      ).toBeLessThan(4);
  });
});
