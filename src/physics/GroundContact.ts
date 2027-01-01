import type { Track } from "../world/Track";
import type { Heightfield } from "../world/Heightfield";
import type { Motorcycle } from "./Motorcycle";
import { clamp } from "../core/math";

/** Road and surrounding hills share actual wheel support, not a flat Y override. */
export class GroundContact {
  constructor(
    public track: Track,
    public field?: Pick<Heightfield, "height" | "minX" | "minZ" | "size">,
  ) {}
  height(x: number, z: number) {
    const p = this.track.nearest(x, z),
      road = this.track.groundAt(p);
    if (!this.field) return road;
    const distance = Math.hypot(x - p.position.x, z - p.position.z);
    const blend = clamp((distance - this.track.info.width / 2 - 3) / 3, 0, 1);
    return road * (1 - blend) + this.field.height(x, z) * blend;
  }
  constrain(b: Motorcycle, dt: number) {
    if (
      this.field &&
      (b.x < this.field.minX ||
        b.z < this.field.minZ ||
        b.x > this.field.minX + this.field.size ||
        b.z > this.field.minZ + this.field.size)
    ) {
      b.x = b.previous.x;
      b.z = b.previous.z;
      b.speed = 0;
      b.sideSpeed = 0;
    }
    const p = b.previous,
      travel = Math.hypot(b.x - p.x, b.z - p.z);
    const oldHeight = this.height(p.x, p.z),
      newHeight = this.height(b.x, b.z);
    const offroad =
      Math.abs(this.track.nearest(b.x, b.z).distance) >
      this.track.info.width / 2 + 4;
    if (offroad && newHeight - oldHeight > Math.max(0.16, travel * 0.7)) {
      // A swept slope limit prevents a high-speed step from tunnelling uphill.
      b.x = p.x;
      b.z = p.z;
      b.sideSpeed = 0;
      if (b.speed > 18) {
        b.crashed = true;
        b.crashTime = 0;
      }
      b.speed = 0;
      b.y = oldHeight;
      return;
    }
    if (offroad && travel > 0.001)
      b.speed = Math.max(
        0,
        b.speed - ((9.81 * (newHeight - oldHeight)) / travel) * dt,
      );
    b.y = newHeight;
  }
}
