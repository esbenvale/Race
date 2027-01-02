import * as T from "three";
import { createScenicRoutes } from "./ScenicRoutes";
import { scenicWater } from "./ScenicWater";
import { urbanSurface } from "./UrbanMaterials";
import { guardrailGeometry, roadEdgeSpan } from "./RoadDetail";
import {
  asphaltMaterial,
  groundMaterial,
  groundSurface,
} from "./PhotoMaterials";
import { WorldStream } from "./WorldStream";
import { Track } from "./Track";
import { Heightfield } from "./Heightfield";
import { createUrbanGeometry } from "./UrbanGeometry";
import { RouteEvents } from "./RouteEvents";
import { createRouteEventModels } from "./RouteEventModels";
import { createCircuitDetails } from "./CircuitDetails";
import { createScattering } from "./Scattering";
import { box, material, cylinder } from "../vehicle/Model";
const dummy = new T.Object3D();
function instances(
  geo: T.BufferGeometry,
  mat: T.Material,
  transforms: { p: T.Vector3; s: T.Vector3; r?: number; q?: T.Quaternion }[],
  group: T.Group,
  stream: WorldStream,
) {
  stream.retain(geo);
  stream.retain(mat);
  const tiles = new Map<string, typeof transforms>();
  for (const t of transforms) {
    const key = `${Math.floor(t.p.x / 120)}:${Math.floor(t.p.z / 120)}`;
    if (!tiles.has(key)) tiles.set(key, []);
    tiles.get(key)!.push(t);
  }
  for (const [key, list] of tiles) {
    const [tx, tz] = key.split(":").map(Number);
    stream.add(
      `furniture:${geo.uuid}:${mat.uuid}:${key}`,
      group,
      (tx + 0.5) * 120,
      (tz + 0.5) * 120,
      90,
      () => {
        const mesh = new T.InstancedMesh(geo, mat, list.length);
        list.forEach((t, i) => {
          dummy.position.copy(t.p);
          dummy.scale.copy(t.s);
          dummy.rotation.set(0, t.r || 0, 0);
          if (t.q) dummy.quaternion.copy(t.q);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
        });
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.computeBoundingSphere();
        return mesh;
      },
    );
  }
}
function ribbon(
  track: Track,
  inner: number,
  outer: number,
  mat: T.Material,
  raise = 0,
  start = 0,
  end = track.count,
) {
  if (inner > outer) [inner, outer] = [outer, inner];
  const v: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = start; i <= end; i++) {
    const p = track.samples[i % track.count];
    for (const side of [inner, outer]) {
      v.push(
        p.position.x + p.normal.x * side,
        p.position.y + Math.sin(p.bank) * side + raise,
        p.position.z + p.normal.z * side,
      );
      uv.push(side / 3, ((i / track.count) * track.length) / 3);
    }
  }
  for (let i = 0; i < end - start; i++) {
    const a = i * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(v, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, mat);
  m.receiveShadow = true;
  return m;
}
export function createTrackEnvironment(track: Track, events?: RouteEvents) {
  const group = new T.Group(),
    night = track.info.id === "metro",
    coast = track.info.id === "coastal";
  const stream = new WorldStream(group);
  let groundMat: T.MeshStandardMaterial | undefined,
    gravel: T.MeshStandardMaterial | undefined;
  const heightfield = new Heightfield(track);
  group.userData.heightfield = heightfield;
  group.add(
    heightfield.createMesh(stream),
    createScattering(heightfield, stream),
    createCircuitDetails(track, heightfield, stream),
    createScenicRoutes(track, heightfield, stream),
  );
  if (events) {
    const props = createRouteEventModels(events, stream);
    group.add(props);
    group.userData.updateEvents = props.userData.update;
  }
  const roadSurface = asphaltMaterial(
      stream,
      night,
      track.length,
      track.info.width,
    ),
    asphalt = roadSurface.material;
  group.userData.setWet = roadSurface.setWet;
  group.userData.setWater = roadSurface.setWater;
  // Gravel drainage strips between painted edges and barriers.
  const white = material(0xe7e6d8, 0.02, 0.8),
    red = material(0xc85c48, 0.05, 0.6),
    rail = material(0x9ca6a4, 0.6, 0.48),
    dark = material(0x303c39, 0.5, 0.6);
  let sidewalk: T.MeshStandardMaterial | undefined;
  for (const mat of [asphalt, white, red, rail, dark]) stream.retain(mat);
  // Continuous gameplay/height data is cheap and always resident. Road render
  // geometry is generated in short local sections, just like the scenery.
  for (let start = 0; start < track.count; start += 96) {
    const end = Math.min(track.count, start + 96),
      center = track.samples[Math.floor((start + end) / 2)].position;
    let radius = 0;
    for (let i = start; i <= end; i++)
      radius = Math.max(
        radius,
        center.distanceTo(track.samples[i % track.count].position),
      );
    stream.add(`road:${start}`, group, center.x, center.z, radius, () => {
      groundMat ??= groundMaterial(
        stream,
        groundSurface(track.info.id, track.info.biome),
      );
      gravel ??= groundMaterial(stream, "gravel");
      const section = new T.Group(),
        edge = track.info.width / 2;
      const strip = (
        inner: number,
        outer: number,
        mat: T.Material,
        raise: number,
      ) => section.add(ribbon(track, inner, outer, mat, raise, start, end));
      strip(-edge - 4, edge + 4, groundMat, -0.08);
      strip(-edge, edge, asphalt, 0.015);
      const road = section.children[section.children.length - 1];
      road.userData.wetReflector = true;
      road.name = "PBR asphalt section";
      for (const side of [-1, 1]) {
        strip(side * (edge + 0.8), side * (edge + 2.3), gravel, -0.018);
        strip(side * (edge - 0.13), side * (edge - 0.29), white, 0.026);
        if (night) {
          sidewalk ??= urbanSurface(stream, "paving");
          strip(side * (edge + 3.5), side * (edge + 9.5), sidewalk, 0.13);
        }
      }
      return section;
    });
  }
  const curbsA: Parameters<typeof instances>[2] = [],
    curbsB: Parameters<typeof instances>[2] = [],
    rails: Parameters<typeof instances>[2] = [],
    posts: Parameters<typeof instances>[2] = [],
    bolts: Parameters<typeof instances>[2] = [],
    reflectors: Parameters<typeof instances>[2] = [],
    spectators: Parameters<typeof instances>[2] = [];
  for (let i = 0; i < track.count; i += 3) {
    const p = track.samples[i],
      yaw = Math.atan2(p.tangent.x, p.tangent.z),
      next = track.samples[(i + 3) % track.count];
    for (const s of [-1, 1]) {
      const edge = track.info.width / 2;
      if (Math.abs(p.curvature) > 0.003) {
        const span = roadEdgeSpan(p, next, s * (edge + 0.5), 0.035, true);
        (Math.floor(i / 6) % 2 ? curbsA : curbsB).push({
          p: span.p,
          q: span.q,
          s: new T.Vector3(1, 0.09, span.length * 1.015),
        });
      }
      const beam = roadEdgeSpan(p, next, s * (edge + 3), 0.8);
      rails.push({
        p: beam.p,
        q: beam.q,
        s: new T.Vector3(0.15, 0.6, beam.length * 1.015),
      });
      if (i % 9 === 0) {
        for (const y of [0.66, 0.94])
          bolts.push({
            p: p.position
              .clone()
              .addScaledVector(p.normal, s * (edge + 2.92))
              .add(
                new T.Vector3(0, y + Math.sin(p.bank) * s * (edge + 2.92), 0),
              ),
            s: new T.Vector3(0.045, 0.055, 0.055),
            r: yaw,
          });
        reflectors.push({
          p: p.position
            .clone()
            .addScaledVector(p.normal, s * (edge + 2.89))
            .add(
              new T.Vector3(0, 0.8 + Math.sin(p.bank) * s * (edge + 2.89), 0),
            ),
          s: new T.Vector3(0.035, 0.11, 0.19),
          r: yaw,
        });
        posts.push({
          p: p.position
            .clone()
            .addScaledVector(p.normal, s * (edge + 3))
            .add(new T.Vector3(0, 0.5 + Math.sin(p.bank) * s * (edge + 3), 0)),
          s: new T.Vector3(0.13, 1.5, 0.14),
          r: yaw,
        });
      }
    }
  }
  instances(new T.BoxGeometry(), white, curbsA, group, stream);
  instances(new T.BoxGeometry(), red, curbsB, group, stream);
  instances(guardrailGeometry(), rail, rails, group, stream);
  instances(new T.BoxGeometry(), dark, bolts, group, stream);
  const reflectorMaterial = new T.MeshStandardMaterial({
    color: 0xf3ad3e,
    roughness: 0.3,
    metalness: 0.12,
    emissive: 0xc16813,
    emissiveIntensity: 0.12,
  });
  instances(new T.BoxGeometry(), reflectorMaterial, reflectors, group, stream);
  instances(new T.BoxGeometry(), dark, posts, group, stream);
  const standMat = material(0x9aa4a1, 0.3, 0.65),
    seatMat = material(0x536960, 0.1, 0.65);
  for (let s = 0; s < (night ? 0 : 4); s++) {
    const p = track.at(0.025 + s * 0.019),
      stand = new T.Group();
    stand.position
      .copy(p.position)
      .addScaledVector(p.normal, -(track.info.width / 2 + 13));
    stand.rotation.y = Math.atan2(p.tangent.x, p.tangent.z);
    stream.retain(standMat);
    stream.retain(dark);
    stream.add(
      `grandstand:${s}`,
      group,
      stand.position.x,
      stand.position.z,
      25,
      () => {
        const structure = new T.Group();
        structure.position.copy(stand.position);
        structure.rotation.copy(stand.rotation);
        for (let row = 0; row < 6; row++)
          structure.add(
            box(1.8, 0.45, 22, standMat, -row * 1.3, row * 0.65, 0),
          );
        structure.add(
          box(11, 0.2, 24, material(0xd2d2be, 0.35, 0.55), -3.2, 5.9, 0),
        );
        for (const z of [-10, 10])
          structure.add(box(0.15, 6, 0.15, dark, -7, 3, z));
        return structure;
      },
    );
    for (let i = 0; i < 90; i++) {
      const row = i % 6,
        z = (Math.floor(i / 6) - 7) * 1.35;
      const local = new T.Vector3(-row * 1.3, row * 0.65 + 0.75, z)
        .applyAxisAngle(new T.Vector3(0, 1, 0), stand.rotation.y)
        .add(stand.position);
      spectators.push({ p: local, s: new T.Vector3(0.35, 0.75, 0.35) });
    }
  }
  instances(
    new T.CapsuleGeometry(0.3, 0.5, 3, 5),
    seatMat,
    spectators,
    group,
    stream,
  );
  // Start / finish gantry, grid boxes, pit structures.
  const start = track.at(0),
    gantry = new T.Group();
  gantry.position.copy(start.position);
  gantry.rotation.y = Math.atan2(start.tangent.x, start.tangent.z);
  for (const s of [-1, 1])
    gantry.add(box(0.6, 8, 0.6, rail, s * (track.info.width / 2 + 1), 4, 0));
  gantry.add(box(track.info.width + 3, 1.5, 0.7, dark, 0, 7.5, 0));
  const banner = document.createElement("canvas");
  banner.width = 1024;
  banner.height = 128;
  const bc = banner.getContext("2d")!;
  bc.fillStyle = "#18231e";
  bc.fillRect(0, 0, 1024, 128);
  bc.fillStyle = "#c1f663";
  bc.font = "italic 900 78px sans-serif";
  bc.textAlign = "center";
  bc.fillText("R A C E   /   MOTORSPORT", 512, 91);
  const bt = new T.CanvasTexture(banner);
  bt.colorSpace = T.SRGBColorSpace;
  const bm = new T.MeshBasicMaterial({ map: bt, side: T.DoubleSide });
  const ban = new T.Mesh(new T.PlaneGeometry(track.info.width + 2, 1.4), bm);
  ban.position.set(0, 7.5, -0.37);
  ban.rotation.y = Math.PI;
  gantry.add(ban);
  for (let row = 0; row < 2; row++)
    for (let col = 0; col < 24; col++)
      gantry.add(
        box(
          track.info.width / 24,
          0.02,
          0.45,
          (row + col) % 2 ? dark : white,
          -track.info.width / 2 + ((col + 0.5) * track.info.width) / 24,
          0.04,
          row * 0.45,
        ),
      );
  for (let i = 0; i < 8; i++) {
    const z = -5 - i * 5,
      x = (i % 2 ? 1 : -1) * 2.8;
    gantry.add(box(1.6, 0.018, 0.1, white, x, 0.04, z));
    gantry.add(box(0.08, 0.018, 2.7, white, x - 0.8, 0.04, z - 1.3));
  }
  group.add(gantry);
  for (let i = 0; i < 9; i++) {
    const p = track.at(0.1 + i * 0.1);
    const sign = new T.Group();
    sign.position
      .copy(p.position)
      .addScaledVector(p.normal, track.info.width / 2 + 3);
    sign.rotation.y = Math.atan2(p.tangent.x, p.tangent.z);
    sign.add(box(0.12, 2, 0.12, rail, 0, 1, 0));
    const plate = box(1.3, 0.65, 0.08, white, 0, 2, 0);
    sign.add(plate);
    group.add(sign);
  }
  if (coast) {
    const surface = scenicWater("ocean");
    const water = new T.Mesh(new T.PlaneGeometry(2200, 4000), surface.material);
    water.name = "Atlantic rippled water";
    group.userData.updateWater = surface.update;
    water.rotation.x = -Math.PI / 2;
    water.position.set(1200, -18, 0);
    group.add(water);
  }
  if (track.info.id === "fjordline") {
    const surface = scenicWater("lake");
    const lake = new T.Mesh(new T.CircleGeometry(310, 96), surface.material);
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(-930, -55, 320);
    lake.name = "Highland rippled lake";
    group.add(lake);
    group.userData.updateWater = surface.update;
  }
  if (night) {
    const city = createUrbanGeometry(track, heightfield, stream);
    group.add(city);
    group.userData.updateLighting = city.userData.updateLighting;
    group.userData.city = city;
    const start = track.at(0);
    city.userData.updateLighting(start.position.x, start.position.z);
  }
  return group;
}
export function createGarage() {
  const group = new T.Group(),
    floor = material(0x242b29, 0.36, 0.42),
    dark = material(0x131b18, 0.15, 0.65),
    metal = material(0x444f48, 0.6, 0.4),
    lime = new T.MeshStandardMaterial({
      color: 0xb7ee63,
      emissive: 0xa8f052,
      emissiveIntensity: 2,
    });
  group.add(box(80, 0.1, 80, floor, 0, -0.07, 0));
  // Recessed circular presentation pad.
  const pad = new T.Mesh(
    new T.CylinderGeometry(2.05, 2.12, 0.1, 96),
    material(0x1a2420, 0.45, 0.42),
  );
  pad.position.y = -0.025;
  pad.receiveShadow = true;
  group.add(pad);
  const ring = new T.Mesh(new T.TorusGeometry(2.09, 0.008, 6, 128), lime);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  group.add(ring);
  for (let i = -12; i <= 12; i++) {
    group.add(box(0.012, 0.002, 40, metal, i * 2, -0.009, 0));
    group.add(box(40, 0.002, 0.012, metal, 0, -0.009, i * 2));
  }
  const wall = box(30, 12, 0.3, dark, 0, 5, -5.5);
  group.add(wall);
  for (let i = -12; i <= 12; i++) {
    group.add(box(0.035, 9, 0.12, metal, i * 0.75, 4.5, -5.28));
  }
  group.add(box(12, 0.028, 0.1, lime, 0, 2.3, -5.1));
  for (const side of [-1, 1]) {
    group.add(box(0.3, 8, 12, dark, side * 7, 4, 0));
    group.add(box(0.08, 0.05, 8, lime, side * 6.8, 3.8, 0));
  }
  // Workshop cabinetry and tire rack remain part of the 3D space.
  for (let i = 0; i < 4; i++) {
    group.add(box(1.2, 1.2, 0.7, metal, -4 + i * 1.25, 0.6, -4.9));
    for (let j = 0; j < 4; j++)
      group.add(
        box(1.1, 0.015, 0.02, dark, -4 + i * 1.25, 0.2 + j * 0.25, -4.53),
      );
    group.add(box(1.26, 0.04, 0.8, dark, -4 + i * 1.25, 1.23, -4.9));
  }
  const rubber = material(0x0c100e, 0, 0.9);
  for (let i = 0; i < 4; i++) {
    const t = new T.Mesh(new T.TorusGeometry(0.3, 0.1, 12, 24), rubber);
    t.rotation.x = Math.PI / 2;
    t.position.set(4, 0.12 + i * 0.2, -4.2);
    group.add(t);
  }
  for (let i = 0; i < 3; i++)
    group.add(
      cylinder(
        0.022,
        0.022,
        4,
        metal,
        new T.Vector3(3 + i * 0.4, 0, -5),
        new T.Vector3(3 + i * 0.4, 4, -5),
      ),
    );
  return group;
}
export function disposeGroup(g: T.Group) {
  if (g.userData.stream instanceof WorldStream) {
    g.userData.stream.dispose();
    return;
  }
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  g.traverse((o) => {
    if (o instanceof T.Mesh) {
      geometries.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        materials.add(m);
        for (const value of Object.values(m))
          if (value instanceof T.Texture) textures.add(value);
      }
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
  geometries.forEach((x) => x.dispose());
  materials.forEach((x) => x.dispose());
  textures.forEach((x) => x.dispose());
  g.clear();
}
