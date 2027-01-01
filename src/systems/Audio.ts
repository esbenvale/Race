import { clamp } from "../core/math";
import type { Motorcycle } from "../physics/Motorcycle";
export type SoundCue =
  | "ui"
  | "confirm"
  | "error"
  | "tool"
  | "save"
  | "camera"
  | "pause"
  | "resume"
  | "ignition"
  | "shutdown"
  | "countdown"
  | "go"
  | "shift"
  | "impact"
  | "crash"
  | "recover"
  | "lap"
  | "best"
  | "finish"
  | "suspension";
/** Entirely local Web Audio synthesis. Separate riding/FX buses keep menu cues
 * audible when the engine is paused. One bounded master/mute controls EVERYTHING. */
export class RaceAudio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  riding!: GainNode;
  engine!: OscillatorNode;
  harmonic!: OscillatorNode;
  engineGain!: GainNode;
  harmonicGain!: GainNode;
  filter!: BiquadFilterNode;
  windFilter!: BiquadFilterNode;
  wind!: GainNode;
  tire!: GainNode;
  road!: GainNode;
  scrape!: GainNode;
  ambience!: GainNode;
  brake!: GainNode;
  volume = 0.5;
  muted = false;
  hidden = false;
  lastGear = 1;
  enabled = false;
  readonly voiceLimit = 24;
  private voices = new Set<AudioScheduledSourceNode>();
  private loops: AudioScheduledSourceNode[] = [];
  private noiseBuffer!: AudioBuffer;
  private opening: Promise<void> | null = null;
  private lastBike: Motorcycle | null = null;
  private lastImpact = 0;
  private wasCrashed = false;
  private lastBump = -10;
  private lastLimiter = -10;
  private cueTimes: Partial<Record<SoundCue, number>> = {};
  private rivalStates = new WeakMap<
    Motorcycle,
    { impact: number; crash: boolean }
  >();
  private opponents: {
    osc: OscillatorNode;
    gain: GainNode;
    pan: StereoPannerNode;
  }[] = [];
  /** Bounded named counters support regression checks without recording sound. */
  readonly played: Partial<Record<SoundCue, number>> = {};
  get activeVoices() {
    return this.voices.size;
  }
  setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) this.stopVoices();
    this.mix();
  }
  setVolume(volume: number) {
    this.volume = clamp(volume, 0, 1);
    this.mix();
  }
  setHidden(hidden: boolean) {
    this.hidden = hidden;
    if (hidden) this.stopVoices();
    this.mix();
  }
  private mix() {
    if (!this.ctx || !this.master) return;
    const p = this.master.gain,
      t = this.ctx.currentTime;
    p.cancelScheduledValues(t);
    p.setTargetAtTime(
      this.muted || this.hidden ? 0 : this.volume * 0.7,
      t,
      0.008,
    );
  }
  async unlock() {
    if (this.muted || this.volume <= 0) return;
    if (this.opening) return this.opening;
    this.opening = this.open()
      .catch(() => {
        /* Audio is optional; denied/absent APIs must never block riding. */
      })
      .finally(() => {
        this.opening = null;
      });
    return this.opening;
  }
  private async open() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume();
      this.mix();
      return;
    }
    const Constructor =
      globalThis.AudioContext ??
      (globalThis as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Constructor) return;
    const ctx = new Constructor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    this.master.connect(limiter).connect(ctx.destination);
    this.riding = ctx.createGain();
    this.riding.gain.value = 0;
    this.riding.connect(this.master);
    this.engine = ctx.createOscillator();
    this.engine.type = "sawtooth";
    this.harmonic = ctx.createOscillator();
    this.harmonic.type = "triangle";
    this.engineGain = ctx.createGain();
    this.harmonicGain = ctx.createGain();
    this.engineGain.gain.value = this.harmonicGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 800;
    this.engine
      .connect(this.engineGain)
      .connect(this.filter)
      .connect(this.riding);
    this.harmonic.connect(this.harmonicGain).connect(this.filter);
    this.engine.start();
    this.harmonic.start();
    this.loops.push(this.engine, this.harmonic);
    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = (type: BiquadFilterType, freq: number) => {
      const source = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      filter.type = type;
      filter.frequency.value = freq;
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.riding);
      source.start();
      this.loops.push(source);
      return { gain, filter };
    };
    const air = noise("lowpass", 550);
    this.wind = air.gain;
    this.windFilter = air.filter;
    this.tire = noise("bandpass", 2100).gain;
    this.road = noise("lowpass", 650).gain;
    this.scrape = noise("highpass", 1300).gain;
    this.ambience = noise("lowpass", 250).gain;
    this.brake = ctx.createGain();
    this.brake.gain.value = 0;
    const squeal = ctx.createOscillator();
    squeal.type = "sine";
    squeal.frequency.value = 1350;
    squeal.connect(this.brake).connect(this.riding);
    squeal.start();
    this.loops.push(squeal);
    for (let i = 0; i < 2; i++) {
      const osc = ctx.createOscillator(),
        gain = ctx.createGain(),
        pan = ctx.createStereoPanner();
      osc.type = "triangle";
      gain.gain.value = 0;
      osc.connect(gain).connect(pan).connect(this.riding);
      osc.start();
      this.loops.push(osc);
      this.opponents.push({ osc, gain, pan });
    }
    await ctx.resume();
    this.enabled = true;
    this.mix();
  }
  update(
    b: Motorcycle | null,
    throttle: number,
    active: boolean,
    options: {
      offroad?: boolean;
      wet?: boolean;
      brake?: number;
      opponents?: Motorcycle[];
    } = {},
  ) {
    if (!this.ctx || !this.riding) return;
    this.mix();
    const t = this.ctx.currentTime;
    this.riding.gain.setTargetAtTime(active ? 0.65 : 0, t, 0.035);
    if (!b || !active) {
      this.lastBike = null;
      return;
    }
    if (this.lastBike !== b) {
      this.lastGear = b.gear;
      this.lastImpact = b.impactSequence;
      this.wasCrashed = b.crashed;
      this.lastBike = b;
    }
    const hz = (b.rpm / 60) * (b.build.bike === "Naked" ? 1.5 : 2);
    this.engine.frequency.setTargetAtTime(hz, t, 0.035);
    this.harmonic.frequency.setTargetAtTime(hz * 0.5, t, 0.04);
    this.engineGain.gain.setTargetAtTime(
      b.crashed ? 0.025 : 0.08 + throttle * 0.12,
      t,
      0.06,
    );
    this.harmonicGain.gain.setTargetAtTime(0.06 + throttle * 0.09, t, 0.06);
    this.filter.frequency.setTargetAtTime(
      450 + b.rpm * 0.1 + throttle * 700,
      t,
      0.08,
    );
    const air = clamp(b.speed / 75, 0, 1),
      rolling = clamp(b.speed / 45, 0, 1);
    this.wind.gain.setTargetAtTime(air * air * 0.42, t, 0.12);
    this.windFilter.frequency.setTargetAtTime(400 + air * 2100, t, 0.15);
    this.tire.gain.setTargetAtTime(clamp(b.slip * 0.11, 0, 0.17), t, 0.06);
    this.road.gain.setTargetAtTime(
      rolling * (options.offroad ? 0.14 : options.wet ? 0.075 : 0.025),
      t,
      0.08,
    );
    this.scrape.gain.setTargetAtTime(b.crashed ? rolling * 0.24 : 0, t, 0.04);
    this.brake.gain.setTargetAtTime(
      !b.crashed && b.speed > 8 ? (options.brake ?? 0) * 0.014 : 0,
      t,
      0.04,
    );
    this.ambience.gain.setTargetAtTime(0.009, t, 0.2);
    if (b.gear !== this.lastGear) {
      this.cue("shift");
      this.lastGear = b.gear;
    }
    if (b.impactSequence !== this.lastImpact) {
      if (b.impactSequence > this.lastImpact)
        this.cue("impact", b.impactStrength / 30);
      this.lastImpact = b.impactSequence;
    }
    if (b.crashed && !this.wasCrashed) this.cue("crash", b.crashSpeed / 35);
    this.wasCrashed = b.crashed;
    if (
      Math.max(
        Math.abs(b.frontCompressionVelocity),
        Math.abs(b.rearCompressionVelocity),
      ) > 0.16 &&
      t - this.lastBump > 0.28
    ) {
      this.cue("suspension", 0.5);
      this.lastBump = t;
    }
    if (
      !b.crashed &&
      b.rpm > b.spec.redline * 0.98 &&
      throttle > 0.5 &&
      t - this.lastLimiter > 0.14
    ) {
      this.tone(75, 0.05, 0.035, "sawtooth", 50);
      this.lastLimiter = t;
    }
    const nearest = (options.opponents ?? [])
      .filter((o) => o !== b)
      .map((o) => ({ bike: o, d: Math.hypot(o.x - b.x, o.z - b.z) }))
      .sort((a, c) => a.d - c.d)
      .slice(0, 2);
    for (const { bike, d } of nearest) {
      const old = this.rivalStates.get(bike) ?? { impact: 0, crash: false };
      if (d < 45 && bike.impactSequence > old.impact)
        this.cue("impact", ((1 - d / 45) * bike.impactStrength) / 35);
      if (d < 45 && bike.crashed && !old.crash)
        this.cue("crash", (1 - d / 45) * 0.5);
      this.rivalStates.set(bike, {
        impact: bike.impactSequence,
        crash: bike.crashed,
      });
    }
    this.opponents.forEach((voice, i) => {
      const other = nearest[i],
        amount = other ? clamp(1 - other.d / 65, 0, 1) : 0;
      voice.gain.gain.setTargetAtTime(amount * amount * 0.06, t, 0.08);
      if (other) {
        voice.osc.frequency.setTargetAtTime(
          (other.bike.rpm / 60) * 1.8,
          t,
          0.05,
        );
        voice.pan.pan.setTargetAtTime(
          clamp(
            ((other.bike.x - b.x) * Math.cos(b.heading) -
              (other.bike.z - b.z) * Math.sin(b.heading)) /
              15,
            -1,
            1,
          ),
          t,
          0.1,
        );
      }
    });
  }
  cue(name: SoundCue, strength = 1) {
    if (!this.audible()) return;
    const now = this.ctx!.currentTime;
    if (
      (name === "ui" || name === "tool") &&
      now - (this.cueTimes[name] ?? -10) < 0.045
    )
      return;
    this.cueTimes[name] = now;
    this.played[name] = (this.played[name] ?? 0) + 1;
    const v = clamp(strength, 0.15, 1);
    switch (name) {
      case "impact":
        this.noise(0.22, 0.26 * v, 350, "lowpass");
        this.tone(85, 0.24, 0.2 * v, "sine", 35);
        break;
      case "crash":
        this.noise(0.65, 0.22 * v, 2100, "bandpass");
        this.tone(160, 0.18, 0.09, "triangle", 42);
        break;
      case "suspension":
        this.noise(0.09, 0.08 * v, 420, "lowpass");
        break;
      case "tool":
        this.noise(0.07, 0.06, 2400, "bandpass");
        this.tone(250, 0.045, 0.025, "square", 90);
        break;
      case "ignition":
        this.noise(0.35, 0.07, 400, "bandpass");
        this.tone(45, 0.5, 0.06, "sawtooth", 115);
        break;
      case "shutdown":
        this.tone(110, 0.3, 0.05, "sawtooth", 30);
        break;
      case "shift":
        this.noise(0.045, 0.07, 900, "bandpass");
        this.tone(125, 0.055, 0.09, "triangle", 70);
        break;
      case "countdown":
        this.tone(650, 0.12, 0.1);
        break;
      case "go":
        this.tone(1100, 0.35, 0.13);
        break;
      case "lap":
        this.tone(660, 0.15, 0.07);
        this.tone(880, 0.22, 0.07, "sine", 880, 0.13);
        break;
      case "best":
      case "finish":
      case "save":
        [523, 659, 784].forEach((f, i) =>
          this.tone(f, 0.24, 0.065, "triangle", f, i * 0.105),
        );
        break;
      case "error":
        this.tone(160, 0.18, 0.06, "triangle", 110);
        break;
      case "recover":
        this.tone(260, 0.24, 0.06, "sine", 700);
        break;
      case "pause":
        this.tone(520, 0.15, 0.05, "sine", 330);
        break;
      case "resume":
        this.tone(330, 0.15, 0.05, "sine", 520);
        break;
      case "camera":
        this.noise(0.04, 0.045, 2600, "highpass");
        break;
      case "confirm":
        this.tone(740, 0.11, 0.055, "sine", 920);
        break;
      default:
        this.tone(420, 0.045, 0.035, "triangle", 550);
    }
  }
  tick(freq = 700, duration = 0.1, volume = 0.08) {
    this.tone(freq, duration, volume);
  }
  private audible() {
    return (
      !!this.ctx &&
      this.ctx.state === "running" &&
      !this.muted &&
      !this.hidden &&
      this.volume > 0
    );
  }
  private track(
    source: AudioScheduledSourceNode,
    nodes: AudioNode[],
    end: number,
  ) {
    this.voices.add(source);
    source.onended = () => {
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
      this.voices.delete(source);
    };
    source.start();
    source.stop(end);
  }
  private tone(
    freq: number,
    duration: number,
    volume: number,
    type: OscillatorType = "sine",
    end = freq,
    delay = 0,
  ) {
    if (!this.audible() || this.voices.size >= this.voiceLimit) return;
    const ctx = this.ctx!,
      o = ctx.createOscillator(),
      g = ctx.createGain(),
      t = ctx.currentTime + delay;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + duration);
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(this.master);
    this.track(o, [g], t + duration + 0.02);
  }
  private noise(
    duration: number,
    volume: number,
    freq: number,
    type: BiquadFilterType,
  ) {
    if (!this.audible() || this.voices.size >= this.voiceLimit) return;
    const ctx = this.ctx!,
      source = ctx.createBufferSource(),
      g = ctx.createGain(),
      f = ctx.createBiquadFilter(),
      t = ctx.currentTime;
    source.buffer = this.noiseBuffer;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(f).connect(g).connect(this.master);
    this.track(source, [f, g], t + duration + 0.02);
  }
  private stopVoices() {
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {
        /* Already ended. */
      }
    }
  }
  async dispose() {
    this.stopVoices();
    for (const loop of this.loops) {
      try {
        loop.stop();
      } catch {
        /* Already stopped. */
      }
      loop.disconnect();
    }
    this.loops = [];
    this.voices.clear();
    this.opponents = [];
    this.lastBike = null;
    if (this.ctx && this.ctx.state !== "closed")
      await this.ctx.close().catch(() => {});
    this.ctx = null;
    this.enabled = false;
  }
}
