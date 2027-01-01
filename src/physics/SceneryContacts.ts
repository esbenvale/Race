import RAPIER from "@dimforge/rapier3d-compat";
import type * as T from "three";
import type { WorldStream } from "../world/WorldStream";
export interface TrunkContact {
  x: number;
  y: number;
  z: number;
  radius: number;
  height: number;
}
/** Trunk cylinders are derived from the same resident instances that render the
 * imported trees. Eviction removes physics too; crowns are deliberately not solid. */
export class SceneryContacts {
  private stamp = "";
  private tiles = new Map<
    string,
    { colliders: RAPIER.Collider[]; trunks: TrunkContact[] }
  >();
  private cells = new Map<string, TrunkContact[]>();
  constructor(
    private world: RAPIER.World,
    private root?: T.Object3D,
  ) {}
  sync() {
    if (!this.root) return;
    const stream = this.root.userData.stream as WorldStream | undefined;
    const stamp = stream ? `${stream.generated}:${stream.evicted}` : "static";
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    const present = new Map<string, TrunkContact[]>();
    if (stream)
      for (const c of stream.chunks) {
        if (c.object?.userData.trunkColliders)
          present.set(c.object.uuid, c.object.userData.trunkColliders);
      }
    else
      this.root.traverse((o) => {
        if (o.userData.trunkColliders)
          present.set(o.uuid, o.userData.trunkColliders);
      });
    for (const [key, tile] of this.tiles)
      if (!present.has(key)) {
        tile.colliders.forEach((c) => this.world.removeCollider(c, true));
        this.tiles.delete(key);
      }
    for (const [key, trunks] of present)
      if (!this.tiles.has(key)) {
        const colliders = trunks.map((t) =>
          this.world.createCollider(
            RAPIER.ColliderDesc.cylinder(t.height / 2, t.radius)
              .setTranslation(t.x, t.y + t.height / 2, t.z)
              .setFriction(0.65)
              .setRestitution(0.05),
          ),
        );
        this.tiles.set(key, { colliders, trunks });
      }
    this.cells.clear();
    for (const { trunks } of this.tiles.values())
      for (const t of trunks) {
        const key = `${Math.floor(t.x / 16)}:${Math.floor(t.z / 16)}`;
        if (!this.cells.has(key)) this.cells.set(key, []);
        this.cells.get(key)!.push(t);
      }
  }
  get count() {
    let n = 0;
    for (const t of this.tiles.values()) n += t.trunks.length;
    return n;
  }
  project(point: { x: number; y: number; z: number }, radius: number) {
    let hit = false;
    const cx = Math.floor(point.x / 16),
      cz = Math.floor(point.z / 16);
    for (let z = cz - 1; z <= cz + 1; z++)
      for (let x = cx - 1; x <= cx + 1; x++)
        for (const t of this.cells.get(`${x}:${z}`) ?? []) {
          if (point.y + radius < t.y || point.y - radius > t.y + t.height)
            continue;
          let dx = point.x - t.x,
            dz = point.z - t.z;
          const d = Math.hypot(dx, dz),
            r = t.radius + radius;
          if (d >= r) continue;
          if (d < 1e-6) {
            dx = 1;
            dz = 0;
          }
          point.x = t.x + (dx / (d || 1)) * r;
          point.z = t.z + (dz / (d || 1)) * r;
          hit = true;
        }
    return hit;
  }
}
