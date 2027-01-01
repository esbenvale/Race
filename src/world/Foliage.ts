import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seeded } from "../core/math";

/** Three-dimensional fronds, not opaque cone tiers or intersecting whole-tree cards. */
export function leafCluster(pine = false) {
  const rng = seeded(pine ? 717 : 716),
    planes: T.BufferGeometry[] = [];
  const addFrond = (
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    azimuth: number,
    tilt: number,
  ) => {
    const p = new T.PlaneGeometry(width, height);
    p.rotateX(tilt);
    p.rotateY(azimuth);
    p.translate(x, y, z);
    const n = p.attributes.normal;
    for (let v = 0; v < n.count; v++) {
      const normal = new T.Vector3(
        n.getX(v) * 0.4,
        Math.abs(n.getY(v)) + 0.8,
        n.getZ(v) * 0.4,
      ).normalize();
      n.setXYZ(v, normal.x, normal.y, normal.z);
    }
    planes.push(p);
  };
  if (pine) {
    for (let layer = 0; layer < 8; layer++)
      for (let branch = 0; branch < 9; branch++) {
        const angle = (branch * Math.PI * 2) / 9 + layer * 2.4,
          radius = (1 - layer * 0.112) * (0.92 + rng() * 0.13),
          y = -0.85 + layer * 0.235 + (rng() - 0.5) * 0.06;
        for (const tilt of [-Math.PI / 2 + 0.16, -0.35])
          addFrond(
            radius * 1.3,
            0.5,
            Math.cos(angle) * radius * 0.48,
            y,
            Math.sin(angle) * radius * 0.48,
            -angle,
            tilt,
          );
      }
  } else {
    for (let i = 0; i < 28; i++) {
      const angle = rng() * Math.PI * 2,
        y = (rng() - 0.5) * 1.5,
        radius = Math.sqrt(rng()) * 0.7;
      addFrond(
        0.95,
        0.85,
        Math.cos(angle) * radius,
        y,
        Math.sin(angle) * radius,
        angle,
        (rng() - 0.5) * 1.7,
      );
    }
  }
  const geometry = mergeGeometries(planes);
  planes.forEach((p) => p.dispose());
  const size = 128,
    data = new Uint8Array(size * size * 4);
  for (let leaf = 0; leaf < (pine ? 350 : 300); leaf++) {
    const angle = rng() * Math.PI * 2,
      r = Math.sqrt(rng()) * 55,
      cx = 64 + Math.cos(angle) * r,
      cy = 64 + Math.sin(angle) * r;
    const sx = pine ? 1.2 + rng() * 1.5 : 3 + rng() * 5,
      sy = pine ? 5 + rng() * 8 : 2 + rng() * 3,
      tone = 0.65 + rng() * 0.75;
    for (
      let y = Math.max(0, Math.floor(cy - sy));
      y < Math.min(size, cy + sy);
      y++
    )
      for (
        let x = Math.max(0, Math.floor(cx - sx));
        x < Math.min(size, cx + sx);
        x++
      ) {
        if (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2 > 1) continue;
        const i = (y * size + x) * 4;
        data[i] = (pine ? 46 : 69) * tone;
        data[i + 1] = (pine ? 69 : 88) * tone;
        data[i + 2] = (pine ? 44 : 41) * tone;
        data[i + 3] = 255;
      }
  }
  const texture = new T.DataTexture(data, size, size);
  texture.colorSpace = T.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  const material = new T.MeshStandardMaterial({
    map: texture,
    alphaTest: 0.4,
    side: T.DoubleSide,
    roughness: 0.96,
    emissive: 0x182618,
    emissiveIntensity: 0.15,
  });
  return { geometry, material };
}

export function branchingTrunk() {
  const pieces: T.BufferGeometry[] = [
      new T.CylinderGeometry(0.45, 1, 1, 10, 5),
    ],
    up = new T.Vector3(0, 1, 0);
  for (let i = 0; i < 7; i++) {
    const a = new T.Vector3(0, -0.05 + i * 0.07, 0),
      angle = i * 2.4;
    const b = new T.Vector3(
      Math.cos(angle) * (3 + i * 0.2),
      0.5 + i * 0.018,
      Math.sin(angle) * (3 + i * 0.2),
    );
    const delta = b.clone().sub(a),
      g = new T.CylinderGeometry(0.035, 0.32, delta.length(), 6, 2);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(up, delta.normalize()),
    );
    g.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
    pieces.push(g);
  }
  const geometry = mergeGeometries(pieces);
  pieces.forEach((p) => p.dispose());
  return geometry;
}
