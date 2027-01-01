import * as T from "three";
import { clamp } from "../core/math";
/** Bounded position-based articulated crash rig. Persistent world-space nodes
 * detach the rider from the sliding chassis; no mesh/body allocations per crash.
 * Terrain contact + distance/bracing constraints, not a full Rapier ragdoll. */
export class CrashRig {
  readonly points = Array.from({ length: 15 }, () => new T.Vector3());
  readonly previous = Array.from({ length: 15 }, () => new T.Vector3());
  private links: { a: number; b: number; length: number }[] = [];
  private delta = new T.Vector3();
  private old = new T.Vector3();
  private floors = new Float64Array(15);
  active = false;
  time = 0;
  contacts = 0;
  start(bones: T.Bone[], speed: number, heading: number, side: number) {
    this.active = true;
    this.time = 0;
    this.contacts = 0;
    for (let i = 0; i < 15; i++) {
      bones[i].getWorldPosition(this.points[i]);
      const lateral = side * (1.8 + (i === 14 ? 0.4 : 0));
      this.previous[i]
        .copy(this.points[i])
        .addScaledVector(
          this.delta.set(
            Math.sin(heading) * Math.min(speed, 35) * 0.65 +
              Math.cos(heading) * lateral,
            i === 14 ? 2.1 : 1.1,
            Math.cos(heading) * Math.min(speed, 35) * 0.65 -
              Math.sin(heading) * lateral,
          ),
          -1 / 120,
        );
    }
    this.points[1].copy(this.points[2]).add(this.points[8]).multiplyScalar(0.5);
    this.previous[1]
      .copy(this.previous[2])
      .add(this.previous[8])
      .multiplyScalar(0.5);
    this.lastStep = 1 / 120;
    const pairs = [
      [0, 1],
      [1, 14],
      [1, 2],
      [2, 3],
      [3, 4],
      [1, 8],
      [8, 9],
      [9, 10],
      [0, 5],
      [5, 6],
      [6, 7],
      [0, 11],
      [11, 12],
      [12, 13],
      // Torso/pelvis braces retain anatomy while wrists/feet remain free.
      [2, 8],
      [5, 11],
      [2, 5],
      [8, 11],
      [2, 11],
      [8, 5],
      [0, 14],
    ];
    this.links = pairs.map(([a, b]) => ({
      a,
      b,
      length: this.points[a].distanceTo(this.points[b]),
    }));
  }
  update(
    dt: number,
    height: (x: number, z: number) => number,
    contact?: (point: T.Vector3, radius: number) => boolean,
  ) {
    if (!this.active) return;
    // Fixed Verlet step: stable across render rates; cap catch-up after tab stalls.
    const steps = Math.max(1, Math.ceil(clamp(dt, 0, 1 / 15) * 120)),
      h = clamp(dt, 0, 1 / 15) / steps;
    if (h <= 0) return;
    for (let step = 0; step < steps; step++) {
      this.time += h;
      for (let i = 0; i < 15; i++) {
        const p = this.points[i],
          last = this.previous[i];
        this.old.copy(p);
        this.delta
          .copy(p)
          .sub(last)
          .multiplyScalar((Math.exp(-h * 0.65) * h) / (this.lastStep || h));
        p.add(this.delta);
        p.y -= 9.81 * h * h;
        last.copy(this.old);
      }
      this.lastStep = h;
      for (let i = 0; i < 15; i++) {
        const p = this.points[i];
        this.floors[i] =
          height(p.x, p.z) +
          (i === 14 ? 0.16 : i === 0 || i === 1 ? 0.13 : 0.065);
      }
      for (let iteration = 0; iteration < 10; iteration++) {
        for (const { a, b, length } of this.links) {
          const pa = this.points[a],
            pb = this.points[b];
          this.delta.copy(pb).sub(pa);
          const d = this.delta.length();
          if (d < 1e-6) continue;
          this.delta.multiplyScalar(((d - length) / d) * 0.5);
          pa.add(this.delta);
          pb.sub(this.delta);
        }
        for (let i = 0; i < 15; i++) {
          const p = this.points[i],
            floor = this.floors[i];
          if (contact?.(p, i === 14 ? 0.16 : i < 2 ? 0.13 : 0.07)) {
            this.previous[i].x = p.x;
            this.previous[i].z = p.z;
            if (iteration === 9) this.contacts++;
          }
          if (p.y < floor) {
            p.y = floor;
            if (iteration === 9) {
              const last = this.previous[i];
              last.x = p.x - (p.x - last.x) * Math.exp(-h * 8);
              last.z = p.z - (p.z - last.z) * Math.exp(-h * 8);
              last.y = p.y;
              this.contacts++;
            }
          }
        }
      }
    }
  }
  private lastStep = 1 / 120;
  reset() {
    this.active = false;
    this.time = 0;
    this.contacts = 0;
    this.lastStep = 1 / 120;
  }
}
