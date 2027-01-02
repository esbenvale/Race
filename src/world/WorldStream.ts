import * as T from "three";

type Resource = T.BufferGeometry | T.Material | T.Texture;
type Chunk = {
  id: string;
  x: number;
  z: number;
  radius: number;
  parent: T.Object3D;
  build: () => T.Object3D;
  object?: T.Object3D;
};

/** Release instance buffers and chunk-owned assets; shared templates survive eviction. */
function release(root: T.Object3D, shared: Set<Resource>) {
  const owned = new Set<Resource>();
  root.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    owned.add(o.geometry);
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      owned.add(m);
      for (const value of Object.values(m))
        if (value instanceof T.Texture) owned.add(value);
    }
    if (o instanceof T.InstancedMesh) o.dispose();
  });
  owned.forEach((r) => {
    if (!shared.has(r)) r.dispose();
  });
  root.removeFromParent();
}

/** Spatial, deterministic, bounded residency. Factories, NOT hidden prebuilt meshes.
 * The same factories/assets are used on desktop and touch devices. Quality only
 * changes the per-frame work budget, never the model or its placement.
 */
export class WorldStream {
  readonly chunks: Chunk[] = [];
  readonly shared = new Set<Resource>();
  readonly loadDistance = 460;
  readonly unloadDistance = 640;
  readonly maxResident = 160;
  generated = 0;
  evicted = 0;
  lastBuilt = 0;
  disposed = false;
  private disposalListeners: (() => void)[] = [];

  onDispose(listener: () => void) {
    if (this.disposed) listener();
    else this.disposalListeners.push(listener);
  }
  constructor(readonly owner: T.Group) {
    owner.userData.stream = this;
  }

  retain<R extends Resource>(resource: R): R {
    this.shared.add(resource);
    if (resource instanceof T.Material)
      for (const value of Object.values(resource))
        if (value instanceof T.Texture) this.shared.add(value);
    return resource;
  }

  add(
    id: string,
    parent: T.Object3D,
    x: number,
    z: number,
    radius: number,
    build: () => T.Object3D,
  ) {
    this.chunks.push({ id, parent, x, z, radius, build });
  }

  /** Nearest first, including a velocity look-ahead. One indivisible factory may
   * exceed the time budget; every factory is deliberately a small local chunk. */
  update(
    x: number,
    z: number,
    heading = 0,
    speed = 0,
    low = false,
    onBuild?: (object: T.Object3D) => void,
    maxBuilds = low ? 1 : 2,
    budgetMs = low ? 1.5 : 3,
  ) {
    this.lastBuilt = 0;
    if (this.disposed) return;
    const look = Math.min(140, Math.max(0, speed) * 2);
    const aheadX = x + Math.sin(heading) * look,
      aheadZ = z + Math.cos(heading) * look;
    const distance = (c: Chunk) =>
      Math.max(
        0,
        Math.min(
          Math.hypot(c.x - x, c.z - z),
          Math.hypot(c.x - aheadX, c.z - aheadZ),
        ) - c.radius,
      );
    // Filter before sorting: distant metadata must not allocate a wrapper and
    // participate in an O(n log n) sort every frame on long routes.
    const nearby: { c: Chunk; distance: number }[] = [];
    for (const c of this.chunks) {
      const d = distance(c);
      if (d <= this.loadDistance || (c.object && d <= this.unloadDistance))
        nearby.push({ c, distance: d });
    }
    const priority = (c: Chunk) =>
      c.id.startsWith("work-prop:")
        ? 150
        : c.id.startsWith("work-warning:")
          ? 100
          : c.id.startsWith("road:")
            ? 120
            : c.id.startsWith("terrain:")
              ? 60
              : 0;
    const wanted = nearby
      .sort((a, b) => a.distance - priority(a.c) - (b.distance - priority(b.c)))
      .slice(0, this.maxResident);
    // Preserve the same nearest-first priority, hysteresis and residency cap.
    const keep = new Set(wanted.map(({ c }) => c));
    for (const c of this.chunks)
      if (c.object && !keep.has(c)) {
        release(c.object, this.shared);
        c.object = undefined;
        this.evicted++;
      }
    const start = performance.now();
    for (const { c, distance: d } of wanted) {
      if (c.object || d > this.loadDistance) continue;
      const object = c.build();
      object.userData.streamChunk = c.id;
      c.parent.add(object);
      c.object = object;
      onBuild?.(object);
      this.generated++;
      this.lastBuilt++;
      if (this.lastBuilt >= maxBuilds || performance.now() - start >= budgetMs)
        break;
    }
  }

  get stats() {
    return {
      registered: this.chunks.length,
      resident: this.chunks.filter((c) => !!c.object).length,
      generated: this.generated,
      evicted: this.evicted,
      lastBuilt: this.lastBuilt,
    };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.disposalListeners.splice(0).forEach((listener) => listener());
    for (const c of this.chunks)
      if (c.object) {
        release(c.object, this.shared);
        c.object = undefined;
      }
    // Includes the small always-resident road/support objects, if any.
    release(this.owner, this.shared);
    this.shared.forEach((r) => r.dispose());
    this.shared.clear();
    this.chunks.length = 0;
    this.owner.clear();
  }
}
