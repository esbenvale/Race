import * as T from "three";
import { clamp, lerp } from "../core/math";
/** A continuous fitted sleeve/trouser leg, with a shared ring at the elbow/knee.
 * Rest-model coordinates + two-joint weights allow real joint deformation,
 * instead of cylinders and exposed ball joints pulling apart in a lean. */
export function garmentLimb(
  joints: T.Vector3[],
  upper: number,
  lower: number,
  start: number,
  end: number,
  radii: [number, number, number],
  panel: T.Color,
  base = new T.Color(0xffffff),
) {
  const curve = new T.CatmullRomCurve3(joints),
    steps = 40,
    around = 24;
  const frames = curve.computeFrenetFrames(steps, false);
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    skin: number[] = [],
    weights: number[] = [],
    colors: number[] = [];
  const first = Math.round(start * steps),
    last = Math.round(end * steps);
  for (let row = first; row <= last; row++) {
    const s = row / steps,
      p = curve.getPoint(s),
      a = frames.normals[row],
      b = frames.binormals[row];
    const r =
      s < 0.5
        ? lerp(radii[0], radii[1], s * 2)
        : lerp(radii[1], radii[2], s * 2 - 1);
    const sleeve =
      r * (1 + Math.sin(s * Math.PI * 2) * 0.035 + Math.sin(s * 50) * 0.012);
    const blend = clamp((s - 0.37) / 0.26, 0, 1),
      w = blend * blend * (3 - 2 * blend);
    for (let col = 0; col <= around; col++) {
      const t = (col / around) * Math.PI * 2;
      // Sculpted leather compression folds at the joint and cuffs. These use
      // the same global ring parameter on both halves, so the seam stays closed.
      const joint = Math.exp(-(((s - 0.5) / 0.16) ** 2));
      const cuff = Math.exp(-(((s - 0.9) / 0.055) ** 2));
      const fold =
        (Math.sin(s * 117 + t * 0.8) * 0.0035 * joint +
          Math.sin(s * 155) * 0.0018 * cuff) *
        (0.45 + 0.55 * Math.max(0, Math.sin(t)));
      const v = p
        .clone()
        .addScaledVector(a, Math.cos(t) * (sleeve + fold))
        .addScaledVector(b, Math.sin(t) * (sleeve + fold) * 0.86);
      positions.push(v.x, v.y, v.z);
      uv.push(col / around, s * 2.4);
      skin.push(upper, lower, 0, 0);
      weights.push(1 - w, w, 0, 0);
      const band = Math.cos(t) > 0.57 && s > 0.08 && s < 0.88;
      colors.push(
        band ? panel.r : base.r,
        band ? panel.g : base.g,
        band ? panel.b : base.b,
      );
      if (row < last && col < around) {
        const i = (row - first) * (around + 1) + col;
        indices.push(
          i,
          i + 1,
          i + around + 1,
          i + 1,
          i + around + 2,
          i + around + 1,
        );
      }
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(skin, 4));
  geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
/** Full-face helmet shell with an actual visor aperture, not glass pasted over a ball. */
export function helmetShell(race: boolean) {
  const geo = new T.SphereGeometry(1, 48, 32),
    p = geo.attributes.position,
    idx = geo.index!,
    keep: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const ids = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)];
    const y = ids.reduce((v, k) => v + p.getY(k), 0) / 3,
      z = ids.reduce((v, k) => v + p.getZ(k), 0) / 3;
    if (z > 0.4 && y > -0.19 && y < 0.52) continue;
    keep.push(...ids);
  }
  geo.setIndex(keep);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i),
      z = p.getZ(i),
      x = p.getX(i);
    p.setXYZ(
      i,
      x * 0.142,
      y * 0.172 + 0.018,
      z * 0.173 * (y < -0.25 ? 1.06 : 1) +
        (race && z < -0.25 ? 0.012 * (1 - y * y) : 0),
    );
  }
  geo.computeVertexNormals();
  return geo;
}
export function helmetVisor() {
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const columns = 40,
    rows = 10;
  for (let y = 0; y <= rows; y++)
    for (let x = 0; x <= columns; x++) {
      const a = lerp(-1.18, 1.18, x / columns),
        f = Math.cos(a);
      positions.push(
        Math.sin(a) * 0.146,
        lerp(-0.016, 0.101, y / rows) - 0.011 * (1 - f),
        f * 0.179,
      );
      uv.push(x / columns, y / rows);
      if (y < rows && x < columns) {
        const i = y * (columns + 1) + x;
        indices.push(
          i,
          i + 1,
          i + columns + 1,
          i + 1,
          i + columns + 2,
          i + columns + 1,
        );
      }
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
