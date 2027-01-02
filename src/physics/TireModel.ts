import { clamp } from "../core/math";

/** Steady-state combined brush law, in newtons. This is a contact-patch model,
 * not a multi-body chassis solver or a measured manufacturer tire fit. */
export class BrushPatch {
  fx = 0;
  fy = 0;
  slipRatio = 0;
  slipAngle = 0;
  utilization = 0;
  limit = 0;
  evaluate(
    slipRatio: number,
    slipAngle: number,
    camber: number,
    load: number,
    mu: number,
  ) {
    this.limit = Math.max(0, load * mu);
    this.slipRatio = slipRatio;
    this.slipAngle = slipAngle;
    if (this.limit < 1e-6) {
      this.fx = this.fy = this.utilization = 0;
      return this;
    }
    const qx = load * 12 * clamp(slipRatio, -3, 3),
      qy =
        -load * 8 * Math.tan(clamp(slipAngle, -1.2, 1.2)) +
        load * 0.65 * Math.sin(camber),
      shear = Math.hypot(qx, qy),
      r = shear / (3 * this.limit);
    const force = r < 1 ? shear * (1 - r + (r * r) / 3) : this.limit;
    const scale = shear > 1e-9 ? force / shear : 0;
    this.fx = qx * scale;
    this.fy = qy * scale;
    this.utilization = shear / (3 * this.limit);
    return this;
  }
  /** Quasi-static equilibrium: infer the patch slip needed for a requested
   * force, then evaluate the SAME brush law. Excess demand saturates. The
   * inferred slip is telemetry, not a claim of independently integrated wheels. */
  solveDemand(
    fx: number,
    fy: number,
    camber: number,
    load: number,
    mu: number,
  ) {
    const cap = Math.max(0, load * mu),
      demand = Math.hypot(fx, fy);
    if (cap < 1e-6) {
      this.fx =
        this.fy =
        this.slipRatio =
        this.slipAngle =
        this.utilization =
        this.limit =
          0;
      return this;
    }
    const fraction = clamp(demand / cap, 0, 1),
      shear = 3 * cap * (1 - Math.cbrt(1 - fraction)),
      scale = demand > 1e-9 ? shear / demand : 0;
    const kappa = (fx * scale) / (load * 12),
      alpha = Math.atan(
        (load * 0.65 * Math.sin(camber) - fy * scale) / (load * 8),
      );
    this.evaluate(kappa, alpha, camber, load, mu);
    this.utilization = demand / cap;
    return this;
  }
}
/** Tires are load-sensitive: doubling Fz gives less than twice the force.
 * Pressure error, wear and abrupt suspension motion lower (never add) grip. */
export function patchGrip(
  base: number,
  load: number,
  reference: number,
  pressure: number,
  ideal: number,
  wear: number,
  velocity = 0,
  compression = 0.04,
) {
  const loadFactor = Math.pow(
      clamp(load / Math.max(reference, 1), 0.15, 3),
      -0.1,
    ),
    pressureFactor = clamp(1 - 0.12 * ((pressure - ideal) / 0.65) ** 2, 0.7, 1),
    wearFactor = 1 - 0.32 * clamp(wear, 0, 1) ** 1.5,
    suspensionFactor = clamp(
      1 - Math.abs(velocity) * 0.045 - (compression > 0.125 ? 0.06 : 0),
      0.8,
      1,
    );
  return base * loadFactor * pressureFactor * wearFactor * suspensionFactor;
}
export function damperCoefficient(
  base: number,
  velocity: number,
  compression: number,
  rebound: number,
) {
  return base * (0.45 + (velocity >= 0 ? compression : rebound) * 0.011);
}
export function assistIntervention(
  level: "Arcade" | "Assisted" | "Sport" | "Simulation",
  tc: number,
  abs: number,
) {
  const minimum =
    level === "Arcade" || level === "Assisted"
      ? 1
      : level === "Sport"
        ? 0.4
        : 0;
  return {
    traction: Math.max(minimum, clamp(tc / 100, 0, 1)),
    braking: Math.max(minimum, clamp(abs / 100, 0, 1)),
    bank: level === "Arcade" ? 0.82 : 1,
  };
}
