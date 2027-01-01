import type { Motorcycle } from "../physics/Motorcycle";
/** Up to twenty minutes at 20 Hz, all riders in a bounded typed-array buffer. */
export class Replay {
  data: Float32Array;
  count = 0;
  capacity = 24000;
  stride: number;
  timer = 0;
  duration = 0;
  constructor(public bikes: number) {
    this.stride = bikes * 18;
    this.data = new Float32Array(this.capacity * this.stride);
  }
  record(dt: number, bikes: Motorcycle[]) {
    this.timer += dt;
    this.duration += dt;
    if (this.timer < 0.05 || this.count >= this.capacity) return;
    this.timer -= 0.05;
    let i = this.count++ * this.stride;
    for (const b of bikes) {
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
      ])
        this.data[i++] = v;
    }
  }
  apply(time: number, bikes: Motorcycle[]) {
    const frame = Math.min(this.count - 1, Math.floor(time * 20));
    if (frame < 0) return;
    let i = frame * this.stride;
    for (const b of bikes) {
      b.x = this.data[i++];
      b.y = this.data[i++];
      b.z = this.data[i++];
      b.heading = this.data[i++];
      b.lean = this.data[i++];
      b.pitch = this.data[i++];
      b.speed = this.data[i++];
      b.wheelSpin = this.data[i++];
      b.steering = this.data[i++];
      b.frontCompression = this.data[i++];
      b.rearCompression = this.data[i++];
      b.crashed = !!this.data[i++];
      b.crashTime = this.data[i++];
      b.crashSpeed = this.data[i++];
      b.rpm = this.data[i++];
      b.gear = this.data[i++];
      b.impactSequence = this.data[i++];
      b.impactStrength = this.data[i++];
      b.snapshot();
    }
  }
}
