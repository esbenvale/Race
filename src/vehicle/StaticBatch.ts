import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
/** Batch only unnamed opaque rigid hardware with a shared material AND parent.
 * Animated groups, named/damage parts, skinning, instancing, glass and custom
 * shaders remain separate. Positions/normals/UVs/triangles are preserved. */
export function batchStaticHardware(root: T.Object3D) {
  const retired: T.BufferGeometry[] = [];
  let removed = 0,
    batches = 0;
  const parents: T.Object3D[] = [];
  root.traverse((o) => {
    if (o.children.length) parents.push(o);
  });
  for (const parent of parents) {
    const buckets = new Map<string, T.Mesh[]>();
    for (const child of parent.children) {
      if (
        !(child instanceof T.Mesh) ||
        child instanceof T.SkinnedMesh ||
        child instanceof T.InstancedMesh ||
        child.name ||
        child.children.length ||
        !child.visible ||
        Array.isArray(child.material)
      )
        continue;
      const m = child.material,
        g = child.geometry;
      if (
        m.transparent ||
        m.onBeforeCompile !== T.Material.prototype.onBeforeCompile ||
        g.morphAttributes.position ||
        Object.keys(child.userData).length
      )
        continue;
      child.updateMatrix();
      if (child.matrix.determinant() <= 0) continue;
      const signature = Object.keys(g.attributes)
        .sort()
        .map(
          (k) =>
            k +
            ":" +
            g.getAttribute(k).itemSize +
            ":" +
            g.getAttribute(k).normalized,
        )
        .join(",");
      const key =
        m.uuid +
        ":" +
        child.castShadow +
        ":" +
        child.receiveShadow +
        ":" +
        signature;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key)!.push(child);
    }
    for (const meshes of buckets.values()) {
      if (meshes.length < 3) continue;
      const geometries = meshes.map((m) => {
        const g = m.geometry.clone();
        if (!g.index)
          g.setIndex(
            Array.from(
              { length: g.getAttribute("position").count },
              (_, i) => i,
            ),
          );
        g.clearGroups();
        g.applyMatrix4(m.matrix);
        return g;
      });
      const merged = mergeGeometries(geometries, false);
      geometries.forEach((g) => g.dispose());
      if (!merged) continue;
      merged.computeBoundingSphere();
      const batch = new T.Mesh(merged, meshes[0].material);
      batch.name = "Static hardware batch";
      batch.castShadow = meshes[0].castShadow;
      batch.receiveShadow = meshes[0].receiveShadow;
      parent.add(batch);
      for (const mesh of meshes) {
        retired.push(mesh.geometry);
        parent.remove(mesh);
      }
      removed += meshes.length;
      batches++;
    }
  }
  return { retired, removed, batches };
}
