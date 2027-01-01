import * as T from "three";
/** Tire carcass around the wheel axle (X). Cross-section follows a rounded
 * tread crown, sidewall and bead rather than a circular doughnut. */
export function tireCarcass(front: boolean, rearWidth = 0.092) {
  const width = front ? 0.064 : rearWidth;
  const profile = [
    [-0.82, 0.213],
    [-0.99, 0.238],
    [-1, 0.266],
    [-0.84, 0.297],
    [-0.48, 0.319],
    [0, 0.326],
    [0.48, 0.319],
    [0.84, 0.297],
    [1, 0.266],
    [0.99, 0.238],
    [0.82, 0.213],
  ];
  const curve = new T.SplineCurve(
    profile.map(([x, r]) => new T.Vector2(r, x * width)),
  );
  const geo = new T.LatheGeometry(curve.getPoints(36), 96);
  geo.rotateZ(-Math.PI / 2);
  return geo;
}
/** Actual through-drilled swept rotor, including thickness and hole walls. */
export function brakeRotor(front: boolean) {
  const outer = front ? 0.154 : 0.124,
    inner = front ? 0.104 : 0.082;
  const shape = new T.Shape();
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    if (i === 0) shape.moveTo(Math.cos(a) * outer, Math.sin(a) * outer);
    else shape.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
  }
  const center = new T.Path();
  for (let i = 0; i <= 64; i++) {
    const a = (-i / 64) * Math.PI * 2;
    if (i === 0) center.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
    else center.lineTo(Math.cos(a) * inner, Math.sin(a) * inner);
  }
  shape.holes.push(center);
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 + row * 0.085,
        r = inner + (outer - inner) * (0.32 + row * 0.42),
        hole = new T.Path();
      hole.absarc(
        Math.cos(a) * r,
        Math.sin(a) * r,
        0.0034,
        0,
        Math.PI * 2,
        true,
      );
      shape.holes.push(hole);
    }
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.004,
    bevelEnabled: false,
    curveSegments: 5,
    steps: 1,
  });
  geo.translate(0, 0, -0.002);
  geo.rotateY(Math.PI / 2);
  return geo;
}
/** Stamped side panel with a beveled edge and an open cooling aperture.
 * Coordinates are in bike side elevation (forward Z / up Y). */
export function fairingPanel(side: number, sport: boolean) {
  const outline = sport
    ? [
        [-0.3, 0.47],
        [-0.1, 0.4],
        [0.33, 0.42],
        [0.56, 0.61],
        [0.59, 0.86],
        [0.68, 0.98],
        [0.39, 1.02],
        [0.19, 0.94],
        [0.04, 0.77],
        [-0.23, 0.67],
      ]
    : [
        [-0.35, 0.45],
        [-0.16, 0.38],
        [0.34, 0.4],
        [0.59, 0.59],
        [0.6, 0.86],
        [0.71, 0.98],
        [0.39, 1.05],
        [0.14, 0.97],
        [-0.02, 0.78],
        [-0.29, 0.67],
      ];
  const shape = new T.Shape(outline.map(([z, y]) => new T.Vector2(z, y)));
  const hole = new T.Path();
  hole.moveTo(0.13, 0.74);
  hole.lineTo(0.27, 0.7);
  hole.lineTo(0.42, 0.77);
  hole.lineTo(0.42, 0.88);
  hole.lineTo(0.31, 0.86);
  hole.closePath();
  shape.holes.push(hole);
  const geo = new T.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.007,
    bevelThickness: 0.004,
    bevelSegments: 2,
    curveSegments: 12,
  });
  // Slight taper and a deliberate shoulder crease instead of balloon sides.
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getX(i),
      y = p.getY(i),
      d = p.getZ(i);
    const width =
      (sport ? 0.192 : 0.224) -
      Math.max(0, 0.57 - y) * 0.25 -
      Math.max(0, z - 0.39) * 0.24 +
      Math.max(0, 1 - Math.abs(y - 0.69) / 0.15) * 0.012;
    p.setXYZ(i, side * (width + d), y, z);
  }
  if (side > 0) {
    const index = geo.index;
    if (index) {
      for (let i = 0; i < index.count; i += 3) {
        const a = index.getX(i);
        index.setX(i, index.getX(i + 2));
        index.setX(i + 2, a);
      }
    } else {
      // ExtrudeGeometry is unindexed. Swap complete vertex tuples.
      for (const attribute of Object.values(geo.attributes)) {
        const a = attribute as T.BufferAttribute;
        for (let i = 0; i < a.count; i += 3)
          for (let k = 0; k < a.itemSize; k++) {
            const offset = i * a.itemSize + k,
              last = (i + 2) * a.itemSize + k,
              tmp = a.array[offset];
            a.array[offset] = a.array[last];
            a.array[last] = tmp;
          }
      }
    }
  }
  geo.computeVertexNormals();
  return geo;
}
/** Continuous helical rear spring, not a stack of floating rings. */
export class CoilCurve extends T.Curve<T.Vector3> {
  constructor() {
    super();
  }
  getPoint(t: number, target = new T.Vector3()) {
    const a = t * Math.PI * 2 * 8;
    return target.set(Math.cos(a) * 0.041, t * 0.24, Math.sin(a) * 0.041);
  }
}
/** Small engraved road grooves generated at texture resolution, not raised
 * blocks clipping through the road. The center crown remains unbroken. */
export function tireNormal(grooves = 18) {
  const size = 256,
    data = new Uint8Array(size * size * 4);
  const height = (u: number, v: number) => {
    const x = Math.abs(u - 0.5),
      phase = (((v * grooves + x * 4) % 1) + 1) % 1;
    return x > 0.07 && x < 0.39 && phase < 0.06 ? -0.6 : 0;
  };
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = y / size,
        v = x / size,
        dx = (height(u + 1 / size, v) - height(u - 1 / size, v)) * 0.8,
        dy = (height(u, v + 1 / size) - height(u, v - 1 / size)) * 0.8;
      const n = new T.Vector3(-dy, -dx, 1).normalize(),
        i = (y * size + x) * 4;
      data[i] = (n.x * 0.5 + 0.5) * 255;
      data[i + 1] = (n.y * 0.5 + 0.5) * 255;
      data[i + 2] = (n.z * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  const texture = new T.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.magFilter = T.LinearFilter;
  texture.minFilter = T.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
