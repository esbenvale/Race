import { clamp } from "../core/math";
export type WeatherMode = "Static" | "Dry" | "Rain" | "Changeable";
export const WATER_BINS = 512;
/** Three lateral strips per route bin, shared with the road shader. Fixed-step,
 * bounded, deterministic. Static deliberately preserves the old visual toggle. */
export class SessionWeather {
  readonly water = new Float32Array(WATER_BINS * 3);
  rain = 0;
  mean = 0;
  daylight = 1;
  time = 0;
  constructor(
    public mode: WeatherMode = "Static",
    public cycle = false,
  ) {
    this.water.fill(mode === "Rain" ? 0.75 : 0);
    this.mean = mode === "Rain" ? 0.75 : 0;
    this.rain = mode === "Rain" ? 0.8 : 0;
  }
  step(dt: number, traffic: { t: number; offset: number }[] = [], width = 14) {
    if (!Number.isFinite(dt) || dt <= 0) return;
    dt = Math.min(dt, 0.1);
    this.time += dt;
    this.rain =
      this.mode === "Rain"
        ? 0.8
        : this.mode === "Changeable"
          ? clamp(Math.sin((this.time - 35) / 85), 0, 1)
          : 0;
    this.daylight = this.cycle
      ? 0.28 + 0.72 * (0.5 + 0.5 * Math.cos(this.time / 120))
      : 1;
    if (this.mode === "Static") return;
    for (let i = 0; i < this.water.length; i++)
      this.water[i] = clamp(
        this.water[i] + dt * (this.rain * 0.035 - (1 - this.rain) * 0.0025),
        0,
        1,
      );
    for (const pass of traffic) {
      if (
        !Number.isFinite(pass.t + pass.offset) ||
        Math.abs(pass.offset) > width * 0.5
      )
        continue;
      const bin = this.bin(pass.t),
        lane = this.lane(pass.offset, width),
        index = lane * WATER_BINS + bin;
      // Wheel passages displace water; continuous traffic opens a drying strip.
      this.water[index] = Math.max(0, this.water[index] - dt * 0.18);
    }
    let sum = 0;
    for (const w of this.water) sum += w;
    this.mean = sum / this.water.length;
  }
  private bin(t: number) {
    return Math.floor((((t % 1) + 1) % 1) * WATER_BINS);
  }
  private lane(offset: number, width: number) {
    return Math.floor(clamp(offset / Math.max(1, width) + 0.5, 0, 0.99999) * 3);
  }
  wetness(t: number, offset: number, width: number) {
    return this.mode === "Static"
      ? 0
      : this.water[this.lane(offset, width) * WATER_BINS + this.bin(t)];
  }
}
