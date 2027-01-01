import { cockpitLayout } from "./BikeArchitecture";
import * as T from "three";
import type { Build } from "../core/config";
type Materials = {
  silver: T.MeshStandardMaterial;
  black: T.MeshStandardMaterial;
  carbon: T.MeshStandardMaterial;
  caliper: T.MeshStandardMaterial;
  rubber: T.MeshStandardMaterial;
};
export function addMechanicalDetails(
  body: T.Group,
  front: T.Group,
  rear: T.Group,
  build: Build,
  m: Materials,
) {
  const { silver, black, carbon, caliper, rubber } = m;
  const fastener = new T.CylinderGeometry(0.004, 0.004, 0.005, 6);
  const bolt = (
    group: T.Group,
    x: number,
    y: number,
    z: number,
    axis = "x",
  ) => {
    const mesh = new T.Mesh(fastener, silver);
    mesh.position.set(x, y, z);
    if (axis === "x") mesh.rotation.z = Math.PI / 2;
    else if (axis === "z") mesh.rotation.x = Math.PI / 2;
    group.add(mesh);
  };
  const pipe = (
    group: T.Group,
    points: number[][],
    radius: number,
    mat: T.Material,
    name: string,
  ) => {
    const mesh = new T.Mesh(
      new T.TubeGeometry(
        new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))),
        32,
        radius,
        10,
        false,
      ),
      mat,
    );
    mesh.name = name;
    group.add(mesh);
    return mesh;
  };
  // Cast clutch/alternator covers, raised machined lip and perimeter hardware.
  for (const side of [-1, 1]) {
    const r = side > 0 ? 0.104 : 0.084,
      y = side > 0 ? 0.5 : 0.55,
      z = side > 0 ? -0.1 : 0.04;
    const cover = new T.Mesh(
      new T.CylinderGeometry(r * 0.91, r, 0.038, 48),
      carbon,
    );
    cover.rotation.z = Math.PI / 2;
    cover.position.set(side * 0.214, y, z);
    cover.name = side > 0 ? "Cast clutch cover" : "Alternator cover";
    body.add(cover);
    const rim = new T.Mesh(new T.TorusGeometry(r, 0.003, 8, 48), silver);
    rim.rotation.y = Math.PI / 2;
    rim.position.copy(cover.position);
    rim.position.x += side * 0.021;
    body.add(rim);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      bolt(
        body,
        side * 0.239,
        y + Math.cos(a) * r * 0.87,
        z + Math.sin(a) * r * 0.87,
      );
    }
    for (let rib = 0; rib < 3; rib++)
      pipe(
        body,
        [
          [side * 0.237, y - 0.035 + rib * 0.025, z - 0.048],
          [side * 0.24, y - 0.035 + rib * 0.025, z + 0.048],
        ],
        0.0025,
        black,
        "Cast engine cover rib",
      );
    // Sculpted radial-mounted caliper with piston bosses and bleed nipple.
    const c = new T.Mesh(new T.BoxGeometry(0.032, 0.105, 0.05), caliper);
    c.position.set(side * 0.103, 0.36, 0.624);
    c.rotation.x = -0.35;
    c.name = "Radial four-piston front caliper";
    front.add(c);
    for (const offset of [-0.026, 0.026]) {
      const piston = new T.Mesh(
        new T.CylinderGeometry(0.019, 0.019, 0.014, 20),
        caliper,
      );
      piston.rotation.z = Math.PI / 2;
      piston.position.set(side * 0.122, 0.36 + offset, 0.622);
      front.add(piston);
      bolt(front, side * 0.133, 0.36 + offset, 0.622);
    }
    // Fork clamps, dust seals and axle pinch bolts.
    for (const y of [0.64, 0.94, 1.07]) {
      const z = 0.74 - (y - 0.335) * 0.38;
      const collar = new T.Mesh(
        new T.CylinderGeometry(0.031, 0.031, 0.024, 24),
        y === 0.64 ? black : silver,
      );
      collar.position.set(side * 0.13, y, z);
      collar.rotation.x = -0.36;
      front.add(collar);
      bolt(front, side * 0.16, y, z);
    }
    // Rearsets with heel plates, knurled pegs and linkage.
    const heel = new T.Mesh(new T.BoxGeometry(0.007, 0.089, 0.105), silver);
    heel.position.set(side * 0.235, 0.57, -0.3);
    heel.rotation.x = -0.3;
    body.add(heel);
    for (let i = 0; i < 5; i++) bolt(body, side * 0.24, 0.55 + i * 0.01, -0.29);
    pipe(
      body,
      [
        [side * 0.23, 0.53, -0.24],
        [side * 0.33, 0.53, -0.24],
      ],
      0.012,
      silver,
      "Knurled rearset footpeg",
    );
    // Lever pivots, curved brake/clutch blades and switchgear, steer with bars.
    const layout = cockpitLayout(build.bike),
      x = side * layout.gripX,
      barY = layout.gripY,
      barZ = layout.gripZ;
    const switchgear = new T.Mesh(new T.BoxGeometry(0.035, 0.04, 0.039), black);
    switchgear.position.set(x - side * 0.055, barY, barZ);
    front.add(switchgear);
    pipe(
      front,
      [
        [x - side * 0.09, barY, barZ + 0.01],
        [x - side * 0.025, barY - 0.006, barZ + 0.065],
        [x + side * 0.035, barY - 0.015, barZ + 0.06],
      ],
      0.006,
      silver,
      side > 0 ? "Front brake lever" : "Clutch lever",
    );
    bolt(front, x - side * 0.09, barY + 0.017, barZ + 0.01, "y");
  }
  const reservoir = new T.Mesh(
    new T.CylinderGeometry(0.024, 0.021, 0.036, 24),
    black,
  );
  const layout = cockpitLayout(build.bike);
  reservoir.position.set(0.19, layout.gripY + 0.04, layout.gripZ + 0.01);
  front.add(reservoir);
  // Dark radiator core in a metal surround with fine horizontal fins.
  const radiator = new T.Group();
  radiator.name = "Radiator core and coolant hoses";
  radiator.position.set(0, 0.61, 0.365);
  radiator.rotation.x = 0.15;
  const surround = new T.Mesh(new T.BoxGeometry(0.33, 0.25, 0.035), black);
  radiator.add(surround);
  for (let i = 0; i < 22; i++) {
    const fin = new T.Mesh(new T.BoxGeometry(0.3, 0.003, 0.005), silver);
    fin.position.set(0, -0.112 + i * 0.0105, 0.021);
    radiator.add(fin);
  }
  body.add(radiator);
  pipe(
    body,
    [
      [0.14, 0.7, 0.38],
      [0.18, 0.67, 0.28],
      [0.17, 0.52, 0.13],
    ],
    0.013,
    rubber,
    "Coolant hose",
  );
  // A toothed sprocket is mounted to the rotating rear wheel, not the frame.
  const teeth = new T.Shape(),
    count = 42;
  for (let i = 0; i < count * 4; i++) {
    const a = (i / (count * 4)) * Math.PI * 2,
      r = i % 4 === 1 || i % 4 === 2 ? 0.108 : 0.101;
    if (i === 0) teeth.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else teeth.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  teeth.closePath();
  const center = new T.Path();
  center.absarc(0, 0, 0.035, 0, Math.PI * 2, true);
  teeth.holes.push(center);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2,
      hole = new T.Path();
    hole.absarc(
      Math.cos(a) * 0.068,
      Math.sin(a) * 0.068,
      0.017,
      0,
      Math.PI * 2,
      true,
    );
    teeth.holes.push(hole);
  }
  const sprocket = new T.Mesh(
    new T.ExtrudeGeometry(teeth, {
      depth: 0.005,
      bevelEnabled: false,
      curveSegments: 20,
    }),
    silver,
  );
  sprocket.rotation.y = -Math.PI / 2;
  sprocket.position.x = -0.15;
  sprocket.name = "Toothed rear sprocket";
  rear.add(sprocket);
  // Closed drive-chain path with individual steel plates and rollers.
  const a = new T.Vector2(-0.71, 0.335),
    b = new T.Vector2(-0.19, 0.53),
    delta = b.clone().sub(a),
    angle = Math.atan2(delta.y, delta.x),
    alpha = Math.acos((0.105 - 0.047) / delta.length());
  const points: T.Vector3[] = [];
  for (const [center, r, from, to] of [
    [a, 0.105, angle + alpha, angle + 2 * Math.PI - alpha],
    [b, 0.047, angle - alpha, angle + alpha],
  ] as const) {
    for (let i = 0; i <= 32; i++) {
      const t = from + ((to - from) * i) / 32;
      points.push(
        new T.Vector3(
          -0.156,
          center.y + Math.sin(t) * r,
          center.x + Math.cos(t) * r,
        ),
      );
    }
  }
  // Linear segments around sprockets avoid Catmull-Rom overshoot at tangents.
  const path = new T.CurvePath<T.Vector3>();
  for (let i = 0; i < points.length; i++)
    path.add(new T.LineCurve3(points[i], points[(i + 1) % points.length]));
  const links = Math.ceil(path.getLength() / 0.016),
    plate = new T.InstancedMesh(
      new T.BoxGeometry(0.004, 0.008, 0.014),
      silver,
      links,
    ),
    roller = new T.InstancedMesh(
      new T.CylinderGeometry(0.0034, 0.0034, 0.013, 8),
      black,
      links,
    );
  plate.name = "Steel drive-chain link plates";
  roller.name = "Drive-chain rollers";
  const dummy = new T.Object3D(),
    axis = new T.Vector3(0, 0, 1);
  for (let i = 0; i < links; i++) {
    dummy.position.copy(path.getPoint(i / links));
    dummy.quaternion.setFromUnitVectors(axis, path.getTangent(i / links));
    dummy.updateMatrix();
    plate.setMatrixAt(i, dummy.matrix);
    dummy.rotation.set(0, 0, Math.PI / 2);
    dummy.updateMatrix();
    roller.setMatrixAt(i, dummy.matrix);
  }
  body.add(plate, roller);
}
