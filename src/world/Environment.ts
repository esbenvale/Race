import * as T from "three";
import { Track } from "./Track";
import { seeded } from "../core/math";
import { box, material, cylinder } from "../vehicle/Model";
const dummy = new T.Object3D();
function instances(
  geo: T.BufferGeometry,
  mat: T.Material,
  transforms: { p: T.Vector3; s: T.Vector3; r?: number }[],
  group: T.Group,
) {
  const mesh = new T.InstancedMesh(geo, mat, transforms.length);
  transforms.forEach((t, i) => {
    dummy.position.copy(t.p);
    dummy.scale.copy(t.s);
    dummy.rotation.set(0, t.r || 0, 0);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  group.add(mesh);
  return mesh;
}
function roadTexture() {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(256, 256),
    rng = seeded(8);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 65 + rng() * 24;
    img.data[i] = v;
    img.data[i + 1] = v + 2;
    img.data[i + 2] = v + 3;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function ribbon(
  track: Track,
  inner: number,
  outer: number,
  mat: T.Material,
  raise = 0,
) {
  const v: number[] = [],
    uv: number[] = [],
    idx: number[] = [];
  for (let i = 0; i <= track.count; i++) {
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
  for (let i = 0; i < track.count; i++) {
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
export function createTrackEnvironment(track: Track) {
  const group = new T.Group(),
    rng = seeded(112),
    night = track.info.id === "metro",
    coast = track.info.id === "coastal",
    mountain = track.info.id === "alpine";
  const groundMat = material(track.info.ground, 0, 0.95);
  const ground = new T.Mesh(new T.PlaneGeometry(5000, 5000), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -43;
  ground.receiveShadow = true;
  group.add(ground);
  // Road bed follows terrain instead of floating above a flat plane.
  group.add(ribbon(track, -90, 90, groundMat, -0.2));
  const asphalt = new T.MeshStandardMaterial({
    map: roadTexture(),
    roughness: 0.96,
    metalness: 0.03,
  });
  group.add(
    ribbon(track, -track.info.width / 2, track.info.width / 2, asphalt, 0.015),
  );
  const white = material(0xe7e6d8, 0.02, 0.8),
    red = material(0xc85c48, 0.05, 0.6),
    rail = material(0x9ca6a4, 0.6, 0.48),
    dark = material(0x303c39, 0.5, 0.6);
  for (const s of [-1, 1]) {
    const edge = track.info.width / 2;
    group.add(
      ribbon(track, s * (edge - 0.13), s * (edge - 0.29), white, 0.026),
    );
  }
  const curbsA: Parameters<typeof instances>[2] = [],
    curbsB: Parameters<typeof instances>[2] = [],
    rails: Parameters<typeof instances>[2] = [],
    posts: Parameters<typeof instances>[2] = [],
    trunks: Parameters<typeof instances>[2] = [],
    crowns: Parameters<typeof instances>[2] = [],
    spectators: Parameters<typeof instances>[2] = [];
  for (let i = 0; i < track.count; i += 3) {
    const p = track.samples[i],
      yaw = Math.atan2(p.tangent.x, p.tangent.z),
      next = track.samples[(i + 3) % track.count],
      len = p.position.distanceTo(next.position);
    for (const s of [-1, 1]) {
      const edge = track.info.width / 2;
      if (Math.abs(p.curvature) > 0.003)
        (Math.floor(i / 6) % 2 ? curbsA : curbsB).push({
          p: p.position
            .clone()
            .addScaledVector(p.normal, s * (edge + 0.5))
            .add(new T.Vector3(0, 0.035, 0)),
          s: new T.Vector3(1, 0.09, len * 1.05),
          r: yaw,
        });
      rails.push({
        p: p.position
          .clone()
          .addScaledVector(p.normal, s * (edge + 3))
          .add(new T.Vector3(0, 0.8, 0)),
        s: new T.Vector3(0.15, 0.6, len * 1.05),
        r: yaw,
      });
      if (i % 9 === 0)
        posts.push({
          p: p.position
            .clone()
            .addScaledVector(p.normal, s * (edge + 3))
            .add(new T.Vector3(0, 0.5, 0)),
          s: new T.Vector3(0.13, 1.5, 0.14),
          r: yaw,
        });
    }
  }
  instances(new T.BoxGeometry(), white, curbsA, group);
  instances(new T.BoxGeometry(), red, curbsB, group);
  instances(new T.BoxGeometry(), rail, rails, group);
  instances(new T.BoxGeometry(), dark, posts, group);
  // Seeded woodland and individually varied silhouettes, instanced in four batches.
  for (let i = 0; i < 580; i++) {
    const p = track.at(rng()),
      side = rng() > 0.5 ? 1 : -1,
      dist = 18 + rng() * 115,
      x = p.position.x + p.normal.x * dist * side,
      z = p.position.z + p.normal.z * dist * side;
    const near = track.nearest(x, z);
    if (Math.abs(near.distance) < track.info.width / 2 + 9 || (coast && x > 80))
      continue;
    const y = dist < 80 ? p.position.y - 0.4 : -12;
    const h = 4 + rng() * 9;
    trunks.push({
      p: new T.Vector3(x, y + h * 0.3, z),
      s: new T.Vector3(0.25, h * 0.6, 0.25),
    });
    crowns.push({
      p: new T.Vector3(x, y + h * 0.75, z),
      s: new T.Vector3(h * 0.45, h, h * 0.45),
      r: rng() * 6,
    });
  }
  if (!night) {
    instances(
      new T.CylinderGeometry(1, 1, 1, 5),
      material(0x574d3d, 0, 0.9),
      trunks,
      group,
    );
    instances(
      new T.ConeGeometry(1, 1, 7),
      material(mountain ? 0x405c50 : 0x4c6748, 0, 0.92),
      crowns,
      group,
    );
  }
  const standMat = material(0x9aa4a1, 0.3, 0.65),
    seatMat = material(0x536960, 0.1, 0.65);
  for (let s = 0; s < 4; s++) {
    const p = track.at(0.025 + s * 0.019),
      stand = new T.Group();
    stand.position
      .copy(p.position)
      .addScaledVector(p.normal, -(track.info.width / 2 + 13));
    stand.rotation.y = Math.atan2(p.tangent.x, p.tangent.z);
    for (let row = 0; row < 6; row++)
      stand.add(box(1.8, 0.45, 22, standMat, -row * 1.3, row * 0.65, 0));
    stand.add(box(11, 0.2, 24, material(0xd2d2be, 0.35, 0.55), -3.2, 5.9, 0));
    for (const z of [-10, 10]) stand.add(box(0.15, 6, 0.15, dark, -7, 3, z));
    for (let i = 0; i < 90; i++) {
      const row = i % 6,
        z = (Math.floor(i / 6) - 7) * 1.35;
      const local = new T.Vector3(-row * 1.3, row * 0.65 + 0.75, z)
        .applyAxisAngle(new T.Vector3(0, 1, 0), stand.rotation.y)
        .add(stand.position);
      spectators.push({ p: local, s: new T.Vector3(0.35, 0.75, 0.35) });
    }
    group.add(stand);
  }
  instances(new T.CapsuleGeometry(0.3, 0.5, 3, 5), seatMat, spectators, group);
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
    const water = new T.Mesh(
      new T.PlaneGeometry(2200, 4000),
      new T.MeshPhysicalMaterial({
        color: 0x397d8a,
        metalness: 0.45,
        roughness: 0.2,
        clearcoat: 1,
      }),
    );
    water.rotation.x = -Math.PI / 2;
    water.position.set(1200, -18, 0);
    group.add(water);
  }
  if (night) {
    for (let i = 0; i < 100; i++) {
      const p = track.at(rng()),
        side = rng() > 0.5 ? 1 : -1;
      const h = 12 + rng() * 70;
      const b = box(
        12 + rng() * 15,
        h,
        12 + rng() * 18,
        material(
          new T.Color().setHSL(0.55, 0.09, 0.18 + rng() * 0.1),
          0.3,
          0.7,
        ),
        p.position.x + p.normal.x * side * (35 + rng() * 130),
        p.position.y + h / 2 - 1,
        p.position.z + p.normal.z * side * (35 + rng() * 130),
      );
      group.add(b);
      const stripe = box(
        0.2,
        h * 0.8,
        0.15,
        new T.MeshStandardMaterial({
          color: 0xff9980,
          emissive: 0xff7766,
          emissiveIntensity: 2,
        }),
        b.position.x + 6,
        b.position.y,
        b.position.z - 8,
      );
      group.add(stripe);
    }
  }
  // Distant low-poly ridge LODs.
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2,
      h = 80 + rng() * 220;
    const lod = new T.LOD(),
      mat = material(mountain ? 0x84918d : 0x87917e, 0, 1);
    for (const [detail, dist] of [
      [10, 0],
      [5, 800],
    ]) {
      const ridge = new T.Mesh(
        new T.ConeGeometry(150 + rng() * 100, h, detail),
        mat,
      );
      lod.addLevel(ridge, dist);
    }
    lod.position.set(Math.sin(a) * 1100, h / 2 - 50, Math.cos(a) * 1100);
    group.add(lod);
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
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  g.traverse((o) => {
    if (o instanceof T.Mesh) {
      geometries.add(o.geometry);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        materials.add(m);
        if (m.map) textures.add(m.map);
      }
      if (o instanceof T.InstancedMesh) o.dispose();
    }
  });
  geometries.forEach((x) => x.dispose());
  materials.forEach((x) => x.dispose());
  textures.forEach((x) => x.dispose());
  g.clear();
}
