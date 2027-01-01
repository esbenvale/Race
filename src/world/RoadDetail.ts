import * as T from "three";

/** Closed, folded steel W-beam, unit dimensions for the streamed rail instances.
 * Unlike a box, the corrugations catch real light and have visible sheet thickness.
 */
export function guardrailGeometry() {
  const points: T.Vector2[] = [];
  const segments = 16;
  for (let i = 0; i <= segments; i++) {
    const y = i / segments - 0.5;
    points.push(new T.Vector2(Math.cos((i / segments) * Math.PI * 4) * 0.4, y));
  }
  for (let i = segments; i >= 0; i--) {
    const y = i / segments - 0.5;
    points.push(
      new T.Vector2(Math.cos((i / segments) * Math.PI * 4) * 0.4 + 0.1, y),
    );
  }
  const shape = new T.Shape(points);
  const geometry = new T.ExtrudeGeometry(shape, {
    depth: 1,
    steps: 1,
    bevelEnabled: false,
  });
  geometry.translate(0, 0, -0.5);
  geometry.computeVertexNormals();
  geometry.name = "Folded steel W-beam / closed sheet profile";
  return geometry;
}

/** A rail/curb spans the actual two road-edge points, including grade and bank.
 * Centering a horizontal beam on its first sample left steps on mountain roads. */
export function roadEdgeSpan(
  a: { position: T.Vector3; normal: T.Vector3; bank: number },
  b: { position: T.Vector3; normal: T.Vector3; bank: number },
  lateral: number,
  raise: number,
  banked = false,
) {
  const start = a.position.clone().addScaledVector(a.normal, lateral);
  const end = b.position.clone().addScaledVector(b.normal, lateral);
  start.y += Math.sin(a.bank) * lateral + raise;
  end.y += Math.sin(b.bank) * lateral + raise;
  const delta = end.clone().sub(start),
    length = delta.length();
  const rotation = new T.Euler(
    -Math.atan2(delta.y, Math.hypot(delta.x, delta.z)),
    Math.atan2(delta.x, delta.z),
    banked ? (a.bank + b.bank) / 2 : 0,
    "YXZ",
  );
  return {
    p: start.add(end).multiplyScalar(0.5),
    q: new T.Quaternion().setFromEuler(rotation),
    length,
  };
}
