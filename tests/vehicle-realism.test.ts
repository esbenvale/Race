import { describe, it, expect, vi } from "vitest";
import * as T from "three";
import { Rider } from "../src/vehicle/Model";
import {
  tireCarcass,
  brakeRotor,
  fairingPanel,
} from "../src/vehicle/BikeGeometry";
import { helmetShell } from "../src/vehicle/RiderGeometry";
import {
  vehicleTexture,
  releaseVehicleTexture,
} from "../src/vehicle/VehicleAssets";
import { DEFAULT_BUILD } from "../src/core/config";

describe("rider and motorcycle realism geometry", () => {
  it("uses multi-bone garments whose shared elbow/knee rings stay closed through tuck, steer, lean and crash", () => {
    const r = new Rider({ ...DEFAULT_BUILD });
    try {
      const garments = r.parts.filter((p) => p.userData.continuousGarment);
      expect(garments).toHaveLength(8);
      for (const mesh of garments) {
        const weights = mesh.geometry.attributes.skinWeight;
        expect(Array.from(weights.array).every(Number.isFinite)).toBe(true);
        expect(Array.from(weights.array).some((w) => w > 0 && w < 1)).toBe(
          true,
        );
        for (let i = 0; i < weights.count; i++)
          expect(weights.getX(i) + weights.getY(i)).toBeCloseTo(1, 5);
      }
      for (const [lean, steer, brake, speed, crash] of [
        [0, 0, 0, 0, 0],
        [0.8, 0.25, 0.7, 65, 0],
        [-0.8, -0.25, 0, 35, 0],
        [0.8, 0.2, 0, 20, 1],
      ]) {
        for (let i = 0; i < 30; i++)
          r.pose(lean, steer, brake, speed, 0, crash);
        r.group.updateMatrixWorld(true);
        r.skeleton.update();
        for (let i = 0; i < garments.length; i += 2) {
          const upper = garments[i],
            lower = garments[i + 1];
          const a = upper.geometry.attributes.position,
            b = lower.geometry.attributes.position;
          for (let j = 0; j <= 24; j++) {
            const u = upper.applyBoneTransform(
              a.count - 25 + j,
              new T.Vector3().fromBufferAttribute(a, a.count - 25 + j),
            );
            const l = lower.applyBoneTransform(
              j,
              new T.Vector3().fromBufferAttribute(b, j),
            );
            expect(u.distanceTo(l)).toBeLessThan(1e-6);
            expect(u.length()).toBeLessThan(3);
          }
        }
      }
    } finally {
      const geometries = new Set<T.BufferGeometry>(),
        mats = new Set<T.Material>();
      r.group.traverse((o) => {
        if (o instanceof T.Mesh) {
          geometries.add(o.geometry);
          for (const m of Array.isArray(o.material) ? o.material : [o.material])
            mats.add(m);
        }
      });
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      r.skeleton.dispose();
    }
  });
  it("has an actual open visor aperture rather than glass covering a solid sphere", () => {
    const mesh = new T.Mesh(
      helmetShell(false),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    );
    mesh.updateMatrixWorld(true);
    const ray = new T.Raycaster(
      new T.Vector3(0, 0.055, 0.4),
      new T.Vector3(0, 0, -1),
    );
    const hit = ray.intersectObject(mesh)[0];
    expect(hit).toBeDefined();
    expect(hit.point.z).toBeLessThan(0);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  it("gives the rear tire a wider carcass with the same rolling radius", () => {
    const front = tireCarcass(true),
      rear = tireCarcass(false);
    front.computeBoundingBox();
    rear.computeBoundingBox();
    expect(rear.boundingBox!.max.x).toBeGreaterThan(
      front.boundingBox!.max.x * 1.3,
    );
    expect(front.boundingBox!.max.y).toBeCloseTo(0.326, 3);
    expect(rear.boundingBox!.max.y).toBeCloseTo(front.boundingBox!.max.y, 4);
    front.dispose();
    rear.dispose();
  });
  it("drills brake holes through the metal instead of applying black circles", () => {
    const mesh = new T.Mesh(
      brakeRotor(true),
      new T.MeshBasicMaterial({ side: T.DoubleSide }),
    );
    mesh.updateMatrixWorld(true);
    const hole = new T.Raycaster(
      new T.Vector3(0.2, 0.104 + (0.154 - 0.104) * 0.32, 0),
      new T.Vector3(-1, 0, 0),
    );
    expect(hole.intersectObject(mesh)).toHaveLength(0);
    const metal = new T.Raycaster(
      new T.Vector3(0.2, 0.15, 0),
      new T.Vector3(-1, 0, 0),
    );
    expect(metal.intersectObject(mesh).length).toBeGreaterThan(0);
    mesh.geometry.dispose();
    mesh.material.dispose();
  });
  it.each([-1, 1])("bevels finite mirrored side panels (%s)", (side) => {
    const geo = fairingPanel(side, false);
    geo.computeBoundingBox();
    expect(Array.from(geo.attributes.normal.array).every(Number.isFinite)).toBe(
      true,
    );
    expect(geo.boundingBox!.max.x - geo.boundingBox!.min.x).toBeGreaterThan(
      0.05,
    );
    geo.dispose();
  });
});
it("shares photographic rider maps until the final owner releases them", () => {
  vi.stubGlobal("document", {});
  const loader = vi
    .spyOn(T.TextureLoader.prototype, "load")
    .mockImplementation(() => new T.Texture());
  try {
    const a = vehicleTexture("rider/leather-color.jpg", 3)!,
      b = vehicleTexture("rider/leather-color.jpg", 3)!;
    const n = vehicleTexture("rider/leather-normal.jpg", 3)!;
    const dispose = vi.spyOn(a, "dispose");
    expect(a).toBe(b);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(a.colorSpace).toBe(T.SRGBColorSpace);
    expect(n.colorSpace).toBe(T.NoColorSpace);
    expect(releaseVehicleTexture(a)).toBe(true);
    expect(dispose).not.toHaveBeenCalled();
    releaseVehicleTexture(b);
    expect(dispose).toHaveBeenCalledTimes(1);
    releaseVehicleTexture(n);
  } finally {
    loader.mockRestore();
    vi.unstubAllGlobals();
  }
});
