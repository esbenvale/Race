import { clamp } from "../core/math";
import type { BikeClass } from "../core/config";
/** Fictional class signatures, not a claim that chassis class determines a real
 * engine's cylinder layout. Harmonics are relative amplitudes, not extra voices. */
export interface EngineProfile {
  readonly firing: number;
  readonly edge: readonly number[];
  readonly body: readonly number[];
  readonly edgeLevel: number;
  readonly bodyLevel: number;
  readonly cutoff: number;
  readonly brightness: number;
  readonly resonance: number;
  readonly response: number;
  readonly intake: number;
}
export const ENGINE_PROFILES: Readonly<Record<BikeClass, EngineProfile>> = {
  Superbike: {
    firing: 2,
    edge: [0, 1, 0.48, 0.3, 0.22, 0.16, 0.12, 0.075, 0.04],
    body: [0, 1, 0.28, 0.16, 0.08],
    edgeLevel: 0.19,
    bodyLevel: 0.105,
    cutoff: 950,
    brightness: 3300,
    resonance: 0.68,
    response: 0.06,
    intake: 0.009,
  },
  Supersport: {
    firing: 2,
    edge: [0, 0.78, 0.18, 0.46, 0.12, 0.23, 0.055, 0.1],
    body: [0, 1, 0.16, 0.045],
    edgeLevel: 0.153,
    bodyLevel: 0.057,
    cutoff: 1350,
    brightness: 3000,
    resonance: 1.05,
    response: 0.055,
    intake: 0.006,
  },
  Naked: {
    firing: 1.5,
    edge: [0, 1, 0.62, 0.15, 0.2, 0.06, 0.035],
    body: [0, 1, 0.42, 0.22, 0.1],
    edgeLevel: 0.13,
    bodyLevel: 0.14,
    cutoff: 680,
    brightness: 1800,
    resonance: 0.58,
    response: 0.085,
    intake: 0.012,
  },
};
export const dbGain = (db: number) => Math.pow(10, db / 20);
export function slipMix(slip: number, speed: number) {
  const x = clamp((slip - 0.08) / 0.4, 0, 1),
    strength = x * x * (3 - 2 * x) * clamp((speed - 3) / 6, 0, 1);
  return { strength, duckDb: -6 * strength, bedGain: dbGain(-6 * strength) };
}
export function roadSound(offroad: boolean, wet: boolean) {
  return offroad
    ? { level: 0.065, cutoff: 3800, resonance: 0.68 }
    : wet
      ? { level: 0.045, cutoff: 2300, resonance: 0.5 }
      : { level: 0.024, cutoff: 1200, resonance: 0.55 };
}
/** Unequal combustion cuts in the engine's existing signal, never a new beep. */
export function limiterPulse(index: number) {
  const rhythm = [0.0, 0.65, 0.22, 1, 0.4, 0.12, 0.8];
  const v = rhythm[index % rhythm.length];
  return {
    interval: 0.088 + v * 0.026,
    duration: 0.026 + v * 0.012,
    depth: 0.12 + v * 0.07,
  };
}
export interface SuspensionHit {
  strength: number;
  variation: number;
}
/** Rising-event detector with independent axle cooldowns and a 35ms merge
 * window. Holding a high velocity must not become a repeating knock loop. */
export class SuspensionSoundDetector {
  private armed = [true, true];
  private last = [-10, -10];
  private pending: { time: number; strength: number } | null = null;
  private sequence = 0;
  reset() {
    this.armed.fill(true);
    this.last.fill(-10);
    this.pending = null;
  }
  sample(
    frontVelocity: number,
    rearVelocity: number,
    frontTravel: number,
    rearTravel: number,
    time: number,
  ): SuspensionHit | null {
    let ready: SuspensionHit | null = null;
    if (this.pending && time - this.pending.time >= 0.035) {
      ready = {
        strength: this.pending.strength,
        variation: [0.97, 1.02, 0.99, 1.035, 1][this.sequence++ % 5],
      };
      this.pending = null;
    }
    const velocities = [frontVelocity, rearVelocity],
      travels = [frontTravel, rearTravel];
    for (let i = 0; i < 2; i++) {
      const v = Number.isFinite(velocities[i]) ? velocities[i] : 0;
      if (Math.abs(v) < 0.075) this.armed[i] = true;
      const endStop =
        (travels[i] > 0.122 && v > 0.12) || (travels[i] < 0.006 && v < -0.18);
      if (
        !this.armed[i] ||
        time - this.last[i] < 0.32 ||
        !(v > 0.18 || endStop)
      )
        continue;
      this.armed[i] = false;
      this.last[i] = time;
      const strength = clamp(
        (Math.abs(v) - 0.12) / 0.8 + (endStop ? 0.25 : 0),
        0.14,
        1,
      );
      if (this.pending)
        this.pending.strength = clamp(
          Math.max(this.pending.strength, strength) +
            0.2 * Math.min(this.pending.strength, strength),
          0,
          1,
        );
      else this.pending = { time, strength };
    }
    return ready;
  }
}
