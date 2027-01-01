import * as T from "three";
import { WorldStream } from "./WorldStream";
import { clamp, lerp } from "../core/math";
import type { Track } from "./Track";

const smooth = (v: number) => v * v * (3 - 2 * v);
function hash(x: number, z: number) {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return n - Math.floor(n);
}
export function terrainNoise(x: number, z: number): number {
  const ix = Math.floor(x),
    iz = Math.floor(z),
    a = smooth(x - ix),
    b = smooth(z - iz);
  return lerp(
    lerp(hash(ix, iz), hash(ix + 1, iz), a),
    lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), a),
    b,
  );
}

/** CPU heightmap: shared continuous surface for tessellated geometry and scatter. */
export class Heightfield {
  readonly resolution: number;
  readonly heights: Float32Array;
  readonly distances: Float32Array;
  readonly minX: number;
  readonly minZ: number;
  readonly size: number;
  constructor(public track: Track) {
    const xs = track.samples.map((p) => p.position.x),
      zs = track.samples.map((p) => p.position.z);
    this.minX = Math.min(...xs) - 650;
    this.minZ = Math.min(...zs) - 650;
    this.size =
      Math.max(
        Math.max(...xs) - Math.min(...xs),
        Math.max(...zs) - Math.min(...zs),
      ) + 1300;
    this.resolution = Math.max(
      192,
      Math.min(384, Math.ceil(this.size / 9 / 8) * 8),
    );
    const n = this.resolution;
    this.heights = new Float32Array((n + 1) ** 2);
    this.distances = new Float32Array((n + 1) ** 2);
    for (let z = 0; z <= n; z++)
      for (let x = 0; x <= n; x++) {
        const wx = this.minX + (x / n) * this.size,
          wz = this.minZ + (z / n) * this.size;
        let closest = 0,
          distance = Infinity;
        for (let i = 0; i < track.count; i += 6) {
          const p = track.samples[i].position,
            d = (p.x - wx) ** 2 + (p.z - wz) ** 2;
          if (d < distance) {
            distance = d;
            closest = i;
          }
        }
        const road = track.nearest(wx, wz, closest),
          d = Math.sqrt(
            (road.position.x - wx) ** 2 + (road.position.z - wz) ** 2,
          );
        const blend = smooth(
          clamp((d - track.info.width / 2 - 18) / 115, 0, 1),
        );
        const mountain =
            track.info.id === "alpine" || track.info.biome === "alpine",
          coast = track.info.id === "coastal";
        const ridge = Math.abs(terrainNoise(wx * 0.0019, wz * 0.0019) * 2 - 1);
        let height =
          -12 +
          terrainNoise(wx * 0.005, wz * 0.005) * 38 +
          terrainNoise(wx * 0.021, wz * 0.021) * 8 +
          ridge ** 1.6 *
            (mountain ? 270 : track.info.biome === "desert" ? 110 : 38);
        if (track.info.id === "metro")
          height = road.position.y - 2 + terrainNoise(wx * 0.01, wz * 0.01) * 4;
        if (coast && wx > 70)
          height = lerp(height, -26, smooth(clamp((wx - 70) / 160, 0, 1)));
        const shoulder =
          road.position.y +
          Math.sin(road.bank) *
            clamp(road.distance, -track.info.width, track.info.width) -
          0.35;
        this.heights[z * (n + 1) + x] = lerp(shoulder, height, blend);
        this.distances[z * (n + 1) + x] = d;
      }
  }
  sample(data: Float32Array, x: number, z: number) {
    const n = this.resolution,
      gx = clamp(((x - this.minX) / this.size) * n, 0, n - 0.00001),
      gz = clamp(((z - this.minZ) / this.size) * n, 0, n - 0.00001);
    const ix = Math.floor(gx),
      iz = Math.floor(gz),
      i = iz * (n + 1) + ix;
    return lerp(
      lerp(data[i], data[i + 1], gx - ix),
      lerp(data[i + n + 1], data[i + n + 2], gx - ix),
      gz - iz,
    );
  }
  height(x: number, z: number) {
    // Match the rendered cell triangles rather than a bilinear surface which
    // can float above/below them on a steep hill.
    const n = this.resolution,
      gx = clamp(((x - this.minX) / this.size) * n, 0, n - 0.00001),
      gz = clamp(((z - this.minZ) / this.size) * n, 0, n - 0.00001);
    const ix = Math.floor(gx),
      iz = Math.floor(gz),
      fx = gx - ix,
      fz = gz - iz,
      i = iz * (n + 1) + ix;
    const a = this.heights[i],
      b = this.heights[i + n + 1],
      c = this.heights[i + n + 2],
      d = this.heights[i + 1];
    return fx + fz <= 1
      ? a + (b - a) * fz + (d - a) * fx
      : c + (d - c) * (1 - fz) + (b - c) * (1 - fx);
  }
  clearance(x: number, z: number) {
    return this.sample(this.distances, x, z);
  }
  slope(x: number, z: number) {
    return (
      Math.hypot(
        this.height(x + 2, z) - this.height(x - 2, z),
        this.height(x, z + 2) - this.height(x, z - 2),
      ) / 4
    );
  }
  /** LOD tessellation is geometry subdivision, not unsupported hardware patches. */
  geometry(x: number, z: number, size: number, segments: number) {
    const geo = new T.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position,
      colors = new Float32Array(p.count * 3);
    const grass = new T.Color(this.track.info.ground).multiplyScalar(0.78),
      rock = new T.Color(
        this.track.info.biome === "desert" ? 0x996343 : 0x777b73,
      ),
      dry = new T.Color(0x9a936c),
      color = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const wx = x + p.getX(i),
        wz = z + p.getZ(i),
        h = this.height(wx, wz);
      // Slightly overlap chunk edges downward to hide coarse/fine LOD cracks.
      const edge =
        Math.abs(p.getX(i)) > size / 2 - 0.001 ||
        Math.abs(p.getZ(i)) > size / 2 - 0.001;
      p.setY(i, h - (edge ? 0.45 : 0));
      const slope = this.slope(wx, wz);
      color
        .copy(grass)
        .lerp(dry, terrainNoise(wx * 0.03, wz * 0.03) * 0.32)
        .lerp(rock, clamp((slope - 0.35) * 0.8, 0, 0.85));
      if (this.track.info.id === "alpine" || this.track.info.biome === "alpine")
        color.lerp(new T.Color(0xdbe1dc), smooth(clamp((h - 160) / 85, 0, 1)));
      if (this.track.info.biome === "desert")
        color.multiplyScalar(
          0.91 + Math.sin(h * 0.7) * 0.07 + Math.sin(h * 0.18) * 0.08,
        );
      colors.set([color.r, color.g, color.b], i * 3);
    }
    geo.setAttribute("color", new T.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }
  createMesh(stream?: WorldStream) {
    const group = new T.Group();
    group.name = "Heightmap terrain / adaptive tessellation";
    const queue = stream || new WorldStream(group);
    const mat = queue.retain(
      new T.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.97,
      }),
    );
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 terrainWorld;\n" + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nterrainWorld = (modelMatrix * vec4(transformed, 1.)).xyz;",
      );
      shader.fragmentShader =
        "varying vec3 terrainWorld;\n" + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <color_fragment>",
        "#include <color_fragment>\nfloat terrainGrain = sin(terrainWorld.x * 3.1 + sin(terrainWorld.z * 2.3)) * sin(terrainWorld.z * 4.3);\ndiffuseColor.rgb *= .95 + terrainGrain * .08 / (1. + length(vViewPosition) * .025);",
      );
    };
    const chunkSize = this.size / 8;
    for (let z = 0; z < 8; z++)
      for (let x = 0; x < 8; x++) {
        const wx = this.minX + (x + 0.5) * chunkSize,
          wz = this.minZ + (z + 0.5) * chunkSize,
          radius = (chunkSize * Math.SQRT2) / 2;
        queue.add(`terrain:${x}:${z}`, group, wx, wz, radius, () => {
          const lod = new T.LOD();
          lod.userData.terrainLOD = true;
          for (const [segments, distance] of [
            [24, 0],
            [8, 310],
            [4, 700],
          ]) {
            const mesh = new T.Mesh(
              this.geometry(
                wx,
                wz,
                chunkSize,
                Math.round((segments * this.resolution) / 192),
              ),
              mat,
            );
            mesh.receiveShadow = true;
            mesh.castShadow = true;
            lod.addLevel(mesh, distance);
          }
          lod.position.set(wx, 0, wz);
          return lod;
        });
      }
    return group;
  }
}
