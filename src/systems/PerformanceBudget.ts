/** Render-only budgets: no physics/AI changes, device-specific models or input scaling. */
export type QualityMode = "Auto" | "High" | "Low" | "Performance";
export type RenderTier = "high" | "balanced" | "low" | "rescue";
export interface DeviceHints {
  coarse: boolean;
  cores?: number;
  memory?: number;
  floatTargets: boolean;
}
export class PerformanceBudget {
  tier: RenderTier = "balanced";
  pixels = 1_400_000;
  private slow = 0;
  private fast = 0;
  private frames = 0;
  constructor(
    public mode: QualityMode = "Auto",
    readonly hints: DeviceHints = { coarse: false, floatTargets: true },
  ) {
    this.reset(mode);
  }
  reset(mode: QualityMode) {
    this.mode = mode;
    this.slow = this.fast = this.frames = 0;
    const weak =
      this.hints.coarse ||
      (this.hints.cores ?? 8) <= 4 ||
      (this.hints.memory ?? 8) <= 4;
    this.tier =
      mode === "Performance"
        ? "rescue"
        : mode === "High"
          ? "high"
          : mode === "Low" || !this.hints.floatTargets || weak
            ? "low"
            : "balanced";
    if (!this.hints.floatTargets && this.tier === "high") this.tier = "low";
    this.pixels = this.ceiling;
  }
  get ceiling() {
    return {
      high: 2_600_000,
      balanced: 1_400_000,
      low: 720_000,
      rescue: 360_000,
    }[this.tier];
  }
  get low() {
    return this.tier === "low" || this.tier === "rescue";
  }
  ratio(width: number, height: number, dpr: number) {
    return Math.min(
      Math.max(0.1, dpr || 1),
      this.low ? 1 : 1.6,
      Math.sqrt(this.pixels / Math.max(1, width * height)),
    );
  }
  /** Use real visible, active-frame wall time. Ignore tab suspension/one long load.
   * Very slow devices shed effects within ~1 second; recovery is deliberately slow. */
  observe(dt: number) {
    if (this.mode === "High" || !Number.isFinite(dt) || dt <= 0 || dt > 1.5) {
      this.slow = this.fast = this.frames = 0;
      return false;
    }
    const before = this.tier + ":" + this.pixels;
    if (dt > 1 / 28) {
      this.slow += dt;
      this.fast = 0;
      this.frames++;
    } else if (dt < 1 / 50) {
      this.fast += dt;
      this.slow = 0;
      this.frames = 0;
    } else {
      this.slow = Math.max(0, this.slow - dt);
      this.fast = 0;
    }
    if (this.slow >= 0.8 && this.frames >= 3) {
      if (dt > 0.1) this.tier = "rescue";
      else if (this.tier === "balanced") this.tier = "low";
      this.pixels = Math.max(
        180_000,
        Math.min(this.ceiling, this.pixels * 0.72),
      );
      this.slow = 0;
      this.frames = 0;
    } else if (this.fast >= 15 && this.pixels < this.ceiling) {
      this.pixels = Math.min(this.ceiling, this.pixels * 1.15);
      this.fast = 0;
    }
    return before !== this.tier + ":" + this.pixels;
  }
}
