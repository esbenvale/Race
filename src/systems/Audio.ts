import { cameraPan, TachWarning, type AudioListenerPose } from "./SpatialAudio";
import { EngineVoice } from "./EngineVoice";
import { roadSound, slipMix, SuspensionSoundDetector } from "./AudioDesign";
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
  | "suspension"
  | "checkpoint"
  | "tach";
/** Entirely local Web Audio synthesis. Separate riding/FX buses keep menu cues
 * audible when the engine is paused. One bounded master/mute controls EVERYTHING. */
export class RaceAudio {
  ctx: AudioContext | null = null;
  master!: GainNode;
  riding!: GainNode;
  beds!: GainNode;
  compressor!: DynamicsCompressorNode;
  output!: GainNode;
  playerEngine!: EngineVoice;
  private roadFilter!: BiquadFilterNode;
  private brakeNoise!: GainNode;
  private squeal!: OscillatorNode;
  private suspensionDetector = new SuspensionSoundDetector();
  private noiseIndex = 0;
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
  private tachWarning = new TachWarning();
  private lastImpact = 0;
  private wasCrashed = false;
  private cueTimes: Partial<Record<SoundCue, number>> = {};
  private rivalStates = new WeakMap<
    Motorcycle,
    { impact: number; crash: boolean }
  >();
  private opponents: {
    engine: EngineVoice;
    gain: GainNode;
    pan: StereoPannerNode;
    filter: BiquadFilterNode;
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
    const limiter = (this.compressor = ctx.createDynamicsCompressor());
    limiter.threshold.value = -12;
    limiter.knee.value = 9;
    limiter.ratio.value = 3;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.16;
    this.output = ctx.createGain();
    this.output.gain.value = 1;
    this.master.connect(limiter).connect(this.output).connect(ctx.destination);
    this.riding = ctx.createGain();
    this.riding.gain.value = 0;
    this.riding.connect(this.master);
    this.beds = ctx.createGain();
    this.beds.gain.value = 1;
    this.beds.connect(this.riding);
    this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.playerEngine = new EngineVoice(ctx, this.riding, this.noiseBuffer);
    this.engine = this.playerEngine.edge;
    this.harmonic = this.playerEngine.body;
    this.engineGain = this.playerEngine.edgeGain;
    this.harmonicGain = this.playerEngine.bodyGain;
    this.filter = this.playerEngine.filter;
    const noise = (
      type: BiquadFilterType,
      freq: number,
      destination: AudioNode = this.riding,
    ) => {
      const source = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter(),
        gain = ctx.createGain();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      filter.type = type;
      filter.frequency.value = freq;
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(destination);
      source.start(0, (++this.noiseIndex * 0.371) % this.noiseBuffer.duration);
      this.loops.push(source);
      return { gain, filter };
    };
    const windHighpass = ctx.createBiquadFilter();
    windHighpass.type = "highpass";
    windHighpass.frequency.value = 350;
    windHighpass.connect(this.beds);
    const air = noise("lowpass", 900, windHighpass);
    this.wind = air.gain;
    this.windFilter = air.filter;
    const tire = noise("bandpass", 2400);
    tire.filter.Q.value = 0.85;
    this.tire = tire.gain;
    const road = noise("lowpass", 1200, this.beds);
    this.road = road.gain;
    this.roadFilter = road.filter;
    this.scrape = noise("bandpass", 1800).gain;
    this.ambience = noise("lowpass", 250, this.beds).gain;
    this.brakeNoise = noise("bandpass", 2600).gain;
    this.brake = ctx.createGain();
    this.brake.gain.value = 0;
    const squeal = (this.squeal = ctx.createOscillator());
    squeal.type = "sine";
    squeal.frequency.value = 1900;
    squeal.connect(this.brake).connect(this.riding);
    squeal.start();
    this.loops.push(squeal);
    for (let i = 0; i < 2; i++) {
      const gain = ctx.createGain(),
        pan = ctx.createStereoPanner(),
        filter = ctx.createBiquadFilter();
      gain.gain.value = 0;
      filter.type = "lowpass";
      filter.Q.value = 0.5;
      const engine = new EngineVoice(
        ctx,
        filter,
        this.noiseBuffer,
        (i + 1) * 0.73,
      );
      filter.connect(gain).connect(pan).connect(this.riding);
      this.opponents.push({ engine, gain, pan, filter });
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
      camera?: AudioListenerPose;
      manual?: boolean;
    } = {},
  ) {
    if (!this.ctx || !this.riding) return;
    this.mix();
    const t = this.ctx.currentTime;
    this.riding.gain.setTargetAtTime(active ? 0.65 : 0, t, 0.035);
    if (!b || !active) {
      this.lastBike = null;
      this.tachWarning.reset();
      this.suspensionDetector.reset();
      this.playerEngine.releaseLimiter(t);
      this.opponents.forEach((v) => v.engine.releaseLimiter(t));
      return;
    }
    if (this.lastBike !== b) {
      this.suspensionDetector.reset();
      this.lastGear = b.gear;
      this.lastImpact = b.impactSequence;
      this.wasCrashed = b.crashed;
      this.lastBike = b;
    }
    this.playerEngine.update(
      {
        bike: b.build.bike,
        rpm: b.rpm,
        redline: b.spec.redline,
        throttle,
        shiftTime: b.shiftTime,
        crashed: b.crashed,
      },
      t,
    );
    const slip = slipMix(b.crashed ? 0 : b.slip, b.speed),
      surface = roadSound(!!options.offroad, !!options.wet);
    this.beds.gain.setTargetAtTime(
      slip.bedGain,
      t,
      slip.bedGain < this.beds.gain.value ? 0.065 : 0.28,
    );
    const air = clamp(b.speed / 75, 0, 1),
      rolling = clamp(b.speed / 45, 0, 1);
    const texture =
      0.96 + Math.sin(t * 0.73) * 0.025 + Math.sin(t * 1.17) * 0.015;
    this.wind.gain.setTargetAtTime(air * air * 0.13, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(900 + air * 3500, t, 0.35);
    this.tire.gain.setTargetAtTime(
      slip.strength * 0.105,
      t,
      slip.strength > 0 ? 0.08 : 0.25,
    );
    this.road.gain.setTargetAtTime(rolling * surface.level * texture, t, 0.22);
    this.roadFilter.frequency.setTargetAtTime(surface.cutoff, t, 0.25);
    this.roadFilter.Q.setTargetAtTime(surface.resonance, t, 0.25);
    this.scrape.gain.setTargetAtTime(
      b.crashed ? rolling * 0.15 * texture : 0,
      t,
      0.07,
    );
    const braking =
      !b.crashed && b.speed > 8 ? clamp(options.brake ?? 0, 0, 1) : 0;
    this.brakeNoise.gain.setTargetAtTime(braking * 0.018, t, 0.09);
    this.brake.gain.setTargetAtTime(
      clamp((braking - 0.65) / 0.35, 0, 1) * 0.0045,
      t,
      0.12,
    );
    this.squeal.frequency.setTargetAtTime(
      1800 + clamp(b.speed, 0, 80) * 14,
      t,
      0.1,
    );
    this.ambience.gain.setTargetAtTime(0.006, t, 0.3);
    if (
      this.tachWarning.update(
        b.rpm,
        b.spec.redline,
        !!options.manual,
        b.crashed,
      )
    )
      this.cue("tach");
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
    if (!b.crashed) {
      const hit = this.suspensionDetector.sample(
        b.frontCompressionVelocity,
        b.rearCompressionVelocity,
        b.frontCompression,
        b.rearCompression,
        t,
      );
      if (hit) this.cue("suspension", hit.strength, hit.variation);
    } else this.suspensionDetector.reset();
    const listener = options.camera ?? { x: b.x, z: b.z, heading: b.heading };
    const nearest = (options.opponents ?? [])
      .filter((o) => o !== b)
      .map((o) => ({
        bike: o,
        d: Math.hypot(o.x - listener.x, o.z - listener.z),
      }))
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
      voice.gain.gain.setTargetAtTime(amount * amount * 0.24, t, 0.12);
      if (other) {
        const o = other.bike;
        voice.engine.update(
          {
            bike: o.build.bike,
            rpm: o.rpm,
            redline: o.spec.redline,
            throttle: clamp(0.25 + o.acceleration * 0.055, 0.08, 0.85),
            shiftTime: o.shiftTime,
            crashed: o.crashed,
          },
          t,
        );
        voice.filter.frequency.setTargetAtTime(750 + amount * 4500, t, 0.2);
        voice.pan.pan.setTargetAtTime(cameraPan(o, listener), t, 0.12);
      } else voice.engine.releaseLimiter(t);
    });
  }
  cue(name: SoundCue, strength = 1, variation = 1) {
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
        this.noise(0.18, 0.2 * v, 650, "lowpass");
        this.tone(95, 0.2, 0.15 * v, "sine", 38);
        break;
      case "crash":
        this.noise(0.55, 0.16 * v, 1700, "bandpass");
        this.tone(140, 0.16, 0.055 * v, "triangle", 45);
        break;
      case "suspension":
        this.noise(0.045 + 0.045 * v, 0.025 * v, 650 * variation, "lowpass");
        this.tone(115 * variation, 0.065, 0.035 * v, "sine", 70 * variation);
        break;
      case "tool":
        this.noise(0.045, 0.026, 1700, "bandpass");
        this.tone(190, 0.032, 0.01, "triangle", 110);
        break;
      case "ignition":
        this.noise(0.35, 0.07, 400, "bandpass");
        this.tone(45, 0.5, 0.06, "sawtooth", 115);
        break;
      case "shutdown":
        this.tone(110, 0.3, 0.05, "sawtooth", 30);
        break;
      case "shift":
        this.noise(0.035, 0.045, 1000, "bandpass");
        this.tone(125, 0.042, 0.032, "triangle", 75);
        break;
      case "checkpoint":
        this.tone(930, 0.055, 0.025, "sine", 1100);
        break;
      case "tach":
        this.tone(1450, 0.055, 0.032, "triangle", 1600);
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
        [523, 659, 784].forEach((f, i) =>
          this.tone(f, 0.24, 0.065, "triangle", f, i * 0.105),
        );
        break;
      case "save":
        this.noise(0.03, 0.023, 1300, "bandpass");
        this.noise(0.035, 0.018, 850, "bandpass", 0.065);
        this.tone(170, 0.04, 0.009, "triangle", 110, 0.065);
        break;
      case "error":
        this.tone(155, 0.09, 0.024, "triangle", 95);
        this.noise(0.065, 0.025, 600, "lowpass");
        break;
      case "recover":
        this.noise(0.1, 0.025, 700, "lowpass");
        this.tone(180, 0.065, 0.016, "triangle", 110);
        break;
      case "pause":
        this.noise(0.045, 0.022, 900, "bandpass");
        break;
      case "resume":
        this.noise(0.04, 0.024, 1400, "bandpass");
        break;
      case "camera":
        this.noise(0.025, 0.022, 1900, "bandpass");
        break;
      case "confirm":
        this.noise(0.035, 0.025, 1600, "bandpass");
        this.tone(210, 0.025, 0.008, "triangle", 150);
        break;
      default:
        this.noise(0.025, 0.018, 1400, "bandpass");
        this.tone(190, 0.02, 0.006, "triangle", 140);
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
    start?: number,
    offset?: number,
  ) {
    this.voices.add(source);
    source.onended = () => {
      source.disconnect();
      nodes.forEach((n) => n.disconnect());
      this.voices.delete(source);
    };
    if ("buffer" in source)
      (source as AudioBufferSourceNode).start(start ?? 0, offset ?? 0);
    else source.start(start ?? 0);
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
    delay = 0,
  ) {
    if (!this.audible() || this.voices.size >= this.voiceLimit) return;
    const ctx = this.ctx!,
      source = ctx.createBufferSource(),
      g = ctx.createGain(),
      f = ctx.createBiquadFilter(),
      t = ctx.currentTime + delay;
    source.buffer = this.noiseBuffer;
    f.type = type;
    f.frequency.value = freq;
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    source.connect(f).connect(g).connect(this.master);
    this.track(
      source,
      [f, g],
      t + duration + 0.02,
      t,
      (++this.noiseIndex * 0.137) %
        Math.max(0.01, this.noiseBuffer.duration - duration),
    );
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
    this.playerEngine?.stop();
    this.opponents.forEach((v) => v.engine.stop());
    this.voices.clear();
    this.opponents = [];
    this.lastBike = null;
    if (this.ctx && this.ctx.state !== "closed")
      await this.ctx.close().catch(() => {});
    this.ctx = null;
    this.enabled = false;
  }
}
