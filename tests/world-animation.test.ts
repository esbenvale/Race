import { describe, expect, it } from "vitest";
import * as T from "three";
import { Track, TRACKS } from "../src/world/Track";
import { Heightfield } from "../src/world/Heightfield";
import { createScattering } from "../src/world/Scattering";
import { Rider, sculptedLoft } from "../src/vehicle/Model";
import { DEFAULT_BUILD } from "../src/core/config";
import {
  DepthCapturePass,
  VelocityBlurPass,
  VolumetricPass,
} from "../src/systems/DepthEffects";
const track = new Track(TRACKS[0]),
  field = new Heightfield(track);
describe("heightmaps, tessellation and scattering", () => {
  it("terrain is reproducible, finite and has meaningful relief", () => {
    const other = new Heightfield(track);
    expect(other.heights).toEqual(field.heights);
    expect(field.heights.every(Number.isFinite)).toBe(true);
    expect(
      Math.max(...field.heights) - Math.min(...field.heights),
    ).toBeGreaterThan(30);
  });
  it("higher tessellation increases real triangle density", () => {
    const low = field.geometry(0, 0, 100, 4),
      high = field.geometry(0, 0, 100, 24);
    expect(high.index!.count).toBeGreaterThan(low.index!.count * 20);
    expect(high.attributes.normal.array.every(Number.isFinite)).toBe(true);
    low.dispose();
    high.dispose();
  });
  it("sampled terrain does not bury the racing surface", () => {
    for (let i = 0; i < track.count; i += 8) {
      const p = track.samples[i].position;
      expect(field.height(p.x, p.z)).toBeLessThan(p.y + 0.35);
    }
  });
  it("vegetation uses tiled GPU instances and excludes the road", () => {
    const world = createScattering(field),
      matrix = new T.Matrix4(),
      position = new T.Vector3();
    expect(world.children).toHaveLength(0);
    const start = track.at(0).position;
    world.userData.stream.update(
      start.x,
      start.z,
      0,
      0,
      false,
      undefined,
      160,
      Infinity,
    );
    let count = 0;
    world.traverse((o) => {
      if (o instanceof T.InstancedMesh) {
        count += o.count;
        for (let i = 0; i < o.count; i++) {
          o.getMatrixAt(i, matrix);
          position.setFromMatrixPosition(matrix);
          expect(field.clearance(position.x, position.z)).toBeGreaterThan(
            track.info.width / 2 + 6.9,
          );
        }
      }
    });
    expect(count).toBeGreaterThan(600);
    world.userData.stream.dispose();
  });
});
describe("sculpted models and parented skeletal animation", () => {
  it("fairings have smooth dense geometry, closed ends and finite normals", () => {
    const model = sculptedLoft(
      [
        [-1, 1, 0.1, 0.1],
        [0, 1, 0.3, 0.2],
        [1, 1, 0.05, 0.05],
      ],
      new T.MeshStandardMaterial(),
    );
    expect(model.geometry.attributes.position.count).toBeGreaterThan(300);
    expect(model.geometry.attributes.normal.array.every(Number.isFinite)).toBe(
      true,
    );
    model.geometry.dispose();
  });
  it("rider has a connected hip/spine/limb hierarchy and grips follow steering", () => {
    const rider = new Rider({ ...DEFAULT_BUILD });
    expect(rider.bones[3].parent).toBe(rider.bones[2]);
    expect(rider.bones[14].parent).toBe(rider.bones[1]);
    rider.pose(0.5, 0.2, 0.8, 35, 0);
    rider.group.updateMatrixWorld(true);
    const hand = rider.bones[4].getWorldPosition(new T.Vector3());
    expect(hand.x).toBeCloseTo(-0.3 * Math.cos(0.2) + 0.48 * Math.sin(0.2), 5);
    expect(hand.y).toBeCloseTo(1.12, 5);
    expect(hand.z).toBeCloseTo(0.48 * Math.cos(0.2) + 0.3 * Math.sin(0.2), 5);
    rider.skeleton.dispose();
  });
  it("crash pose releases the limbs instead of stretching to distant bars", () => {
    const r = new Rider({ ...DEFAULT_BUILD });
    r.pose(0.8, 0.2, 0, 20, 0, 1);
    r.group.updateMatrixWorld(true);
    const shoulder = r.bones[2].getWorldPosition(new T.Vector3()),
      hand = r.bones[4].getWorldPosition(new T.Vector3());
    expect(hand.distanceTo(shoulder)).toBeLessThan(0.56);
    r.skeleton.dispose();
  });
  it("post passes share the live depth attachment, not an empty cloned texture", () => {
    const depth = new DepthCapturePass(),
      volume = new VolumetricPass(depth.target.texture),
      blur = new VelocityBlurPass(depth.target.texture);
    expect(volume.uniforms.sceneDepth.value).toBe(depth.target.texture);
    expect(blur.uniforms.sceneDepth.value).toBe(depth.target.texture);
    const camera = new T.PerspectiveCamera();
    camera.position.z = 5;
    camera.updateMatrixWorld();
    blur.update(camera, 0.016, 0.5);
    expect(
      blur.uniforms.inverseViewProjection.value.elements.every(Number.isFinite),
    ).toBe(true);
    blur.reset();
    expect(blur.initialized).toBe(false);
    volume.dispose();
    blur.dispose();
    depth.dispose();
  });
});

it("particle and skid-mark pools remain bounded and clear without allocating new meshes", async () => {
  const { Effects } = await import("../src/systems/Effects");
  const { Motorcycle } = await import("../src/physics/Motorcycle");
  const effects = new Effects(),
    bike = new Motorcycle({ ...DEFAULT_BUILD });
  const originalHeight = Object.getOwnPropertyDescriptor(
    globalThis,
    "innerHeight",
  );
  Object.defineProperty(globalThis, "innerHeight", {
    value: 640,
    configurable: true,
  });
  try {
    bike.speed = 22;
    bike.slip = 0.8;
    for (let i = 0; i < 400; i++) effects.update(0.05, bike, false);
    expect(effects.cursor).toBeGreaterThan(effects.capacity);
    expect(effects.positions.length).toBe(effects.capacity * 3);
    expect(effects.group.children.length).toBe(2);
    expect(effects.positions.every(Number.isFinite)).toBe(true);
    expect(effects.markCursor).toBeGreaterThan(256);
    effects.clear();
    expect(effects.life.every((v) => v === 0)).toBe(true);
    expect(effects.markLife.every((v) => v === 0)).toBe(true);
    effects.points.geometry.dispose();
    effects.marks.geometry.dispose();
  } finally {
    if (originalHeight)
      Object.defineProperty(globalThis, "innerHeight", originalHeight);
    else delete (globalThis as any).innerHeight;
  }
});

describe("endurance circuits", () => {
  it.each(TRACKS.slice(5))(
    "$name has measured length, detailed road sampling and a clear heightfield",
    (info) => {
      const track = new Track(info),
        field = new Heightfield(track);
      expect(track.length).toBeGreaterThan(4500);
      expect(Number(info.lengthLabel)).toBeCloseTo(track.length / 1000, 1);
      expect(track.length / track.count).toBeLessThanOrEqual(1.5);
      for (let i = 0; i < track.count; i += 20) {
        const p = track.samples[i];
        expect(
          field.height(p.position.x, p.position.z) - p.position.y,
        ).toBeLessThan(0.5);
      }
      // Check rendered triangles as well as the source field: coarse triangles
      // can otherwise bridge over a road even when sampled heights are safe.
      const meshes = new Map<string, T.Mesh>(),
        chunkSize = field.size / 8;
      const ray = new T.Raycaster(),
        mat = new T.MeshBasicMaterial({ side: T.DoubleSide });
      try {
        for (let i = 0; i < track.count; i += Math.floor(track.count / 30)) {
          const p = track.samples[i].position;
          const x = Math.floor((p.x - field.minX) / chunkSize),
            z = Math.floor((p.z - field.minZ) / chunkSize),
            key = `${x}:${z}`;
          let mesh = meshes.get(key);
          if (!mesh) {
            const wx = field.minX + (x + 0.5) * chunkSize,
              wz = field.minZ + (z + 0.5) * chunkSize;
            mesh = new T.Mesh(
              field.geometry(wx, wz, chunkSize, field.resolution / 8),
              mat,
            );
            mesh.position.set(wx, 0, wz);
            mesh.updateMatrixWorld();
            meshes.set(key, mesh);
          }
          ray.set(new T.Vector3(p.x, p.y + 300, p.z), new T.Vector3(0, -1, 0));
          const hit = ray.intersectObject(mesh)[0];
          expect(hit).toBeDefined();
          expect(hit.point.y - p.y).toBeLessThan(0.5);
        }
      } finally {
        mat.dispose();
        meshes.forEach((mesh) => mesh.geometry.dispose());
      }
    },
    20000,
  );
});
