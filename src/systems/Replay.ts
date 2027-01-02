import { WATER_BINS } from "./SessionWeather";
import type { Motorcycle } from "../physics/Motorcycle";
import { clamp, lerp, wrapAngle } from "../core/math";
/** Bounded replay transport. Seeking never steps live physics or race clocks. */
export class ReplayClock {
  time = 0;
  paused = false;
  rate = 1;
  seek(time: number, duration: number) {
    this.time = clamp(
      Number.isFinite(time) ? time : 0,
      0,
      Math.max(0, duration),
    );
  }
  advance(dt: number, duration: number) {
    if (this.paused) return;
    this.seek(this.time + Math.max(0, dt) * this.rate, duration);
    if (this.time >= duration) this.paused = true;
  }
}
/** Up to twenty minutes at 20 Hz, all riders in a bounded typed-array buffer.
 * The first 18 fields retain the prior rig/engine layout; inputs extend it. */
export class Replay {
  data: Float32Array;
  readonly conditions = new Float32Array(24000 * 3);
  readonly playbackConditions = { rain: 0, mean: 0, daylight: 1 };
  readonly waterFrames = new Uint8Array(1200 * WATER_BINS * 3);
  readonly playbackWater = new Float32Array(WATER_BINS * 3);
  dynamicWeather = false;
  count = 0;
  capacity = 24000;
  stride: number;
  timer = 0;
  duration = 0;
  readonly markers: { time: number; label: string }[] = [];
  constructor(public bikes: number) {
    this.stride = bikes * 33;
    this.data = new Float32Array(this.capacity * this.stride);
  }
  get endTime() {
    return Math.max(0, (this.count - 1) / 20);
  }
  mark(label: string, time = this.endTime) {
    if (this.markers.length < 512)
      this.markers.push({ time: Math.max(0, time), label });
  }
  record(
    dt: number,
    bikes: Motorcycle[],
    conditions = { rain: 0, mean: 0, daylight: 1 },
    water?: Float32Array,
  ) {
    if (this.count >= this.capacity) return;
    this.timer += dt;
    this.duration += dt;
    if (this.timer + 0.0000001 < 0.05) return;
    this.timer -= 0.05;
    if (
      this.count > 0 &&
      bikes[0].impactSequence > this.data[(this.count - 1) * this.stride + 16]
    )
      this.mark("Impact");
    if (water && this.count % 20 === 0) {
      const base = Math.floor(this.count / 20) * water.length;
      for (let j = 0; j < water.length; j++)
        this.waterFrames[base + j] = Math.round(water[j] * 255);
    }
    this.conditions.set(
      [conditions.rain, conditions.mean, conditions.daylight],
      this.count * 3,
    );
    let i = this.count++ * this.stride;
    for (const b of bikes)
      for (const v of [
        b.x,
        b.y,
        b.z,
        b.heading,
        b.lean,
        b.pitch,
        b.speed,
        b.wheelSpin,
        b.steering,
        b.frontCompression,
        b.rearCompression,
        b.crashed ? 1 : 0,
        b.crashTime,
        b.crashSpeed,
        b.rpm,
        b.gear,
        b.impactSequence,
        b.impactStrength,
        b.throttleInput,
        b.brakeInput,
        b.slip,
        b.acceleration,
        b.damage,
        b.impactSide,
        b.frontWear,
        b.rearWear,
        b.brakeTemperature,
        b.exhaustTemperature,
        b.frameDeflection,
        b.frontLoad,
        b.rearLoad,
        b.availableGrip,
        b.surfaceWetness,
      ])
        this.data[i++] = v;
  }
  apply(time: number, bikes: Motorcycle[]) {
    if (!this.count) return;
    const pos = clamp(Number.isFinite(time) ? time * 20 : 0, 0, this.count - 1),
      frame = Math.floor(pos),
      next = Math.min(frame + 1, this.count - 1),
      alpha = pos - frame;
    this.playbackConditions.rain = lerp(
      this.conditions[frame * 3],
      this.conditions[next * 3],
      alpha,
    );
    this.playbackConditions.mean = lerp(
      this.conditions[frame * 3 + 1],
      this.conditions[next * 3 + 1],
      alpha,
    );
    this.playbackConditions.daylight = lerp(
      this.conditions[frame * 3 + 2],
      this.conditions[next * 3 + 2],
      alpha,
    );
    if (this.dynamicWeather) {
      const a = Math.floor(frame / 20),
        b = Math.min(a + 1, Math.floor((this.count - 1) / 20)),
        f = (pos % 20) / 20,
        size = this.playbackWater.length;
      for (let j = 0; j < size; j++)
        this.playbackWater[j] =
          lerp(
            this.waterFrames[a * size + j],
            this.waterFrames[b * size + j],
            f,
          ) / 255;
    }
    bikes.forEach((b, n) => {
      const i = frame * this.stride + n * 33,
        j = next * this.stride + n * 33;
      const value = (k: number) =>
          lerp(this.data[i + k], this.data[j + k], alpha),
        discrete = (k: number) => this.data[i + k];
      b.x = value(0);
      b.y = value(1);
      b.z = value(2);
      b.heading =
        this.data[i + 3] +
        wrapAngle(this.data[j + 3] - this.data[i + 3]) * alpha;
      b.lean = value(4);
      b.pitch = value(5);
      b.speed = value(6);
      b.wheelSpin = value(7);
      b.steering = value(8);
      b.frontCompression = value(9);
      b.rearCompression = value(10);
      b.crashed = !!discrete(11);
      b.crashTime = b.crashed ? value(12) : 0;
      b.crashSpeed = discrete(13);
      b.rpm = value(14);
      b.gear = discrete(15);
      b.impactSequence = discrete(16);
      b.impactStrength = discrete(17);
      b.throttleInput = value(18);
      b.brakeInput = value(19);
      b.slip = value(20);
      b.acceleration = value(21);
      b.damage = discrete(22);
      b.impactSide = discrete(23);
      b.frontWear = value(24);
      b.rearWear = value(25);
      b.brakeTemperature = value(26);
      b.exhaustTemperature = value(27);
      b.frameDeflection = value(28);
      b.frontLoad = value(29);
      b.rearLoad = value(30);
      b.availableGrip = value(31);
      b.surfaceWetness = value(32);
      b.recoveryTime = 0;
      b.recoveryLean = 0;
      b.snapshot();
    });
  }
}
