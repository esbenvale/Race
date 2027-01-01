import { clamp } from "../core/math";
import type { Motorcycle } from "../physics/Motorcycle";
export class RaceAudio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  engine!: OscillatorNode;
  harmonic!: OscillatorNode;
  engineGain!: GainNode;
  harmonicGain!: GainNode;
  wind!: GainNode;
  tire!: GainNode;
  filter!: BiquadFilterNode;
  volume = 0.5;
  windFilter!: BiquadFilterNode;
  lastGear = 1;
  enabled = false;
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);
    this.engine = ctx.createOscillator();
    this.engine.type = "sawtooth";
    this.harmonic = ctx.createOscillator();
    this.harmonic.type = "triangle";
    this.engineGain = ctx.createGain();
    this.harmonicGain = ctx.createGain();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 800;
    this.engine
      .connect(this.engineGain)
      .connect(this.filter)
      .connect(this.master);
    this.harmonic.connect(this.harmonicGain).connect(this.filter);
    this.engine.start();
    this.harmonic.start();
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate),
      data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.start();
      return s;
    };
    this.wind = ctx.createGain();
    const windFilter = (this.windFilter = ctx.createBiquadFilter());
    windFilter.type = "lowpass";
    windFilter.frequency.value = 550;
    noise().connect(windFilter).connect(this.wind).connect(this.master);
    this.tire = ctx.createGain();
    const tireFilter = ctx.createBiquadFilter();
    tireFilter.type = "bandpass";
    tireFilter.frequency.value = 2200;
    tireFilter.Q.value = 2;
    noise().connect(tireFilter).connect(this.tire).connect(this.master);
    this.wind.gain.value = 0;
    this.tire.gain.value = 0;
    await ctx.resume();
  }
  update(b: Motorcycle | null, throttle: number, active: boolean) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(active ? this.volume * 0.45 : 0, t, 0.1);
    if (!b) return;
    const hz = (b.rpm / 60) * (b.build.bike === "Naked" ? 1.5 : 2);
    this.engine.frequency.setTargetAtTime(hz, t, 0.035);
    this.harmonic.frequency.setTargetAtTime(hz * 0.5, t, 0.04);
    this.engineGain.gain.setTargetAtTime(0.08 + throttle * 0.12, t, 0.06);
    this.harmonicGain.gain.setTargetAtTime(0.1 + throttle * 0.1, t, 0.06);
    this.filter.frequency.setTargetAtTime(
      450 + b.rpm * 0.1 + throttle * 700,
      t,
      0.08,
    );
    const air = clamp(b.speed / 75, 0, 1);
    this.wind.gain.setTargetAtTime(air * air * 0.42, t, 0.12);
    this.windFilter.frequency.setTargetAtTime(400 + air * 2100, t, 0.15);
    this.tire.gain.setTargetAtTime(
      clamp(b.slip * 0.11 + (b.acceleration < -6 ? 0.035 : 0), 0, 0.2),
      t,
      0.08,
    );
    if (b.gear !== this.lastGear) {
      this.tick(120, 0.045, 0.13);
      this.lastGear = b.gear;
    }
  }
  tick(freq = 700, duration = 0.1, volume = 0.08) {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(),
      g = this.ctx.createGain(),
      t = this.ctx.currentTime;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + duration);
    o.connect(g).connect(this.master);
    o.start();
    o.stop(t + duration);
  }
}
