import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/addons/loaders/KTX2Loader.js";
import { WorldStream } from "./WorldStream";

export type NatureKind =
  "pine" | "fir" | "broadleaf" | "boulder" | "ground-pine";
export type NatureInstance = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw: number;
  tint: number;
};
type Part = { geometry: T.BufferGeometry; material: T.Material | T.Material[] };
let renderer: T.WebGLRenderer | undefined;
/** Detect the actual GPU's texture formats, not a desktop/mobile model split. */
export function configureNatureModels(value: T.WebGLRenderer) {
  renderer = value;
}
const libraries = new WeakMap<WorldStream, NatureLibrary>();
function releaseParts(parts: Part[]) {
  const resources = new Set<T.BufferGeometry | T.Material | T.Texture>();
  for (const p of parts) {
    resources.add(p.geometry);
    for (const m of Array.isArray(p.material) ? p.material : [p.material]) {
      resources.add(m);
      for (const value of Object.values(m))
        if (value instanceof T.Texture) resources.add(value);
    }
  }
  resources.forEach((r) => r.dispose());
}
class NatureLibrary {
  private pending = new Map<NatureKind, Promise<Part[]>>();
  private ktx: KTX2Loader;
  private loader: GLTFLoader;
  private activeLoads = 0;
  constructor(
    private stream: WorldStream,
    gpu: T.WebGLRenderer,
  ) {
    this.ktx = new KTX2Loader()
      .setTranscoderPath(`${import.meta.env.BASE_URL}assets/models/nature/`)
      .setWorkerLimit(1)
      .detectSupport(gpu);
    this.loader = new GLTFLoader().setKTX2Loader(this.ktx);
    // Let in-flight decodes settle before terminating their worker. Otherwise a
    // fetch finishing after dispose could start a new, orphaned transcoder.
    stream.onDispose(() => {
      if (this.activeLoads === 0) this.ktx.dispose();
    });
  }
  load(kind: NatureKind) {
    let pending = this.pending.get(kind);
    if (!pending) {
      this.activeLoads++;
      pending = this.loader
        .loadAsync(
          `${import.meta.env.BASE_URL}assets/models/nature/${kind}.glb`,
        )
        .then((gltf) => {
          const parts: Part[] = [];
          gltf.scene.traverse((o) => {
            if (o instanceof T.Mesh) {
              for (const m of Array.isArray(o.material)
                ? o.material
                : [o.material]) {
                // Preserve thin photographed needles through minification; never render opaque cards.
                m.alphaToCoverage = false;
                if (m.alphaTest > 0 && kind !== "broadleaf") m.alphaTest = 0.12;
                m.shadowSide = T.DoubleSide;
              }
              parts.push({ geometry: o.geometry, material: o.material });
            }
          });
          if (this.stream.disposed) {
            releaseParts(parts);
            return [];
          }
          for (const p of parts) {
            this.stream.retain(p.geometry);
            for (const m of Array.isArray(p.material)
              ? p.material
              : [p.material])
              this.stream.retain(m);
          }
          return parts;
        })
        .finally(() => {
          this.activeLoads--;
          if (this.stream.disposed && this.activeLoads === 0)
            this.ktx.dispose();
        });
      this.pending.set(kind, pending);
    }
    return pending;
  }
}

/** Called only inside a resident tile factory. Late loads never revive evicted tiles.
 * Existing procedural detail remains visible if downloading/decoding fails.
 */
export function addNatureInstances(
  stream: WorldStream,
  chunk: T.Group,
  kind: NatureKind,
  instances: NatureInstance[],
  fallbacks: T.InstancedMesh[] = [],
) {
  if (
    !renderer ||
    typeof document === "undefined" ||
    stream.disposed ||
    !instances.length
  )
    return;
  let library = libraries.get(stream);
  if (!library) {
    library = new NatureLibrary(stream, renderer);
    libraries.set(stream, library);
  }
  void library
    .load(kind)
    .then((parts) => {
      if (stream.disposed || !chunk.parent || !parts.length) return;
      const group = new T.Group();
      group.name = `${kind === "broadleaf" ? "Babylon Assets CC-BY-4.0" : "Poly Haven CC0"} / ${kind}`;
      group.userData.natureModel = kind;
      const dummy = new T.Object3D(),
        color = new T.Color();
      for (const part of parts) {
        const mesh = new T.InstancedMesh(
          part.geometry,
          part.material,
          instances.length,
        );
        mesh.name = `${kind} / photographed PBR`;
        instances.forEach((p, i) => {
          dummy.position.set(p.x, p.y, p.z);
          dummy.scale.set(p.sx, p.sy, p.sz);
          dummy.rotation.set(0, p.yaw, 0);
          dummy.updateMatrix();
          mesh.setMatrixAt(i, dummy.matrix);
          color.setRGB(p.tint, p.tint, p.tint);
          mesh.setColorAt(i, color);
        });
        mesh.castShadow = kind !== "ground-pine";
        mesh.receiveShadow = true;
        mesh.userData.detail = "scattering";
        mesh.userData.natureModel = kind;
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
      for (const fallback of fallbacks) {
        fallback.removeFromParent();
        fallback.dispose(); // Shared geometry/materials belong to the stream, not this tile.
      }
      chunk.add(group);
      chunk.userData.natureReady = true;
    })
    .catch((error: unknown) => {
      if (!stream.disposed && chunk.parent)
        chunk.userData.natureError = String(error);
    });
}
