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
