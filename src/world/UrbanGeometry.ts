import * as T from "three";
import { WorldStream } from "./WorldStream";
import type { Track } from "./Track";
import type { Heightfield } from "./Heightfield";
import { box, material } from "../vehicle/Model";
import { seeded } from "../core/math";

function facade() {
  const width = 128,
    height = 256,
    data = new Uint8Array(width * height * 4),
    glow = new Uint8Array(data.length),
    rng = seeded(98);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4,
        window = x % 32 > 6 && x % 32 < 26 && y % 32 > 8 && y % 32 < 28;
      const noise = rng() * 10,
        lit = (Math.floor(x / 32) * 13 + Math.floor(y / 32) * 7) % 5 < 2;
      const value = window ? 28 : 93 + noise;
      data[i] = value;
      data[i + 1] = value + 3;
      data[i + 2] = value + 4;
      data[i + 3] = 255;
      if (window && lit) {
        glow[i] = 170;
        glow[i + 1] = 143;
        glow[i + 2] = 99;
      }
      glow[i + 3] = 255;
    }
  const texture = (pixels: Uint8Array) => {
    const t = new T.DataTexture(pixels, width, height);
    t.colorSpace = T.SRGBColorSpace;
    t.magFilter = T.LinearFilter;
    t.minFilter = T.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  };
  return { map: texture(data), emissive: texture(glow) };
}
/** Modular urban massing with setbacks, shop fronts, sills, roof equipment and lamps. */
export function createUrbanGeometry(
  track: Track,
  field: Heightfield,
  stream?: WorldStream,
) {
  const group = new T.Group();
  group.name = "Urban geometry / layered street district";
  const queue = stream || new WorldStream(group);
  const maps = facade(),
    rng = seeded(503),
    metal = material(0x424b50, 0.65, 0.42),
    concrete = material(0x787b79, 0.1, 0.88);
  const emissive = new T.MeshStandardMaterial({
    color: 0xc6c9be,
    emissive: 0xffb979,
    emissiveIntensity: 3.2,
    roughness: 0.28,
  });
  const cyan = new T.MeshStandardMaterial({
    color: 0x78b4ba,
    emissive: 0x50c8e2,
    emissiveIntensity: 2.5,
    roughness: 0.25,
  });
  const facadeMat = new T.MeshStandardMaterial({
    map: maps.map,
    emissiveMap: maps.emissive,
    emissive: 0xffdfae,
    emissiveIntensity: 1.7,
    roughness: 0.68,
    metalness: 0.15,
  });
  for (const mat of [metal, concrete, emissive, cyan, facadeMat])
    queue.retain(mat);
  let buildings = 0;
  for (let distance = 0; distance < track.length; distance += 31)
    for (const side of [-1, 1]) {
      const p = track.at(distance / track.length),
        yaw = Math.atan2(p.tangent.x, p.tangent.z),
        offset = track.info.width / 2 + 20 + rng() * 30;
      const pos = p.position.clone().addScaledVector(p.normal, side * offset),
        w = 12 + rng() * 7,
        d = 13 + rng() * 10,
        h = 13 + Math.floor(rng() * 13) * 3.2;
      if (
        field.clearance(pos.x, pos.z) <
        Math.hypot(w, d) / 2 + track.info.width / 2 + 6
      )
        continue;
      pos.y = field.height(pos.x, pos.z);
      // Keep only collision metadata globally; visible meshes are built nearby.
      const proxy = new T.Group();
      proxy.userData.physicsBox = {
        center: [pos.x, pos.y + h / 2, pos.z],
        half: [w / 2, h / 2, d / 2],
        yaw,
      };
      group.add(proxy);
      const index = buildings++;
      queue.add(
        `urban:${distance}:${side}`,
        group,
        pos.x,
        pos.z,
        Math.hypot(w, d) / 2,
        () => {
          const details: { p: T.Vector3; s: T.Vector3; yaw: number }[] = [];
          const block = new T.Group();
          block.position.copy(pos);
          block.rotation.y = yaw;
          block.name = "Solid street block";
          block.add(box(w, h, d, facadeMat, 0, h / 2, 0));
          block.add(
            box(w + 1, 0.28, d + 1, concrete, 0, 3.6, 0),
            box(w + 0.5, 0.35, d + 0.5, concrete, 0, h, 0),
          );
          block.add(
            box(w * 0.65, 3.2, d * 0.55, facadeMat, -w * 0.1, h + 1.7, 0),
            box(2, 1.4, 3, metal, w * 0.28, h + 0.9, d * 0.2),
          );
          const front = -side * (w / 2 + 0.07);
          block.add(
            box(
              0.06,
              2.4,
              d * 0.7,
              material(0x203f4b, 0.6, 0.25),
              front,
              1.7,
              0,
            ),
          );
          block.add(
            box(
              0.08,
              0.16,
              d * 0.82,
              index % 3 ? emissive : cyan,
              front - side * 0.08,
              3.4,
              0,
            ),
          );
          for (let floor = 1; floor < h / 3.2; floor++) {
            const local = new T.Vector3(front, floor * 3.2 + 0.1, 0);
            details.push({
              p: local,
              s: new T.Vector3(0.32, 0.12, d * 0.92),
              yaw: 0,
            });
          }
          const mesh = new T.InstancedMesh(
              new T.BoxGeometry(),
              concrete,
              details.length,
            ),
            dummy = new T.Object3D();
          details.forEach((e, i) => {
            dummy.position.copy(e.p);
            dummy.scale.copy(e.s);
            dummy.rotation.set(0, e.yaw, 0);
            dummy.updateMatrix();
            mesh.setMatrixAt(i, dummy.matrix);
          });
          mesh.castShadow = mesh.receiveShadow = true;
          mesh.name = "Instanced facade ledges";
          block.add(mesh);
          return block;
        },
      );
    }
  for (let i = 0; i < Math.floor(track.length / 55); i++) {
    const p = track.at((i * 55) / track.length),
      side = i % 2 ? 1 : -1,
      location = p.position
        .clone()
        .addScaledVector(p.normal, side * (track.info.width / 2 + 4.2));
    queue.add(`streetlamp:${i}`, group, location.x, location.z, 3, () => {
      const post = new T.Group();
      post.position
        .copy(p.position)
        .addScaledVector(p.normal, side * (track.info.width / 2 + 4.2));
      post.rotation.y = Math.atan2(p.tangent.x, p.tangent.z);
      post.add(
        box(0.12, 7, 0.12, metal, 0, 3.5, 0),
        box(2.3, 0.09, 0.15, metal, -side, 7, 0),
        box(1.5, 0.055, 0.35, emissive, -side, 6.94, 0),
      );
      if (i % 12 === 0) {
        const light = new T.PointLight(0xffc18c, 24, 19, 2);
        light.position.set(-side, 6.5, 0);
        light.userData.detail = "streetLight";
        post.add(light);
      }
      return post;
    });
  }
  group.userData.buildingCount = buildings;
  return group;
}
