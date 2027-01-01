import * as T from "three";
import { ROUTE_IDENTITIES } from "./RouteIdentity";
import { WorldStream } from "./WorldStream";
import { Track } from "./Track";
import { Heightfield } from "./Heightfield";
import { box, material } from "../vehicle/Model";
import { seeded } from "../core/math";

export function label(
  text: string,
  width: number,
  height: number,
  bg = "#e5e4db",
  ink = "#19232a",
) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 9;
  ctx.strokeRect(12, 12, 488, 232);
  ctx.fillStyle = ink;
  ctx.font = `700 ${text.length > 12 ? 36 : 96}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 132, 460);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 4;
  const mesh = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshStandardMaterial({
      map: texture,
      roughness: 0.8,
      side: T.DoubleSide,
    }),
  );
  return mesh;
}

/** Set dressing stays behind the solid guardrails; no invisible obstacles on the road. */
export function createCircuitDetails(
  track: Track,
  field: Heightfield,
  stream?: WorldStream,
) {
  const root = new T.Group();
  root.name = "Circuit landmarks, pits and route furniture";
  const queue = stream || new WorldStream(root);
  const metal = material(0x687378, 0.7, 0.45),
    concrete = material(0x9b9a90, 0, 0.96),
    dark = material(0x292f30, 0.1, 0.8);
  const glazing = material(0x364e59, 0.55, 0.22);
  for (const mat of [metal, concrete, dark, glazing]) queue.retain(mat);
  const rng = seeded(track.info.id.length * 113);
  const place = (t: number, side: number, distance: number, group: T.Group) => {
    const road = track.at(t);
    group.position
      .copy(road.position)
      .addScaledVector(road.normal, side * distance);
    group.rotation.y = Math.atan2(road.tangent.x, road.tangent.z);
    return group;
  };
  const board = (t: number, side: number, text: string, bg?: string) => {
    const sign = place(t, side, track.info.width / 2 + 4.1, new T.Group());
    queue.add(
      `marker:${t}:${side}:${text}`,
      root,
      sign.position.x,
      sign.position.z,
      2,
      () => {
        const object = place(
          t,
          side,
          track.info.width / 2 + 4.1,
          new T.Group(),
        );
        object.name = `Route marker ${text}`;
        object.add(box(0.065, 1.9, 0.065, metal, 0, 0.95, 0));
        const panel = label(text, text.length > 9 ? 3.4 : 1.1, 0.7, bg);
        panel.rotation.y = Math.PI;
        panel.position.y = 1.85;
        object.add(panel);
        return object;
      },
    );
  };
  // Measured distance posts and sector gates, useful references on endurance laps.
  for (let distance = 500; distance < track.length; distance += 500)
    board(
      distance / track.length,
      1,
      `${(distance / 1000).toFixed(1)} km`,
      "#d9e4da",
    );
  let lastCorner = -250;
  for (let i = 0; i < track.count; i += 6) {
    const p = track.samples[i],
      distance = p.t * track.length;
    if (Math.abs(p.curvature) < 0.0025 || distance - lastCorner < 210) continue;
    if (
      Math.abs(track.at(p.t + 20 / track.length).curvature) >
      Math.abs(p.curvature)
    )
      continue;
    lastCorner = distance;
    const side = p.curvature > 0 ? -1 : 1;
    for (const d of [150, 100, 50])
      board(p.t - d / track.length, side, String(d));
    board(p.t, side, p.curvature > 0 ? "❮ ❮" : "❯ ❯", "#e7c264");
  }
  const identity = ROUTE_IDENTITIES[track.info.id];
  identity.sectors.forEach((name, i) =>
    board(i / 3, -1, `S${i + 1} · ${name.toUpperCase()}`, "#d3de9d"),
  );
  let lp = track.at(0.38),
    lx = lp.position.x,
    lz = lp.position.z;
  // Search a clear roadside footprint rather than dropping the landmark when
  // another part of a tightly folded circuit runs past the first candidate.
  placement: for (const t of [0.38, 0.42, 0.46, 0.5, 0.54])
    for (const offset of [23, 38, 53])
      for (const side of [1, -1]) {
        const p = track.at(t),
          distance = side * (track.info.width / 2 + offset),
          x = p.position.x + p.normal.x * distance,
          z = p.position.z + p.normal.z * distance;
        if (field.clearance(x, z) > 19) {
          lp = p;
          lx = x;
          lz = z;
          break placement;
        }
      }
  if (field.clearance(lx, lz) > 14)
    queue.add("signature-landmark", root, lx, lz, 24, () => {
      const g = new T.Group();
      g.name = identity.landmark;
      g.position.set(lx, field.height(lx, lz), lz);
      g.rotation.y = Math.atan2(lp.tangent.x, lp.tangent.z);
      const stone = material(
          track.info.biome === "desert" ? 0xa8734c : 0xbbbaaa,
          0,
          0.9,
        ),
        trim = material(track.info.accent, 0.25, 0.4);
      if (identity.kind === "arch") {
        for (const x of [-7, 7]) {
          g.add(box(3, 12, 4, stone, x, 6, 0));
          for (let y = 1; y < 12; y += 2)
            g.add(box(3.12, 0.14, 4.1, dark, x, y, 0));
        }
        g.add(
          box(17, 2.4, 4, stone, 0, 12.8, 0),
          box(18, 0.4, 4.6, trim, 0, 14.2, 0),
        );
      } else if (identity.kind === "windmill") {
        const body = new T.Mesh(
          new T.CylinderGeometry(2.2, 3.6, 13, 12),
          stone,
        );
        body.position.y = 6.5;
        g.add(body);
        const hub = new T.Group();
        hub.position.set(0, 11, -2.5);
        hub.rotation.z = 0.4;
        for (let i = 0; i < 4; i++) {
          const arm = new T.Group();
          arm.rotation.z = (i * Math.PI) / 2;
          arm.add(
            box(0.45, 9, 0.25, dark, 0, 4.3, 0),
            box(1.3, 5, 0.12, trim, 0.4, 5.5, -0.2),
          );
          hub.add(arm);
        }
        g.add(hub);
      } else {
        const beacon = identity.kind === "beacon";
        const body = new T.Mesh(
          new T.CylinderGeometry(
            beacon ? 1.7 : 2.5,
            beacon ? 2.8 : 3.1,
            18,
            12,
          ),
          stone,
        );
        body.position.y = 9;
        g.add(body);
        for (const y of [5, 10, 15]) {
          const ring = new T.Mesh(
            new T.CylinderGeometry(2.9, 2.9, 0.35, 16),
            trim,
          );
          ring.position.y = y;
          g.add(ring);
        }
        g.add(
          box(6, 0.4, 6, dark, 0, 18, 0),
          box(3.5, 2.6, 3.5, glazing, 0, 19.4, 0),
          box(5, 0.3, 5, trim, 0, 20.9, 0),
        );
      }
      const plaque = label(identity.landmark.toUpperCase(), 7, 1.2);
      plaque.position.set(0, 3, -3);
      plaque.rotation.y = Math.PI;
      g.add(plaque);
      g.traverse((o) => {
        if (o instanceof T.Mesh) o.castShadow = o.receiveShadow = true;
      });
      return g;
    });
  // Small local batches; do not allocate route-wide instance buffers.
  const poleGeo = queue.retain(new T.BoxGeometry(0.11, 0.85, 0.12));
  const reflectorGeo = queue.retain(new T.BoxGeometry(0.12, 0.13, 0.025));
  const reflectorMat = queue.retain(material(0xe3b56b, 0.15, 0.35));
  for (let start = 0; start < track.length; start += 224) {
    const end = Math.min(track.length, start + 224),
      center = track.at((start + end) / 2 / track.length).position;
    queue.add(`delineators:${start}`, root, center.x, center.z, 120, () => {
      const group = new T.Group(),
        count = Math.ceil((end - start) / 28) * 2;
      const poles = new T.InstancedMesh(poleGeo, concrete, count),
        reflectors = new T.InstancedMesh(reflectorGeo, reflectorMat, count);
      const dummy = new T.Object3D();
      let index = 0;
      for (let distance = start; distance < end; distance += 28)
        for (const side of [-1, 1]) {
          const p = track.at(distance / track.length);
          dummy.position
            .copy(p.position)
            .addScaledVector(p.normal, side * (track.info.width / 2 + 2.1));
          dummy.position.y += 0.47;
          dummy.rotation.set(0, Math.atan2(p.tangent.x, p.tangent.z), 0);
          dummy.updateMatrix();
          poles.setMatrixAt(index, dummy.matrix);
          dummy.position.y += 0.22;
          dummy.position.addScaledVector(p.tangent, -0.073);
          dummy.updateMatrix();
          reflectors.setMatrixAt(index++, dummy.matrix);
        }
      poles.count = reflectors.count = index;
      poles.castShadow = true;
      poles.computeBoundingSphere();
      reflectors.computeBoundingSphere();
      group.add(poles, reflectors);
      return group;
    });
  }
  // Real pit-building silhouette: garage doors, glass control room, roof fascia.
  const pitLocation = place(
    0.012,
    -1,
    track.info.width / 2 + 27,
    new T.Group(),
  ).position;
  queue.add("pits", root, pitLocation.x, pitLocation.z, 38, () => {
    const pits = place(0.012, -1, track.info.width / 2 + 27, new T.Group());
    pits.name = "Pit garages and race control";
    pits.add(
      box(12, 4.7, 62, concrete, 0, 2.15, 0),
      box(12.6, 0.32, 63, dark, 0, 4.65, 0),
    );
    for (let door = 0; door < 9; door++) {
      const z = -26 + door * 6.5;
      pits.add(box(0.06, 2.7, 4.9, dark, 6.04, 1.45, z));
      for (let slat = 0; slat < 9; slat++)
        pits.add(box(0.08, 0.035, 4.8, metal, 6.09, 0.3 + slat * 0.28, z));
    }
    pits.add(
      box(8, 2.5, 16, concrete, -1, 5.8, -14),
      box(0.05, 1.45, 14, glazing, 3.03, 5.9, -14),
      box(8.6, 0.22, 16.6, dark, -1, 7.15, -14),
    );
    return pits;
  });
  // Distant landmark clusters sit on the same continuous heightfield as vegetation.
  for (let i = 0; i < (track.length > 4000 ? 22 : 7); i++) {
    const p = track.at(0.1 + rng() * 0.83),
      side = i % 2 ? 1 : -1,
      offset = track.info.width / 2 + 45 + rng() * 100;
    const x = p.position.x + p.normal.x * side * offset,
      z = p.position.z + p.normal.z * side * offset;
    if (field.clearance(x, z) < 38 || field.slope(x, z) > 0.4) continue;
    const yaw = rng() * Math.PI;
    queue.add(`landmark:${i}`, root, x, z, 22, () => {
      const landmark = new T.Group();
      landmark.position.set(x, field.height(x, z), z);
      landmark.rotation.y = yaw;
      if (track.info.biome === "desert") {
        landmark.name = "Layered sandstone outcrop";
        const stone = material(0x986747, 0, 1);
        for (let layer = 0; layer < 7; layer++) {
          const mesh = new T.Mesh(
            new T.CylinderGeometry(
              13 - layer * 0.9,
              14 - layer * 0.9,
              3.1,
              9,
              2,
            ),
            stone,
          );
          mesh.position.y = layer * 2.8 + 1;
          mesh.rotation.y = layer * 0.045;
          mesh.castShadow = mesh.receiveShadow = true;
          landmark.add(mesh);
        }
      } else {
        landmark.name =
          track.info.biome === "alpine"
            ? "Highland timber chalet"
            : "Stone roadside cottage";
        const wall = material(
            track.info.biome === "alpine" ? 0x655246 : 0x8b8c7b,
            0,
            0.92,
          ),
          roof = material(0x3d484a, 0.1, 0.86);
        landmark.add(box(9, 4, 7, wall, 0, 2, 0));
        for (const side of [-1, 1]) {
          const panel = box(5.8, 0.23, 8.2, roof, side * 2.4, 4.7, 0);
          panel.rotation.z = -side * 0.5;
          landmark.add(panel);
        }
        for (const x of [-2.7, 0, 2.7])
          landmark.add(box(1.1, 1.3, 0.06, glazing, x, 2.35, 3.54));
        landmark.add(
          box(1.1, 2.3, 0.08, dark, 0, 1.15, 3.6),
          box(0.8, 2, 0.8, wall, 2, 5, 0),
        );
      }
      return landmark;
    });
  }
  if (track.info.id === "fjordline") {
    const lake = new T.Mesh(
      new T.CircleGeometry(310, 96),
      new T.MeshPhysicalMaterial({
        color: 0x385f70,
        roughness: 0.22,
        metalness: 0.3,
        clearcoat: 1,
      }),
    );
    lake.rotation.x = -Math.PI / 2;
    lake.position.set(-930, -55, 320);
    lake.name = "Highland lake";
    root.add(lake);
  }
  return root;
}
