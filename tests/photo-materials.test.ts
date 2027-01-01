import { describe, it, expect, vi } from "vitest";
import * as T from "three";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import {
  photoTexture,
  groundMaterial,
  groundSurface,
  asphaltMaterial,
} from "../src/world/PhotoMaterials";
import { WorldStream } from "../src/world/WorldStream";
const manifest = JSON.parse(
  readFileSync("public/assets/TEXTURES.json", "utf8"),
) as {
  file: string;
  sha256: string;
  bytes: number;
  license: string;
  channel: string;
  set: string;
}[];
describe("sourced photographic PBR texture sets", () => {
  it.each(manifest)("$file is an intact licensed source image", (entry) => {
    const bytes = readFileSync(`public/assets/${entry.file}`);
    expect(bytes[0]).toBe(255);
    expect(bytes[1]).toBe(216);
    expect(bytes.length).toBe(entry.bytes);
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.sha256);
    expect(entry.license).toBe("CC0-1.0");
  });
  it("supplies color, GL normal and roughness for every selected surface", () => {
    for (const name of new Set(manifest.map((m) => m.set)))
      expect(
        manifest
          .filter((m) => m.set === name)
          .map((m) => m.channel)
          .sort(),
      ).toEqual(["color", "normal", "roughness"]);
  });
  it("shares maps within a streamed world and assigns correct color spaces", () => {
    const stream = new WorldStream(new T.Group());
    vi.stubGlobal("document", {});
    const loader = vi
      .spyOn(T.TextureLoader.prototype, "load")
      .mockImplementation(() => new T.Texture());
    try {
      const terrain = groundMaterial(stream, "grass", true),
        shoulder = groundMaterial(stream, "grass");
      expect(terrain.map).toBe(shoulder.map);
      expect(terrain.normalMap).toBe(shoulder.normalMap);
      expect(terrain.map!.colorSpace).toBe(T.SRGBColorSpace);
      expect(terrain.normalMap!.colorSpace).toBe(T.NoColorSpace);
      expect(terrain.roughnessMap!.colorSpace).toBe(T.NoColorSpace);
      expect(loader).toHaveBeenCalledTimes(4); // Terrain adds the pooled triplanar rock albedo.
      const asphalt = asphaltMaterial(stream).material;
      expect(asphalt.normalMap).not.toBeNull();
      expect(asphalt.bumpMap).toBeNull();
      stream.dispose();
      expect(photoTexture("pbr/grass/color.jpg", stream, true)).toBeNull();
    } finally {
      loader.mockRestore();
      vi.unstubAllGlobals();
      stream.dispose();
    }
  });
  it("selects only the appropriate terrain set for the biome", () => {
    expect(groundSurface("redmesa", "desert")).toBe("sand");
    expect(groundSurface("coastal")).toBe("sand");
    expect(groundSurface("metro")).toBe("gravel");
    expect(groundSurface("blackwood", "forest")).toBe("grass");
    expect(groundSurface("fjordline", "alpine")).toBe("grass");
  });
});
