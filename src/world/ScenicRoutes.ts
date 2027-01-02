import * as T from "three";
import { Track } from "./Track";
import { Heightfield } from "./Heightfield";
import { WorldStream } from "./WorldStream";
import { urbanSurface, worldSurface } from "./UrbanMaterials";

export const SCENIC_KITS: Record<string, string> = {
  vallelunga: "Tuscan farmhouse, vineyard and pergola",
  alpine: "Alpine chalet, balcony and avalanche fence",
  coastal: "Atlantic villa, terrace and parasols",
  technical: "Andalusian paddock, shade canopy and tyre racks",
  blackwood: "Border cottage, dry-stone enclosure and timber stack",
  redmesa: "Canyon strata, ribbed cactus and desert service stop",
  fjordline: "Nordic timber lodge, viewing deck and trail shelter",
  cedar: "Border cottage, dry-stone enclosure and timber stack",
  basalt: "Nordic timber lodge, viewing deck and trail shelter",
  solstice: "Canyon strata, ribbed cactus and desert service stop",
  cypress: "Tuscan farmhouse, vineyard and pergola",
};

/** Original regional architecture. Photographic maps are surface treatments,
 * not a claim that these are scanned or imported building models. */
export function createScenicRoutes(
  track: Track,
  field: Heightfield,
  stream: WorldStream,
) {
  const root = new T.Group();
  root.name = "Regional roadside scenery";
  root.userData.kit = SCENIC_KITS[track.info.scenery ?? track.info.id];
  if (!root.userData.kit) return root;
  const id = track.info.scenery ?? track.info.id;
  let templates: ReturnType<typeof makeTemplates> | undefined;
  const makeTemplates = () => {
    const cube = stream.retain(new T.BoxGeometry());
    const cylinder = stream.retain(new T.CylinderGeometry(1, 1, 1, 16));
    const cone = stream.retain(new T.CylinderGeometry(0.82, 1, 1, 12));
    const concrete = urbanSurface(stream, "concrete");
    const stone = worldSurface(stream, "stone");
    stone.name = "ambientCG Rock004 / regional stone";
    stone.color.setHex(id === "redmesa" ? 0xc78c68 : 0x9a9d91);
    const wood = worldSurface(stream, "wood");
    wood.name = "ambientCG Wood001 / regional timber";
    wood.color.setHex(0xa08c77);
    const mat = (color: number, roughness = 0.8, metalness = 0) =>
      stream.retain(
        new T.MeshStandardMaterial({ color, roughness, metalness }),
      );
    const wall = concrete.clone();
    wall.onBeforeCompile = concrete.onBeforeCompile;
    wall.customProgramCacheKey = concrete.customProgramCacheKey;
    stream.retain(wall);
    wall.color.setHex(
      id === "coastal"
        ? 0xf3efe0
        : id === "technical"
          ? 0xd3b18a
          : id === "vallelunga"
            ? 0xcfb28a
            : 0xaaa99b,
    );
    const roof = mat(
      id === "vallelunga" || id === "coastal" || id === "technical"
        ? 0x965941
        : 0x343f45,
    );
    const trim = mat(
      id === "coastal"
        ? 0x286883
        : id === "fjordline"
          ? 0x9b3c30
          : id === "alpine"
            ? 0x634633
            : 0x466052,
    );
    const glass = stream.retain(
      new T.MeshPhysicalMaterial({
        color: 0x526975,
        roughness: 0.18,
        metalness: 0.3,
        clearcoat: 1,
      }),
    );
    const metal = mat(0x4e5b60, 0.45, 0.7),
      dark = mat(0x23282a, 0.9),
      sand = mat(0xd1ac79),
      leaf = mat(id === "redmesa" ? 0x526c43 : 0x455f32),
      linen = mat(0xe9ddbe);
    return {
      cube,
      cylinder,
      cone,
      concrete,
      stone,
      wood,
      wall,
      roof,
      trim,
      glass,
      metal,
      dark,
      sand,
      leaf,
      linen,
    };
  };
  type Part = {
    geometry: T.BufferGeometry;
    material: T.Material;
    matrix: T.Matrix4;
  };
  function build(x: number, z: number, yaw: number, index: number) {
    const t = (templates ??= makeTemplates());
    const g = new T.Group();
    g.name = SCENIC_KITS[id];
    g.userData.scenicKit = id;
    const corners = [
      [-9, -7],
      [-9, 7],
      [9, -7],
      [9, 7],
    ].map(([a, b]) =>
      field.height(
        x + a * Math.cos(yaw) + b * Math.sin(yaw),
        z - a * Math.sin(yaw) + b * Math.cos(yaw),
      ),
    );
    const base = Math.min(...corners) - 0.25,
      floor = Math.max(...corners) - base + 0.15;
    g.position.set(x, base, z);
    g.rotation.y = yaw;
    const parts: Part[] = [],
      dummy = new T.Object3D();
    const add = (
      material: T.Material,
      sx: number,
      sy: number,
      sz: number,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
      geometry: T.BufferGeometry = t.cube,
    ) => {
      dummy.position.set(px, py, pz);
      dummy.rotation.set(rx, ry, rz);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      parts.push({ geometry, material, matrix: dummy.matrix.clone() });
    };
    const ground = (px: number, pz: number) =>
      field.height(
        x + px * Math.cos(yaw) + pz * Math.sin(yaw),
        z - px * Math.sin(yaw) + pz * Math.cos(yaw),
      ) - base;
    const post = (px: number, pz: number, h: number, mat = t.wood) => {
      const y = ground(px, pz);
      add(mat, 0.16, h, 0.16, px, y + h / 2, pz);
    };
    const fence = (px: number, pz: number, length: number) => {
      for (let k = -length / 2; k <= length / 2; k += 2.5)
        post(px, pz + k, 1.1);
      for (let k = -length / 2; k < length / 2; k += 2.5)
        for (const h of [0.4, 0.85])
          add(
            t.wood,
            0.09,
            0.1,
            2.6,
            px,
            ground(px, pz + k) + h,
            pz + k + 1.25,
          );
    };
    const terrace = () => {
      // Individually seated masonry blocks retain the uneven roadside bank.
      for (let k = -12; k < 13; k += 1.5) {
        const y = ground(k, 10);
        for (let row = 0; row < 3; row++)
          add(
            t.stone,
            1.48,
            0.34,
            0.7,
            k + (row % 2) * 0.15,
            y + row * 0.33 + 0.17,
            10,
          );
      }
    };
    const house = (timber = false) => {
      add(t.stone, 10, floor + 0.3, 8, 0, (floor + 0.3) / 2, 0);
      add(timber ? t.wood : t.wall, 9.6, 5.5, 7.6, 0, floor + 2.75, 0);
      for (const side of [-1, 1]) {
        add(
          t.roof,
          5.9,
          0.2,
          9,
          side * 2.55,
          floor + 6.1,
          0,
          0,
          0,
          -side * 0.38,
        );
        // Tile rows / standing seams follow each roof pitch.
        for (let k = -4; k <= 4; k += 0.45)
          add(
            t.roof,
            5.95,
            0.065,
            0.065,
            side * 2.55,
            floor + 6.22,
            k,
            0,
            0,
            -side * 0.38,
          );
      }
      add(t.stone, 0.85, 2, 0.8, 2.8, floor + 6.3, 1.3);
      add(t.roof, 1.1, 0.15, 1.05, 2.8, floor + 7.35, 1.3);
      for (const side of [-1, 1])
        for (const wx of [-3.1, 0, 3.1])
          for (const y of [1.5, 4]) {
            add(t.dark, 1.45, 1.55, 0.12, wx, floor + y, side * 3.87);
            add(t.glass, 1.18, 1.28, 0.04, wx, floor + y, side * 3.95);
            add(t.linen, 0.065, 1.3, 0.055, wx, floor + y, side * 4);
            add(t.linen, 1.2, 0.065, 0.055, wx, floor + y, side * 4);
            add(t.stone, 1.7, 0.14, 0.4, wx, floor + y - 0.79, side * 3.93);
            for (const s of [-1, 1]) {
              add(
                t.trim,
                0.46,
                1.48,
                0.12,
                wx + s * 0.98,
                floor + y,
                side * 3.91,
              );
              for (let slat = 0; slat < 5; slat++)
                add(
                  t.dark,
                  0.36,
                  0.035,
                  0.03,
                  wx + s * 0.98,
                  floor + y - 0.5 + slat * 0.24,
                  side * 3.99,
                );
            }
          }
      add(t.trim, 1.2, 2.4, 0.14, -1.5, floor + 1.2, -3.95);
      for (let k = 0; k < 3; k++)
        add(
          t.stone,
          2.2,
          0.17,
          1.5 - k * 0.35,
          -1.5,
          floor - 0.3 + k * 0.16,
          -4.5,
        );
      if (timber)
        for (let y = 0.3; y < 5.5; y += 0.3)
          for (const s of [-1, 1])
            add(t.trim, 9.65, 0.035, 0.05, 0, floor + y, s * 3.83);
    };
    const balcony = () => {
      add(t.wood, 10.8, 0.23, 2, 0, floor + 2.8, -4.6);
      for (let k = -5; k <= 5; k += 0.5)
        add(t.wood, 0.055, 1, 0.055, k, floor + 3.42, -5.5);
      add(t.wood, 10.8, 0.12, 0.12, 0, floor + 3.95, -5.5);
      for (const s of [-1, 1])
        add(t.wood, 0.16, 2.8, 0.16, s * 4.9, floor + 1.4, -5.2);
    };
    const canopy = (px: number, pz: number) => {
      for (const a of [-3, 3])
        for (const b of [-3, 3]) post(px + a, pz + b, 3, t.metal);
      add(t.linen, 7, 0.18, 7, px, ground(px, pz) + 3.1, pz);
      for (let a = -3; a <= 3; a++)
        add(t.trim, 0.24, 0.04, 7, px + a, ground(px, pz) + 3.22, pz);
    };
    if (id === "redmesa") {
      // Irregular, layered rock mass rather than stacked identical cylinders.
      for (let layer = 0; layer < 9; layer++) {
        const geo = new T.CylinderGeometry(1, 1.12, 1, 18, 1);
        const pos = geo.attributes.position;
        for (let v = 0; v < pos.count; v++) {
          const a = Math.atan2(pos.getZ(v), pos.getX(v));
          const r =
            1 + Math.sin(a * 5 + index) * 0.11 + Math.cos(a * 9) * 0.045;
          pos.setXYZ(v, pos.getX(v) * r, pos.getY(v), pos.getZ(v) * r);
        }
        geo.computeVertexNormals();
        const rockMat = t.stone.clone();
        rockMat.onBeforeCompile = t.stone.onBeforeCompile;
        rockMat.customProgramCacheKey = t.stone.customProgramCacheKey;
        rockMat.color.multiplyScalar(layer % 3 === 0 ? 0.72 : 1);
        add(
          rockMat,
          8 - layer * 0.48,
          1.5,
          6 - layer * 0.31,
          -3,
          floor + 0.6 + layer * 1.3,
          4,
          0,
          layer * 0.025,
          0,
          geo,
        );
      }
      for (const [cx, cz] of [
        [9, -2],
        [11, 7],
        [-10, -5],
      ]) {
        const y = ground(cx, cz);
        add(t.leaf, 0.34, 3.4, 0.34, cx, y + 1.7, cz, 0, 0, 0, t.cylinder);
        add(
          t.leaf,
          0.18,
          1.2,
          0.18,
          cx + 0.65,
          y + 2.1,
          cz,
          0,
          0,
          0,
          t.cylinder,
        );
        add(
          t.leaf,
          0.18,
          0.8,
          0.18,
          cx + 0.35,
          y + 1.6,
          cz,
          0,
          0,
          Math.PI / 2,
          t.cylinder,
        );
        for (let rib = 0; rib < 10; rib++) {
          const a = (rib * Math.PI) / 5;
          add(
            t.trim,
            0.025,
            3.35,
            0.025,
            cx + Math.cos(a) * 0.34,
            y + 1.7,
            cz + Math.sin(a) * 0.34,
          );
        }
      }
      if (index % 3 === 0) {
        canopy(8, -9);
        for (const a of [6.5, 9.5]) {
          const y = ground(a, -9);
          add(t.linen, 0.8, 1.4, 0.65, a, y + 0.7, -9);
          add(t.dark, 0.5, 0.5, 0.04, a, y + 1, -9.35);
        }
      }
    } else if (id === "technical") {
      add(t.concrete, 10, floor + 0.2, 8, 0, (floor + 0.2) / 2, 0);
      add(t.wall, 9.8, 3.8, 7.8, 0, floor + 1.9, 0);
      add(t.roof, 11, 0.22, 9, 0, floor + 3.9, 0);
      for (const wx of [-3, 0, 3]) {
        add(t.dark, 2.6, 2.8, 0.1, wx, floor + 1.4, -3.96);
        for (let y = 0.3; y < 2.8; y += 0.25)
          add(t.metal, 2.5, 0.035, 0.05, wx, floor + y, -4.03);
      }
      canopy(0, -9);
      for (const px of [-6, 6])
        for (let k = 0; k < 4; k++) {
          const y = ground(px, -8);
          add(
            t.dark,
            0.5,
            0.28,
            0.5,
            px,
            y + 0.14 + k * 0.27,
            -8,
            0,
            0,
            0,
            t.cylinder,
          );
          add(
            t.metal,
            0.26,
            0.29,
            0.26,
            px,
            y + 0.14 + k * 0.27,
            -8,
            0,
            0,
            0,
            t.cylinder,
          );
        }
      for (const px of [-6, 6]) {
        post(px, -12, 4, t.metal);
        add(t.trim, 1.4, 0.7, 0.04, px + 0.7, ground(px, -12) + 3.6, -12);
      }
    } else {
      house(id === "alpine" || id === "fjordline");
      if (id === "alpine" || id === "fjordline") balcony();
      if (id === "vallelunga") {
        // Trellised rows stay local to the farmhouse tile.
        for (let row = 0; row < 4; row++) {
          const px = 7 + row * 1.7;
          fence(px, 0, 17.5);
          for (let k = -7; k <= 7; k += 1.4)
            add(t.leaf, 0.7, 0.7, 0.8, px, ground(px, k) + 1.1, k);
        }
        for (const px of [-11, -6]) for (const pz of [-8, 0]) post(px, pz, 2.7);
        for (let z = -8; z <= 0; z += 0.65)
          add(t.wood, 6, 0.14, 0.12, -8.5, ground(-8.5, -4) + 2.7, z);
        terrace();
      } else if (id === "coastal") {
        terrace();
        for (const px of [-10, 10]) {
          const y = ground(px, -8);
          post(px, -8, 2.5, t.metal);
          add(t.linen, 2, 0.5, 2, px, y + 2.7, -8, 0, 0, 0, t.cone);
          add(t.wood, 1.6, 0.12, 0.9, px, y + 0.8, -8);
          for (const a of [-0.65, 0.65])
            add(t.wood, 0.12, 0.8, 0.7, px + a, y + 0.4, -8);
        }
        for (let k = -12; k <= 12; k += 1.5) {
          const y = ground(k, -12);
          add(t.wall, 0.18, 1, 0.18, k, y + 0.5, -12);
          add(t.wall, 1.6, 0.14, 0.32, k, y + 1.06, -12);
        }
      } else if (id === "alpine") {
        // Avalanche fence slats with triangular bracing, behind the chalet.
        for (let k = -12; k <= 12; k += 1.8) {
          const y = ground(k, 10);
          add(t.wood, 0.14, 2.8, 0.14, k, y + 1.3, 10, 0.35);
          add(t.wood, 0.12, 2.7, 0.12, k, y + 1.1, 11, -0.45);
        }
        for (const y of [0.7, 1.4, 2.1])
          add(t.wood, 26, 0.16, 0.12, 0, ground(0, 10) + y, 10);
        terrace();
      } else if (id === "blackwood") {
        terrace();
        fence(-11, 0, 20);
        for (let row = 0; row < 3; row++)
          for (let k = 0; k < 4 - row; k++) {
            const px = 7.5 + k * 0.65 + row * 0.32,
              y = ground(px, 4);
            add(
              t.wood,
              0.31,
              3,
              0.31,
              px,
              y + 0.32 + row * 0.52,
              4,
              Math.PI / 2,
              0,
              0,
              t.cylinder,
            );
            add(
              t.sand,
              0.25,
              0.025,
              0.25,
              px,
              y + 0.32 + row * 0.52,
              2.49,
              Math.PI / 2,
              0,
              0,
              t.cylinder,
            );
          }
      } else if (id === "fjordline") {
        add(t.wood, 10, 0.18, 5, 0, floor, -7.5);
        for (let k = -5; k <= 5; k += 1) {
          add(t.trim, 0.07, 1, 0.07, k, floor + 0.6, -10);
        }
        add(t.trim, 10, 0.1, 0.1, 0, floor + 1.15, -10);
        canopy(10, 5);
        fence(-11, 0, 20);
      }
    }
    // Batch by shared geometry/material while retaining per-tile disposal.
    const batches = new Map<T.BufferGeometry, Map<T.Material, Part[]>>();
    for (const part of parts) {
      let mats = batches.get(part.geometry);
      if (!mats) batches.set(part.geometry, (mats = new Map()));
      if (!mats.has(part.material)) mats.set(part.material, []);
      mats.get(part.material)!.push(part);
    }
    for (const [geometry, mats] of batches)
      for (const [material, list] of mats) {
        const mesh = new T.InstancedMesh(geometry, material, list.length);
        mesh.name = `Regional kit / ${material.name || id}`;
        list.forEach((p, i) => mesh.setMatrixAt(i, p.matrix));
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        g.add(mesh);
      }
    g.userData.detailInstances = parts.length;
    return g;
  }
  let count = 0;
  // Registration only. No texture requests, detailed meshes or GPU buffers yet.
  for (
    let distance = 105;
    distance < track.length;
    distance += id === "alpine" ? 95 : track.length > 4000 ? 175 : 145
  ) {
    let chosen: { x: number; z: number; yaw: number } | undefined;
    for (const offset of [25, 33, 41, 55]) {
      for (const side of [count % 2 ? 1 : -1, count % 2 ? -1 : 1]) {
        const p = track.at(distance / track.length),
          x =
            p.position.x + p.normal.x * side * (track.info.width / 2 + offset),
          z =
            p.position.z + p.normal.z * side * (track.info.width / 2 + offset);
        if (id === "coastal" && x > 65) continue;
        if (
          field.clearance(x, z) < track.info.width / 2 + 21 ||
          field.slope(x, z) > (id === "alpine" ? 0.45 : 0.25)
        )
          continue;
        const yaw = Math.atan2(p.tangent.x, p.tangent.z);
        const corners = [
          [-9, -7],
          [-9, 7],
          [9, -7],
          [9, 7],
        ].map(([a, b]) =>
          field.height(
            x + a * Math.cos(yaw) + b * Math.sin(yaw),
            z - a * Math.sin(yaw) + b * Math.cos(yaw),
          ),
        );
        if (Math.max(...corners) - Math.min(...corners) > 4.5) continue;
        // Check the whole footprint against every part of a folded circuit.
        if (
          [
            [-16, -15],
            [-16, 15],
            [16, -15],
            [16, 15],
          ].some(
            ([a, b]) =>
              field.clearance(
                x + a * Math.cos(yaw) + b * Math.sin(yaw),
                z - a * Math.sin(yaw) + b * Math.cos(yaw),
              ) <
              track.info.width / 2 + 5,
          )
        )
          continue;
        chosen = { x, z, yaw };
        break;
      }
      if (chosen) break;
    }
    if (!chosen) continue;
    const { x, z, yaw } = chosen,
      index = count++;
    stream.add(`regional-kit:${index}`, root, x, z, 23, () =>
      build(x, z, yaw, index),
    );
  }
  root.userData.kitCount = count;
  return root;
}
