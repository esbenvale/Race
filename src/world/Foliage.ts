import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { seeded } from "../core/math";

/** Crossed leaf clusters with cutout silhouettes instead of opaque polygon balls. */
export function leafCluster() {
  const planes: T.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const p = new T.PlaneGeometry(2, 2, 2, 2);
    p.rotateY((i * Math.PI) / 5);
    planes.push(p);
  }
  const top = new T.PlaneGeometry(1.85, 1.85);
  top.rotateX(-Math.PI / 2);
  planes.push(top);
  const geometry = mergeGeometries(planes);
  planes.forEach((p) => p.dispose());
  const size = 128,
    data = new Uint8Array(size * size * 4),
    rng = seeded(716);
  for (let leaf = 0; leaf < 780; leaf++) {
    const angle = rng() * Math.PI * 2,
      r = Math.sqrt(rng()) * 55,
      cx = 64 + Math.cos(angle) * r,
      cy = 64 + Math.sin(angle) * r;
    const sx = 2 + rng() * 4,
      sy = 1.5 + rng() * 3,
      tone = 0.7 + rng() * 0.6;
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
        data[i] = 58 * tone;
        data[i + 1] = 83 * tone;
        data[i + 2] = 39 * tone;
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
    alphaTest: 0.45,
    side: T.DoubleSide,
    roughness: 0.92,
  });
  return { geometry, material };
}
