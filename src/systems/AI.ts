import { Track } from "../world/Track";
import { Motorcycle, type Controls } from "../physics/Motorcycle";
import { clamp, wrapAngle, damp } from "../core/math";
export class RacerAI {
  hint = 0;
  offset = 0;
  rubber = 1;
  stuck = 0;
  constructor(
    public bike: Motorcycle,
    public skill: number,
    public aggression: number,
    public name: string,
  ) {}
  drive(
    dt: number,
    track: Track,
    others: Motorcycle[],
    playerProgress: number,
    ownProgress: number,
  ): Controls {
    const b = this.bike,
      road = track.nearest(b.x, b.z, this.hint);
    this.hint = road.index;
    // Mild adaptation bounded to ±5%; no teleporting or artificial acceleration.
    this.rubber = damp(
      this.rubber,
      clamp(1 + (playerProgress - ownProgress) * 0.06, 0.95, 1.05),
      0.2,
      dt,
    );
    const v = b.speed,
      look = 9 + v * 0.58;
    let safeSpeed = 88;
    for (let d = 8; d < 135; d += 8) {
      const p = track.at(road.t + d / track.length),
        cornerSpeed = Math.sqrt(
          (b.spec.grip * 9.81 * 0.72) / Math.max(0.0015, Math.abs(p.curvature)),
        );
      const reachable = Math.sqrt(
        cornerSpeed ** 2 + 2 * b.spec.brake * 0.7 * Math.max(0, d - 10),
      );
      safeSpeed = Math.min(safeSpeed, reachable);
    }
    safeSpeed *= this.skill * this.rubber;
    let desiredOffset = 0;
    for (const other of others) {
      if (other === b) continue;
      const dx = other.x - b.x,
        dz = other.z - b.z,
        forward = dx * Math.sin(b.heading) + dz * Math.cos(b.heading),
        side = dx * Math.cos(b.heading) - dz * Math.sin(b.heading);
      if (forward > 0 && forward < 25 && Math.abs(side - this.offset) < 2.7) {
        desiredOffset = side > 0 ? -2.6 : 2.6;
        if (forward < 7 && Math.abs(side) < 1.1)
          safeSpeed = Math.min(safeSpeed, Math.max(8, other.speed - 2));
      }
    }
    this.offset = damp(this.offset, desiredOffset, 1.5, dt);
    const target = track.at(road.t + look / track.length),
      tx = target.position.x + target.normal.x * this.offset,
      tz = target.position.z + target.normal.z * this.offset;
    const error = wrapAngle(Math.atan2(tx - b.x, tz - b.z) - b.heading);
    const lean = Math.atan(
      (2 * Math.sin(error) * Math.max(v * v, 20)) / (look * 9.81),
    );
    const steer = clamp(lean / 1.02 + (lean + b.lean) * 0.27, -1, 1);
    const err = safeSpeed - v;
    // Share the friction circle: do not demand full engine torque or brake force
    // while the contact patches are already generating cornering force.
    const lateral =
      Math.abs(9.81 * Math.tan(b.lean)) + Math.abs(Math.sin(road.bank) * 9.81);
    const limit = b.spec.grip * 9.81 * 0.84;
    const budget = Math.sqrt(Math.max(0.5, limit * limit - lateral * lateral));
    const fullDrive =
      (b.spec.torque * b.spec.ratios[b.gear - 1] * b.spec.finalDrive * 0.93) /
      0.315 /
      b.spec.mass;
    const throttle = Math.min(
      clamp(err * 0.3, 0, 1),
      clamp(budget / fullDrive, 0, 1),
    );
    const brake = Math.min(clamp(-err * 0.24, 0, 0.95), budget / b.spec.brake);
    this.stuck = v < 1 ? this.stuck + dt : 0;
    return { throttle, brake, steer: -steer, shift: 0, tuck: v > 40 };
  }
}
