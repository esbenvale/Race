import type { BikeClass } from "../core/config";
import { clamp } from "../core/math";
import { ENGINE_PROFILES, limiterPulse } from "./AudioDesign";
export interface EngineFrame {
  bike: BikeClass;
  rpm: number;
  redline: number;
  throttle: number;
  shiftTime: number;
  crashed: boolean;
}
const waves = new WeakMap<
  BaseAudioContext,
  Map<BikeClass, [PeriodicWave, PeriodicWave]>
>();
/** Fixed two-oscillator engine plus restrained intake noise. Used by the player
 * and the two nearest rivals; native periodic waves encode each harmonic stack.
 * BaseAudioContext also permits reproducible OfflineAudioContext auditions. */
export class EngineVoice {
  readonly edge: OscillatorNode;
  readonly body: OscillatorNode;
  readonly edgeGain: GainNode;
  readonly bodyGain: GainNode;
  readonly filter: BiquadFilterNode;
  readonly bodyFilter: BiquadFilterNode;
  readonly gate: GainNode;
  readonly intake: GainNode;
  private intakeSource: AudioBufferSourceNode;
  private intakeFilter: BiquadFilterNode;
  private kind: BikeClass | null = null;
  private nextCut = 0;
  private cutIndex = 0;
  limiting = false;
  scheduledCuts = 0;
  constructor(
    readonly ctx: BaseAudioContext,
    destination: AudioNode,
    noise: AudioBuffer,
    offset = 0,
  ) {
    this.edge = ctx.createOscillator();
    this.body = ctx.createOscillator();
    this.edgeGain = ctx.createGain();
    this.bodyGain = ctx.createGain();
    this.edgeGain.gain.value = this.bodyGain.gain.value = 0;
    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.bodyFilter = ctx.createBiquadFilter();
    this.bodyFilter.type = "lowpass";
    this.bodyFilter.Q.value = 0.5;
    this.gate = ctx.createGain();
    this.gate.gain.value = 1;
    this.gate.connect(destination);
    this.edge.connect(this.edgeGain).connect(this.filter).connect(this.gate);
    this.body
      .connect(this.bodyGain)
      .connect(this.bodyFilter)
      .connect(this.gate);
    this.intake = ctx.createGain();
    this.intake.gain.value = 0;
    this.intakeFilter = ctx.createBiquadFilter();
    this.intakeFilter.type = "bandpass";
    this.intakeFilter.Q.value = 0.6;
    this.intakeSource = ctx.createBufferSource();
    this.intakeSource.buffer = noise;
    this.intakeSource.loop = true;
    this.intakeSource
      .connect(this.intakeFilter)
      .connect(this.intake)
      .connect(this.gate);
    this.edge.start();
    this.body.start();
    this.intakeSource.start(0, offset % noise.duration);
  }
  private select(kind: BikeClass) {
    if (kind === this.kind) return;
    let bank = waves.get(this.ctx);
    if (!bank) {
      bank = new Map();
      waves.set(this.ctx, bank);
    }
    let pair = bank.get(kind);
    if (!pair) {
      const make = (harmonics: readonly number[]) =>
        this.ctx.createPeriodicWave(
          new Float32Array(harmonics.length),
          new Float32Array(harmonics),
        );
      const p = ENGINE_PROFILES[kind];
      pair = [make(p.edge), make(p.body)];
      bank.set(kind, pair);
    }
    this.edge.setPeriodicWave(pair[0]);
    this.body.setPeriodicWave(pair[1]);
    this.kind = kind;
  }
  update(frame: EngineFrame, time = this.ctx.currentTime) {
    const starting = this.kind === null;
    this.select(frame.bike);
    const p = ENGINE_PROFILES[frame.bike];
    const rpm = Number.isFinite(frame.rpm)
      ? clamp(frame.rpm, 600, 20000)
      : 1500;
    const load = clamp(frame.throttle, 0, 1),
      rev = clamp(rpm / frame.redline, 0, 1),
      frequency = (rpm / 60) * p.firing;
    // This is the single pitch smoothing stage; no queued/fake RPM delay.
    if (starting) {
      this.edge.frequency.setValueAtTime(frequency, time);
      this.body.frequency.setValueAtTime(frequency * 0.5, time);
    }
    this.edge.frequency.setTargetAtTime(frequency, time, p.response);
    this.body.frequency.setTargetAtTime(frequency * 0.5, time, p.response);
    const shift = 1 - 0.5 * clamp(frame.shiftTime / 0.18, 0, 1);
    const idle =
      (1 - clamp((rpm - 1500) / 2000, 0, 1)) *
      (Math.sin(time * 13.7) * 0.012 + Math.sin(time * 19.1) * 0.008);
    const power = frame.crashed ? 0.13 : shift * (1 + idle);
    this.edgeGain.gain.setTargetAtTime(
      p.edgeLevel * (0.38 + 0.62 * load) * power,
      time,
      0.045,
    );
    this.bodyGain.gain.setTargetAtTime(
      p.bodyLevel * (0.65 + 0.35 * load) * power,
      time,
      0.07,
    );
    this.filter.frequency.setTargetAtTime(
      p.cutoff + p.brightness * (0.22 + 0.78 * load) * (0.35 + 0.65 * rev),
      time,
      0.09,
    );
    this.filter.Q.setTargetAtTime(p.resonance, time, 0.12);
    this.bodyFilter.frequency.setTargetAtTime(
      frame.bike === "Naked" ? 950 : frame.bike === "Supersport" ? 650 : 1200,
      time,
      0.12,
    );
    this.intakeFilter.frequency.setTargetAtTime(650 + rev * 1400, time, 0.16);
    this.intake.gain.setTargetAtTime(p.intake * load * power, time, 0.12);
    const limiting =
      !frame.crashed &&
      frame.shiftTime <= 0.01 &&
      load > (this.limiting ? 0.4 : 0.5) &&
      rpm > frame.redline * (this.limiting ? 0.965 : 0.985);
    if (!limiting) {
      this.releaseLimiter(time);
      return;
    }
    if (!this.limiting) {
      this.limiting = true;
      this.nextCut = time + 0.008;
      this.cutIndex = 0;
    }
    // Small lookahead tolerates normal frame jitter. No timers or transient
    // oscillators; curves are cancelled immediately on shifts/pause/recovery.
    while (this.nextCut < time + 0.12) {
      if (this.nextCut < time) this.nextCut = time + 0.004;
      const pulse = limiterPulse(this.cutIndex++),
        start = this.nextCut;
      this.gate.gain.setValueAtTime(1, start);
      this.gate.gain.linearRampToValueAtTime(pulse.depth, start + 0.004);
      this.gate.gain.setValueAtTime(pulse.depth, start + pulse.duration);
      this.gate.gain.linearRampToValueAtTime(1, start + pulse.duration + 0.006);
      this.nextCut += pulse.interval;
      this.scheduledCuts++;
    }
  }
  releaseLimiter(time = this.ctx.currentTime) {
    if (!this.limiting) return;
    this.gate.gain.cancelScheduledValues(time);
    this.gate.gain.setValueAtTime(this.gate.gain.value, time);
    this.gate.gain.setTargetAtTime(1, time, 0.008);
    this.limiting = false;
    this.nextCut = 0;
  }
  stop() {
    for (const source of [this.edge, this.body, this.intakeSource]) {
      try {
        source.stop();
      } catch {
        /* Already stopped. */
      }
      source.disconnect();
    }
    for (const node of [
      this.edgeGain,
      this.bodyGain,
      this.filter,
      this.bodyFilter,
      this.intake,
      this.intakeFilter,
      this.gate,
    ])
      node.disconnect();
  }
}
