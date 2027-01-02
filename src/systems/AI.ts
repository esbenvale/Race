import { leanAuthority } from "../physics/Cornering";
import type { RouteEvents } from "../world/RouteEvents";
import type { RoadPoint } from "../world/Track";
import { Track } from "../world/Track";
import { Motorcycle, type Controls } from "../physics/Motorcycle";
import { clamp, wrapAngle, damp } from "../core/math";
export class RacerAI {
  hint = 0;
  offset = 0;
  rubber = 1;
  stuck = 0;
  tactic: "Cruise" | "Follow" | "Pass left" | "Pass right" | "Roadworks" =
    "Cruise";
  private decisionIn = 0;
  private commitment = 0;
  private desiredOffset = 0;
  private target: Motorcycle | null = null;
  get personality() {
    return this.aggression > 0.72
      ? "Attacker"
      : this.aggression > 0.62
        ? "Opportunist"
        : "Patient";
  }
  /** Score two passing corridors using local traffic, not just the leading bike.
   * Decisions persist across frames; no weaving between sides every physics tick. */
  private plan(
    dt: number,
    track: Track,
    road: RoadPoint,
    others: Motorcycle[],
    events?: RouteEvents,
  ) {
    this.decisionIn -= dt;
    this.commitment = Math.max(0, this.commitment - dt);
    if (this.decisionIn > 0) return;
    this.decisionIn = 0.24 - clamp(this.aggression, 0, 1) * 0.13;
    const b = this.bike,
      limit = Math.max(0, track.info.width / 2 - 2.3);
    const traffic = others
      .filter((o) => o !== b)
      .map((o) => {
        const dx = o.x - b.x,
          dz = o.z - b.z;
        return {
          bike: o,
          forward: dx * road.tangent.x + dz * road.tangent.z,
          side: road.distance + dx * road.normal.x + dz * road.normal.z,
        };
      })
      .filter((o) => Math.abs(o.forward) < 65);
    const zone = events?.zones.find(
      (z) =>
        ((z.t - road.t + 1) % 1) * track.length < 125 ||
        ((road.t - z.t + 1) % 1) * track.length < 40,
    );
    if (zone) {
      this.desiredOffset = -zone.side * Math.min(1.1, limit);
      this.tactic = "Roadworks";
      this.commitment = 0.6;
      this.target = null;
      return;
    }
    if (this.target) {
      const target = traffic.find((o) => o.bike === this.target);
      const blocked = traffic.some(
        (o) =>
          o.bike !== this.target &&
          o.forward > -5 &&
          o.forward < 12 &&
          Math.abs(o.side - this.desiredOffset) < 1.9,
      );
      if (blocked) {
        this.tactic = "Follow";
        this.commitment = 0;
        this.target = null;
        this.desiredOffset = road.distance;
        return;
      }
      if (
        target &&
        target.forward > -9 &&
        (this.commitment > 0 || target.forward < 28)
      )
        return;
      this.target = null;
      this.commitment = 0;
    }
    const lead = traffic
      .filter(
        (o) =>
          o.forward > 0 &&
          o.forward < Math.max(24, b.speed * 1.2) &&
          Math.abs(o.side - road.distance) < 2.6,
      )
      .sort((a, c) => a.forward - c.forward)[0];
    if (!lead) {
      this.desiredOffset = 0;
      this.tactic = "Cruise";
      return;
    }
    this.tactic = "Follow";
    this.desiredOffset = 0;
    if (
      b.speed < 5 ||
      lead.bike.speed > b.speed + 2 ||
      Math.abs(track.at(road.t + 35 / track.length).curvature) > 0.012
    )
      return;
    const lanes = [-1, 1]
      .map((side) => {
        const offset = clamp(lead.side + side * 2.8, -limit, limit);
        const blocked =
          Math.abs(offset - lead.side) < 2.3 ||
          traffic.some(
            (o) =>
              o.bike !== lead.bike &&
              o.forward > -10 &&
              o.forward < Math.max(24, b.speed) &&
              Math.abs(o.side - offset) < 2.2,
          );
        return {
          offset,
          blocked,
          score: Math.abs(offset - road.distance) + (offset > 0 ? 0.05 : 0),
        };
      })
      .filter((l) => !l.blocked)
      .sort((a, c) => a.score - c.score);
    const minGain =
      this.personality === "Patient"
        ? 1.2
        : this.personality === "Opportunist"
          ? 0.3
          : -0.6;
    if (!lanes.length || b.speed - lead.bike.speed < minGain) return;
    this.desiredOffset = lanes[0].offset;
    this.target = lead.bike;
    this.commitment = 2.2 + this.aggression;
    this.tactic = this.desiredOffset < lead.side ? "Pass left" : "Pass right";
  }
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
    events?: RouteEvents,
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
    const effectiveGrip = Math.min(b.spec.grip, b.availableGrip);
    const v = b.speed,
      look = 9 + v * 0.58;
    let safeSpeed = 88;
    for (let d = 8; d < 135; d += 8) {
      const p = track.at(road.t + d / track.length),
        cornerSpeed = Math.sqrt(
          (effectiveGrip * 9.81 * 0.7) /
            Math.max(0.0015, Math.abs(p.curvature)),
        );
      const reachable = Math.sqrt(
        cornerSpeed ** 2 + 2 * b.spec.brake * 0.7 * Math.max(0, d - 10),
      );
      safeSpeed = Math.min(safeSpeed, reachable);
    }
    safeSpeed *= this.skill * this.rubber;
    this.plan(dt, track, road, others, events);
    for (const other of others) {
      if (other === b) continue;
      const dx = other.x - b.x,
        dz = other.z - b.z,
        forward = dx * road.tangent.x + dz * road.tangent.z,
        lateral = road.distance + dx * road.normal.x + dz * road.normal.z;
      const closing = Math.max(0, v - other.speed),
        headway =
          3.5 + v * (0.22 + (1 - this.aggression) * 0.25) + closing * 0.8;
      // Yield longitudinally while the lateral maneuver is still developing.
      if (
        forward > 0 &&
        forward < headway &&
        Math.abs(lateral - road.distance) < 1.8
      )
        safeSpeed = Math.min(
          safeSpeed,
          Math.max(0, other.speed + (forward - 5) * 0.7),
        );
    }
    this.offset = damp(this.offset, this.desiredOffset, 1.25, dt);
    const target = track.at(road.t + look / track.length),
      tx = target.position.x + target.normal.x * this.offset,
      tz = target.position.z + target.normal.z * this.offset;
    const error = wrapAngle(Math.atan2(tx - b.x, tz - b.z) - b.heading);
    const lean = Math.atan(
      (2 * Math.sin(error) * Math.max(v * v, 20)) / (look * 9.81),
    );
    const steer = clamp(
      lean / Math.max(0.2, leanAuthority(v, effectiveGrip)) +
        (lean + b.lean) * 0.27,
      -1,
      1,
    );
    const err = safeSpeed - v;
    // Share the friction circle: do not demand full engine torque or brake force
    // while the contact patches are already generating cornering force.
    const lateral =
      Math.abs(9.81 * Math.tan(b.lean)) + Math.abs(Math.sin(road.bank) * 9.81);
    const limit = effectiveGrip * 9.81 * 0.8;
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
