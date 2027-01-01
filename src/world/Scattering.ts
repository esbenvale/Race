import * as T from "three";
import { leafCluster } from "./Foliage";
import { seeded } from "../core/math";
import { Heightfield, terrainNoise } from "./Heightfield";

/** Seeded spatial scattering with road/slope/water exclusion and tile culling. */
export function createScattering(field: Heightfield) {
  const root = new T.Group();
  root.name = "Instanced vegetation and rock scattering";
  const rng = seeded(2907),
    track = field.track,
    coast = track.info.id === "coastal",
    urban = track.info.id === "metro",
    desert = track.info.biome === "desert",
    alpine = track.info.id === "alpine" || track.info.biome === "alpine";
  const foliage = leafCluster();
  const leafy = foliage.geometry,
    rock = new T.IcosahedronGeometry(1, 2),
    pine = new T.CylinderGeometry(0.035, 0.9, 1, 16, 8);
  for (const geometry of [rock, pine]) {
    const p = geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const noise = terrainNoise(x * 5 + y * 3, z * 5 + y) * 0.24 + 0.88;
      p.setXYZ(i, x * noise, y * noise, z * noise);
    }
    geometry.computeVertexNormals();
  }
  const leaves = new T.MeshStandardMaterial({
    color: desert ? 0x6b7652 : 0x2f4932,
    roughness: 0.93,
  });
  const bark = new T.MeshStandardMaterial({ color: 0x514b3e, roughness: 1 });
  const rocks = new T.MeshStandardMaterial({
    color: desert ? 0xa57652 : 0x777a70,
    roughness: 0.94,
  });
  const grass = new T.MeshStandardMaterial({
    color: 0x718454,
    side: T.DoubleSide,
    roughness: 1,
  });
  const wind = { value: 0 };
  grass.onBeforeCompile = (shader) => {
    shader.uniforms.windTime = wind;
    shader.vertexShader = "uniform float windTime;\n" + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      "#include <begin_vertex>\ntransformed.x += sin(windTime * 1.6 + instanceMatrix[3].x * .23 + instanceMatrix[3].z * .17) * position.y * .15;",
    );
  };
  const blade = new T.BufferGeometry();
  blade.setAttribute(
    "position",
    new T.Float32BufferAttribute(
      [
        -0.17, 0, 0, 0.17, 0, 0, 0, 0.7, 0.035, 0, 0, -0.17, 0, 0, 0.17, 0.035,
        0.6, 0,
      ],
      3,
    ),
  );
  blade.computeVertexNormals();
  type Instance = {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    yaw: number;
    tint: number;
  };
  const tiles = new Map<
    string,
    {
      tree: Instance[];
      trunk: Instance[];
      stone: Instance[];
      grass: Instance[];
    }
  >();
  const tileSize = track.length > 4000 ? 200 : 120;
  const bucket = (x: number, z: number) => {
    const key = `${Math.floor(x / tileSize)}:${Math.floor(z / tileSize)}`;
    if (!tiles.has(key))
      tiles.set(key, { tree: [], trunk: [], stone: [], grass: [] });
    return tiles.get(key)!;
  };
  for (
    let i = 0;
    i < (urban ? 500 : Math.min(14000, 5300 * Math.sqrt(track.length / 1600)));
    i++
  ) {
    const p = track.at(rng()),
      side = rng() > 0.5 ? 1 : -1,
      distance = 13 + rng() ** 1.5 * 240;
    const x = p.position.x + p.normal.x * side * distance,
      z = p.position.z + p.normal.z * side * distance;
    const clearance = field.clearance(x, z),
      slope = field.slope(x, z),
      y = field.height(x, z);
    if (
      clearance < track.info.width / 2 + 7 ||
      slope > 0.8 ||
      (coast && x > 80)
    )
      continue;
    const tile = bucket(x, z),
      tint = 0.78 + rng() * 0.4;
    const entry = (sx: number, sy: number, sz: number, dy = 0): Instance => ({
      x,
      y: y + dy,
      z,
      sx,
      sy,
      sz,
      yaw: rng() * Math.PI * 2,
      tint,
    });
    if (i % 5 === 0) {
      const size = 0.5 + rng() * 2;
      tile.stone.push(entry(size * 1.3, size * 0.65, size, size * 0.25));
    } else if (i % 4 === 0 && !urban) {
      const h = desert ? 0.8 + rng() * 1.1 : 6 + rng() * 9;
      tile.trunk.push(
        entry(0.13 + h * 0.01, h * 0.58, 0.13 + h * 0.01, h * 0.28),
      );
      if (alpine)
        for (let layer = 0; layer < 3; layer++)
          tile.tree.push(
            entry(
              h * (0.28 - layer * 0.045),
              h * 0.48,
              h * (0.28 - layer * 0.045),
              h * (0.45 + layer * 0.18),
            ),
          );
      else {
        // Overlapping irregular lobes and crown gaps, rather than one faceted ball.
        for (let lobe = 0; lobe < 4; lobe++) {
          const canopy = entry(
            h * (0.19 + rng() * 0.07),
            h * (0.24 + rng() * 0.06),
            h * (0.19 + rng() * 0.07),
            h * (0.65 + rng() * 0.15),
          );
          canopy.x += Math.cos(lobe * 2.4) * h * 0.15;
          canopy.z += Math.sin(lobe * 2.4) * h * 0.15;
          if (
            field.clearance(canopy.x, canopy.z) >
            track.info.width / 2 + 7 + Math.max(canopy.sx, canopy.sz)
          )
            tile.tree.push(canopy);
        }
      }
    } else if (!urban && !desert && distance < 90)
      tile.grass.push(entry(0.6 + rng(), 0.5 + rng(), 0.6 + rng()));
  }
  const dummy = new T.Object3D(),
    color = new T.Color();
  for (const tile of tiles.values())
    for (const kind of ["trunk", "tree", "stone", "grass"] as const) {
      const list = tile[kind];
      if (!list.length) continue;
      const mesh = new T.InstancedMesh(
        kind === "trunk"
          ? new T.CylinderGeometry(1, 1.15, 1, 6)
          : kind === "tree"
            ? alpine
              ? pine
              : desert
                ? rock
                : leafy
            : kind === "stone"
              ? rock
              : blade,
        kind === "trunk"
          ? bark
          : kind === "tree"
            ? alpine || desert
              ? leaves
              : foliage.material
            : kind === "stone"
              ? rocks
              : grass,
        list.length,
      );
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.rotation.set(0, p.yaw, kind === "stone" ? p.yaw * 0.12 : 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setRGB(p.tint, p.tint, p.tint);
        mesh.setColorAt(i, color);
      }
      mesh.castShadow = kind !== "grass";
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.userData.detail = kind === "grass" ? "grass" : "scattering";
      mesh.onBeforeRender = () => {
        wind.value = performance.now() * 0.001;
      };
      root.add(mesh);
    }
  // Unused template geometries are not attached to the scene and need no GPU allocation.
  return root;
}
