import { clamp, damp } from "../core/math";

/** Input smoothing is separate from the bike's physical roll controller. */
export class ControlFilter {
  steer = 0;
  throttle = 0;
  brake = 0;
  update(
    dt: number,
    steer: number,
    throttle: number,
    brake: number,
    sensitivity = 1,
  ) {
    const target = clamp(steer * sensitivity, -1, 1);
    // Release and direction reversal are intentionally faster than leaning in.
    const reversing = target * this.steer < 0;
    this.steer = damp(
      this.steer,
      target,
      target === 0 || reversing ? 22 : 13,
      dt,
    );
    if (Math.abs(this.steer) < 0.001) this.steer = 0;
    this.throttle = damp(
      this.throttle,
      clamp(throttle, 0, 1),
      throttle > this.throttle ? 14 : 26,
      dt,
    );
    this.brake = damp(this.brake, clamp(brake, 0, 1), 25, dt);
    return { steer: this.steer, throttle: this.throttle, brake: this.brake };
  }
  clear() {
    this.steer = this.throttle = this.brake = 0;
  }
}
export function analogSteering(axis: number) {
  const a = Math.abs(axis);
  return a < 0.08
    ? 0
    : Math.sign(axis) * ((clamp(a, 0.08, 1) - 0.08) / 0.92) ** 1.35;
}
