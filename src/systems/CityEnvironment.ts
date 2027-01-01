import * as T from "three";

/** Small static city-light probe for glossy paint/glass. Actual nearby objects
 * are reflected by SSR; this deliberately isn't advertised as a live cubemap.
 */
export function cityEnvironment(renderer: T.WebGLRenderer) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x101b2b);
  const materials: T.Material[] = [],
    geometries: T.BufferGeometry[] = [];
  const panel = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    power = 1,
  ) => {
    const geometry = new T.BoxGeometry(w, h, d);
    const material = new T.MeshBasicMaterial({
      color: new T.Color(color).multiplyScalar(power),
    });
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    materials.push(material);
    geometries.push(geometry);
  };
  for (const side of [-1, 1]) {
    panel(side * 11, 11, 0, 5, 25, 42, 0x121c29);
    for (let z = -16; z < 20; z += 7)
      for (let y = 4; y < 22; y += 4)
        panel(
          side * 8.45,
          y,
          z,
          0.08,
          1.6,
          2.8,
          (y + z) % 3 === 0 ? 0xb4d4ec : 0xffd4a0,
          2.5,
        );
    panel(side * 8, 3, 1, 0.12, 0.28, 12, side === 1 ? 0xffb47f : 0x79c2d4, 4);
  }
  panel(0, -1, 0, 80, 0.1, 80, 0x11151b);
  const pmrem = new T.PMREMGenerator(renderer),
    target = pmrem.fromScene(scene, 0.08, 0.1, 100);
  pmrem.dispose();
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
  return target;
}
