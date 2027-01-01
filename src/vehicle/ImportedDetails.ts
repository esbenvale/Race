import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { retainExternalVehicleTexture } from "./VehicleAssets";
const sources = new Map<string, Promise<T.Group>>();
function source(file: string) {
  let request = sources.get(file);
  if (!request) {
    request = new GLTFLoader()
      .loadAsync(`${import.meta.env.BASE_URL}assets/models/bike/${file}`)
      .then((g) => g.scene);
    sources.set(file, request);
  }
  return request;
}
/** Only two small source templates are cached on the CPU. Each owner gets its
 * own geometry/materials; textures are reference-counted across active owners. */
function materialCopy(material: T.Material, owned: Set<T.Texture>) {
  const m = material.clone();
  for (const value of Object.values(m))
    if (value instanceof T.Texture && !owned.has(value)) {
      owned.add(value);
      retainExternalVehicleTexture(value);
    }
  return m;
}
export async function importedHead(
  skeleton: T.Skeleton,
  group: T.Group,
  parts: T.SkinnedMesh[],
  fallback: T.SkinnedMesh[],
  alive: () => boolean,
  visible: () => boolean,
) {
  if (typeof document === "undefined") return;
  try {
    const scene = await source("rider-head.glb");
    if (!alive()) return;
    const textures = new Set<T.Texture>();
    const bind = skeleton.boneInverses[14].clone().invert();
    scene.updateMatrixWorld(true);
    scene.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const geo = o.geometry
          .clone()
          .applyMatrix4(o.matrixWorld)
          .applyMatrix4(bind),
        count = geo.attributes.position.count;
      const joints = new Uint16Array(count * 4),
        weights = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        joints[i * 4] = 14;
        weights[i * 4] = 1;
      }
      geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(joints, 4));
      geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
      const mat = Array.isArray(o.material)
        ? o.material.map((m) => materialCopy(m, textures))
        : materialCopy(o.material, textures);
      const mesh = new T.SkinnedMesh(geo, mat);
      mesh.name = "Imported Rocketbox rider head";
      mesh.userData.riderBone = 14;
      mesh.userData.importedRider = true;
      mesh.bind(skeleton, new T.Matrix4());
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      mesh.visible = visible();
      parts.push(mesh);
      group.add(mesh);
    });
    fallback.forEach((o) => {
      o.userData.replacedFace = true;
      o.visible = false;
    });
    group.userData.importedHead = true;
  } catch (error) {
    if (alive()) group.userData.importedError = String(error);
  }
}
export async function importedCalipers(
  front: T.Group,
  mount: T.Group,
  base: T.Vector3,
  alive: () => boolean,
  color: string,
) {
  if (typeof document === "undefined") return;
  try {
    const scene = await source("brake-caliper.glb");
    if (!alive()) return;
    scene.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(scene),
      center = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3()),
      textures = new Set<T.Texture>();
    // Authoring coordinates differ from the bike: fit this component only, not
    // the complete assembly, into the actual caliper mounting envelope.
    const fit = new T.Matrix4()
      .makeScale(0.042 / size.x, 0.115 / size.y, 0.075 / size.z)
      .multiply(
        new T.Matrix4().makeTranslation(-center.x, -center.y, -center.z),
      );
    for (const side of [-1, 1])
      scene.traverse((o) => {
        if (!(o instanceof T.Mesh)) return;
        const geo = o.geometry
          .clone()
          .applyMatrix4(o.matrixWorld)
          .applyMatrix4(fit);
        const mat = Array.isArray(o.material)
          ? o.material.map((m) => materialCopy(m, textures))
          : materialCopy(o.material, textures);
        for (const m of Array.isArray(mat) ? mat : [mat])
          if (
            m instanceof T.MeshStandardMaterial &&
            m.color.getHSL({ h: 0, s: 0, l: 0 }).l > 0.15
          )
            m.color.set(color);
        const mesh = new T.Mesh(geo, mat);
        mesh.name = "Imported motorcycle brake caliper";
        mesh.userData.importedMechanic = true;
        mesh.position.set(side * 0.112, 0.36, 0.624);
        mesh.rotation.x = -0.35;
        // front's geometry was rebased around the steering head before loading.
        mesh.position.sub(front.position).sub(base);
        mount.add(mesh);
        mesh.castShadow = mesh.receiveShadow = true;
      });
    const fallback = front.getObjectsByProperty(
      "name",
      "Radial four-piston front caliper",
    );
    fallback.forEach((o) => (o.visible = false));
    front.userData.importedCalipers = true;
  } catch (error) {
    if (alive()) front.userData.importedError = String(error);
  }
}
