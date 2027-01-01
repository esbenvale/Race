import { describe, it, expect } from "vitest";
import * as T from "three";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Track, TRACKS } from "../src/world/Track";
import { Heightfield } from "../src/world/Heightfield";
import { WorldStream } from "../src/world/WorldStream";
import {
  createUrbanGeometry,
  cityLightPool,
  CITY_LIGHT_BUDGET,
} from "../src/world/UrbanGeometry";

const manifest = JSON.parse(
  readFileSync("public/assets/urban/MANIFEST.json", "utf8"),
) as {
  file: string;
  bytes: number;
  sha256: string;
  license: string;
  ref: string;
}[];
describe("Midnight District city", () => {
  it.each(manifest)(
    "ships the intact CC0 photographic surface $file",
    (entry) => {
      const bytes = readFileSync(`public/assets/urban/${entry.file}`);
      expect(bytes.length).toBe(entry.bytes);
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(
        entry.sha256,
      );
      expect(entry.license).toBe("CC0-1.0");
      expect(entry.ref).toMatch(/^[a-f0-9]{40}$/);
    },
  );
  it("reuses eight lights, selects nearest fixtures, and switches off far away", () => {
    const root = new T.Group();
    const update = cityLightPool(
      root,
      Array.from({ length: 30 }, (_, i) => ({
        position: new T.Vector3(i * 10, 6, 0),
        color: 0xffccaa,
        intensity: 200,
        distance: 28,
      })),
    );
    const lights = root.children as T.PointLight[];
    expect(lights).toHaveLength(CITY_LIGHT_BUDGET);
    update(0, 0);
    expect(lights.map((l) => l.position.x)).toEqual([
      0, 10, 20, 30, 40, 50, 60, 70,
    ]);
    update(290, 0);
    expect(lights[0].position.x).toBe(290);
    expect(root.children[0]).toBe(lights[0]);
    expect(lights.every((l) => l.decay === 2 && !l.castShadow)).toBe(true);
    update(5000, 5000);
    expect(lights.every((l) => l.intensity === 0)).toBe(true);
  });
  it("registers metadata without creating architecture, then streams instanced city kits", () => {
    const track = new Track(TRACKS[3]),
      field = new Heightfield(track),
      root = new T.Group(),
      stream = new WorldStream(root);
    const city = createUrbanGeometry(track, field, stream);
    root.add(city);
    let meshes = 0;
    city.traverse((o) => {
      if (o instanceof T.Mesh) meshes++;
    });
    expect(meshes).toBe(0);
    expect(city.userData.buildingCount).toBeGreaterThan(20);
    expect(stream.stats.generated).toBe(0);
    const p = track.at(0.075);
    stream.update(
      p.position.x,
      p.position.z,
      0,
      0,
      false,
      undefined,
      160,
      Infinity,
    );
    let windows = 0,
      packed = 0;
    city.traverse((o) => {
      if (o.name === "Recessed room windows")
        windows += (o as T.InstancedMesh).count;
      if (o.name.startsWith("Instanced city kit")) packed++;
    });
    expect(windows).toBeGreaterThan(100);
    expect(packed).toBeGreaterThan(10);
    expect(stream.stats.resident).toBeLessThanOrEqual(160);
    stream.dispose();
  });
});
