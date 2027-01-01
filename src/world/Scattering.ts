import * as T from "three";
import { addNatureInstances, type NatureInstance } from "./NatureModels";
import { photoTexture } from "./PhotoMaterials";
import { WorldStream } from "./WorldStream";
import { leafCluster, branchingTrunk } from "./Foliage";
import { seeded } from "../core/math";
import { Heightfield, terrainNoise } from "./Heightfield";

/** Seeded spatial scattering with road/slope/water exclusion and tile culling. */
export function createScattering(field: Heightfield, stream?: WorldStream) {
  const root = new T.Group();
  root.name = "Instanced vegetation and rock scattering";
  const track = field.track,
    coast = track.info.id === "coastal",
    urban = track.info.id === "metro",
    desert = track.info.biome === "desert",
    alpine = track.info.id === "alpine" || track.info.biome === "alpine";
  const queue = stream || new WorldStream(root);
  let templates: ReturnType<typeof makeTemplates> | undefined;
  const makeTemplates = () => {
    const foliage = leafCluster(alpine);
    const trunkGeometry = branchingTrunk();
    const leafy = foliage.geometry,
      rock = new T.IcosahedronGeometry(1, 2);
    for (const geometry of [rock]) {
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
    const bark = new T.MeshStandardMaterial({
      color: 0xc7bbaa,
      roughness: 0.95,
      map: photoTexture("nature/bark-color.jpg", queue, true),
      normalMap: photoTexture("nature/bark-normal.png", queue),
      normalScale: new T.Vector2(0.65, 0.65),
    });
    const rocks = new T.MeshStandardMaterial({
      color: desert ? 0xc8a183 : 0xd5d4cc,
      map: photoTexture("nature/rock-color.jpg", queue, true),
      normalMap: photoTexture("nature/rock-normal.jpg", queue),
      roughnessMap: photoTexture("nature/rock-orm.jpg", queue),
      normalScale: new T.Vector2(0.8, 0.8),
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
          -0.17, 0, 0, 0.17, 0, 0, 0, 0.7, 0.035, 0, 0, -0.17, 0, 0, 0.17,
          0.035, 0.6, 0,
        ],
        3,
      ),
    );
    blade.computeVertexNormals();
    for (const r of [
      foliage.geometry,
      foliage.material,
      trunkGeometry,
      rock,
      leaves,
      bark,
      rocks,
      grass,
      blade,
    ])
      queue.retain(r);
    return {
      foliage,
      trunkGeometry,
      rock,
      leaves,
      bark,
      rocks,
      grass,
      blade,
      wind,
      leafy,
    };
  };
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
  const tileSize = 100;
  const minTX = Math.floor(field.minX / tileSize),
    minTZ = Math.floor(field.minZ / tileSize);
  const maxTX = Math.ceil((field.minX + field.size) / tileSize),
    maxTZ = Math.ceil((field.minZ + field.size) / tileSize);
  for (let tz = minTZ; tz < maxTZ; tz++)
    for (let tx = minTX; tx < maxTX; tx++) {
      const cx = (tx + 0.5) * tileSize,
        cz = (tz + 0.5) * tileSize;
      if (field.clearance(cx, cz) > 330 || (coast && cx > 150)) continue;
      queue.add(`scatter:${tx}:${tz}`, root, cx, cz, 72, () => {
        const {
          foliage,
          trunkGeometry,
          rock,
          leaves,
          bark,
          rocks,
          grass,
          blade,
          wind,
          leafy,
        } = (templates ??= makeTemplates());
        const rng = seeded(
          (Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663) ^ 2907) >>> 0,
        );
        const tile = {
          tree: [] as Instance[],
          trunk: [] as Instance[],
          stone: [] as Instance[],
          grass: [] as Instance[],
        };
        const chunk = new T.Group();
        const realTrees: NatureInstance[] = [];
        const realStones: NatureInstance[] = [];
        const undergrowth: NatureInstance[] = [];
        const fallbackTrees: T.InstancedMesh[] = [];
        const fallbackStones: T.InstancedMesh[] = [];
        for (let i = 0; i < (urban ? 8 : 90); i++) {
          const x = (tx + rng()) * tileSize,
            z = (tz + rng()) * tileSize;
          const distance = field.clearance(x, z);
          if (distance > 260) continue;
          const clearance = field.clearance(x, z),
            slope = field.slope(x, z),
            y = field.height(x, z);
          if (
            clearance < track.info.width / 2 + 7 ||
            slope > 0.8 ||
            (coast && x > 80)
          )
            continue;
          const tint = 0.78 + rng() * 0.4;
          const entry = (
            sx: number,
            sy: number,
            sz: number,
            dy = 0,
          ): Instance => ({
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
            const stone = entry(size * 1.3, size * 0.65, size, size * 0.25);
            tile.stone.push(stone);
            realStones.push({
              ...stone,
              y: y - size * 0.1,
              sx: size * 1.6,
              sy: size,
              sz: size * 1.6,
            });
          } else if (i % 4 === 0 && !urban) {
            const h = desert ? 0.8 + rng() * 1.1 : 6 + rng() * 9;
            if (!desert)
              realTrees.push({
                x,
                y: y - 0.12,
                z,
                sx: h,
                sy: h,
                sz: h,
                yaw: rng() * Math.PI * 2,
                tint: 0.9 + rng() * 0.18,
              });
            tile.trunk.push(
              entry(0.13 + h * 0.01, h * 0.58, 0.13 + h * 0.01, h * 0.28),
            );
            if (alpine)
              tile.tree.push(entry(h * 0.24, h * 0.43, h * 0.24, h * 0.6));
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
          } else if (!urban && !desert && distance < 90) {
            const clump = entry(0.6 + rng(), 0.5 + rng(), 0.6 + rng());
            tile.grass.push(clump);
            if (i % 7 === 0)
              undergrowth.push({ ...clump, sx: 0.8, sy: 0.8, sz: 0.8 });
          }
        }
        const dummy = new T.Object3D(),
          color = new T.Color();
        for (const kind of ["trunk", "tree", "stone", "grass"] as const) {
          const list = tile[kind];
          if (!list.length) continue;
          const mesh = new T.InstancedMesh(
            kind === "trunk"
              ? trunkGeometry
              : kind === "tree"
                ? desert
                  ? rock
                  : leafy
                : kind === "stone"
                  ? rock
                  : blade,
            kind === "trunk"
              ? bark
              : kind === "tree"
                ? desert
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
          chunk.add(mesh);
          if (kind === "trunk" || kind === "tree") fallbackTrees.push(mesh);
          if (kind === "stone") fallbackStones.push(mesh);
        }
        chunk.userData.trunkColliders = realTrees.map((t) => ({
          x: t.x,
          y: t.y,
          z: t.z,
          radius: 0.14 + t.sy * 0.012,
          height: t.sy * 0.55,
        }));
        addNatureInstances(
          queue,
          chunk,
          alpine ? ((tx + tz) % 2 === 0 ? "pine" : "fir") : "broadleaf",
          realTrees,
          fallbackTrees,
        );
        addNatureInstances(queue, chunk, "boulder", realStones, fallbackStones);
        addNatureInstances(queue, chunk, "ground-pine", undergrowth);
        return chunk;
      });
    }
  return root;
}
