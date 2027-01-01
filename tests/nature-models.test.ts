import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { WorldStream } from "../src/world/WorldStream";
import { guardrailGeometry } from "../src/world/RoadDetail";
const mocks = vi.hoisted(() => ({ load: vi.fn(), dispose: vi.fn() }));
vi.mock("three/addons/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    setKTX2Loader() {
      return this;
    }
    loadAsync = mocks.load;
  },
}));
vi.mock("three/addons/loaders/KTX2Loader.js", () => ({
  KTX2Loader: class {
    setTranscoderPath() {
      return this;
    }
    setWorkerLimit() {
      return this;
    }
    detectSupport() {
      return this;
    }
    dispose = mocks.dispose;
  },
}));
import {
  addNatureInstances,
  configureNatureModels,
} from "../src/world/NatureModels";
const manifest = JSON.parse(
  readFileSync("public/assets/models/nature/MANIFEST.json", "utf8"),
) as {
  assets: {
    file: string;
    bytes: number;
    sha256: string;
    triangles: number;
    height: number;
    license: string;
  }[];
};
const entry = { x: 0, y: 0, z: 0, sx: 8, sy: 8, sz: 8, yaw: 0, tint: 1 };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
function fixture() {
  vi.stubGlobal("document", {});
  configureNatureModels({} as T.WebGLRenderer);
  let resolve!: (value: { scene: T.Group }) => void;
  mocks.load.mockReturnValue(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const root = new T.Group(),
    stream = new WorldStream(root);
  const geo = new T.BoxGeometry(),
    texture = new T.Texture(),
    mat = new T.MeshStandardMaterial({ map: texture });
  const model = new T.Group();
  model.add(new T.Mesh(geo, mat));
  const releases = [geo, mat, texture].map((r) => vi.spyOn(r, "dispose"));
  const build = () => {
    const chunk = new T.Group();
    addNatureInstances(stream, chunk, "pine", [entry]);
    return chunk;
  };
  stream.add("test", root, 0, 0, 1, build);
  return {
    root,
    stream,
    geo,
    model,
    releases,
    resolve: () => resolve({ scene: model }),
  };
}
const settle = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};
describe("licensed imported nature models", () => {
  it.each(manifest.assets)(
    "$file is pinned, internally complete and normalized",
    (entry) => {
      const b = readFileSync(`public/assets/models/nature/${entry.file}`);
      expect(b.subarray(0, 4).toString()).toBe("glTF");
      expect(b.readUInt32LE(8)).toBe(b.length);
      expect(b.length).toBe(entry.bytes);
      expect(createHash("sha256").update(b).digest("hex")).toBe(entry.sha256);
      const j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
      let triangles = 0,
        low = Infinity,
        high = -Infinity;
      for (const p of j.meshes[0].primitives) {
        const a = j.accessors[p.attributes.POSITION];
        low = Math.min(low, a.min[1]);
        high = Math.max(high, a.max[1]);
        expect(j.accessors[p.attributes.NORMAL].count).toBe(a.count);
        expect(j.accessors[p.attributes.TEXCOORD_0].count).toBe(a.count);
        triangles += j.accessors[p.indices].count / 3;
      }
      // UV-aware simplification may remove the exact extremal vertex (<2 mm per metre).
      expect(Math.abs(low)).toBeLessThan(0.002);
      expect(Math.abs(high - 1)).toBeLessThan(0.002);
      expect(triangles).toBe(entry.triangles);
      expect(entry.license).toBe(
        entry.file === "broadleaf.glb" ? "CC-BY-4.0" : "CC0-1.0",
      );
      for (const image of j.images) {
        expect(image.uri).toBeUndefined();
        expect(image.bufferView).toBeTypeOf("number");
      }
      expect(j.nodes).toHaveLength(1);
      expect(j.extensionsUsed || []).not.toContain("EXT_mesh_gpu_instancing");
    },
  );
  it("does not request models until a tile is resident and shares its prototype", async () => {
    const f = fixture();
    expect(mocks.load).not.toHaveBeenCalled();
    f.stream.update(0, 0);
    f.resolve();
    await settle();
    expect(mocks.load).toHaveBeenCalledTimes(1);
    expect(f.stream.shared.has(f.geo)).toBe(true);
    expect(
      f.root.children[0].getObjectByName("Poly Haven CC0 / pine"),
    ).toBeTruthy();
    f.stream.dispose();
    f.releases.forEach((r) => expect(r).toHaveBeenCalledTimes(1));
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
  });
  it("never reattaches an evicted tile when its fetch completes", async () => {
    const f = fixture();
    f.stream.update(0, 0);
    const old = f.stream.chunks[0].object!;
    f.stream.update(1e6, 1e6);
    f.resolve();
    await settle();
    expect(old.children).toHaveLength(0);
    expect(f.root.children).toHaveLength(0);
    f.releases.forEach((r) => expect(r).not.toHaveBeenCalled());
    f.stream.dispose();
    f.releases.forEach((r) => expect(r).toHaveBeenCalledTimes(1));
  });
  it("releases late resources and terminates decoding after leaving a race", async () => {
    const f = fixture();
    f.stream.update(0, 0);
    f.stream.dispose();
    expect(mocks.dispose).not.toHaveBeenCalled();
    f.resolve();
    await settle();
    expect(f.stream.shared.size).toBe(0);
    expect(f.root.children).toHaveLength(0);
    f.releases.forEach((r) => expect(r).toHaveBeenCalledTimes(1));
    expect(mocks.dispose).toHaveBeenCalledTimes(1);
  });
  it("has an actual corrugated sheet profile rather than a rectangular rail", () => {
    const g = guardrailGeometry();
    g.computeBoundingBox();
    expect(g.boundingBox!.min.z).toBeCloseTo(-0.5);
    expect(g.boundingBox!.max.z).toBeCloseTo(0.5);
    const xs = new Set(
      Array.from(g.attributes.position.array)
        .filter((_, i) => i % 3 === 0)
        .map((x) => x.toFixed(3)),
    );
    expect(xs.size).toBeGreaterThan(4);
    expect(g.attributes.normal.count).toBe(g.attributes.position.count);
    g.dispose();
  });
});
