import { describe, it, expect } from "vitest";
import {
  ENGINE_PROFILES,
  dbGain,
  slipMix,
  roadSound,
  limiterPulse,
  SuspensionSoundDetector,
} from "../src/systems/AudioDesign";
describe("mechanical engine and mix design", () => {
  it("gives same-firing-rate sport classes genuinely different harmonic stacks", () => {
    const { Superbike: sb, Supersport: ss, Naked: n } = ENGINE_PROFILES;
    expect(sb.firing).toBe(ss.firing);
    expect(sb.edge).not.toEqual(ss.edge);
    expect(sb.body).not.toEqual(ss.body);
    expect(ss.bodyLevel).toBeLessThan(sb.bodyLevel);
    expect(n.bodyLevel).toBeGreaterThan(sb.bodyLevel);
    expect(n.cutoff + n.brightness).toBeLessThan(sb.cutoff + sb.brightness);
    for (const p of Object.values(ENGINE_PROFILES)) {
      expect(p.edge[0]).toBe(0);
      expect(p.body[0]).toBe(0);
      expect(p.response).toBeGreaterThanOrEqual(0.05);
      expect(p.response).toBeLessThanOrEqual(0.15);
      expect(
        [...p.edge, ...p.body].every(
          (x) => Number.isFinite(x) && x >= 0 && x <= 1,
        ),
      ).toBe(true);
    }
  });
  it("smoothly ducks only ambient beds by up to 6dB at meaningful moving slip", () => {
    expect(slipMix(0, 50).bedGain).toBe(1);
    expect(slipMix(1, 0).strength).toBe(0);
    expect(slipMix(0.48, 50).duckDb).toBeCloseTo(-6);
    expect(slipMix(1, 50).bedGain).toBeCloseTo(dbGain(-6));
    let previous = 1;
    for (let i = 0; i <= 100; i++) {
      const m = slipMix(i / 100, 40);
      expect(m.bedGain).toBeLessThanOrEqual(previous);
      expect(m.bedGain).toBeGreaterThanOrEqual(0.5);
      previous = m.bedGain;
    }
  });
  it("gives asphalt, gravel and water different spectral targets, with gravel priority", () => {
    expect(roadSound(false, false).cutoff).toBeLessThan(
      roadSound(false, true).cutoff,
    );
    expect(roadSound(false, true).cutoff).toBeLessThan(
      roadSound(true, false).cutoff,
    );
    expect(roadSound(true, true)).toEqual(roadSound(true, false));
  });
  it("varies limiter cuts without allowing overlapping/unbounded pulse durations", () => {
    const pulses = Array.from({ length: 50 }, (_, i) => limiterPulse(i));
    expect(new Set(pulses.map((p) => p.interval)).size).toBeGreaterThan(3);
    for (const p of pulses) {
      expect(p.duration + 0.01).toBeLessThan(p.interval);
      expect(p.depth).toBeGreaterThan(0);
      expect(p.depth).toBeLessThan(0.25);
      expect(p.interval).toBeGreaterThan(0.08);
    }
  });
});
describe("suspension sound event detector", () => {
  it("ignores chatter and does not retrigger just because velocity remains high", () => {
    const d = new SuspensionSoundDetector();
    for (let i = 0; i < 100; i++)
      expect(d.sample(0.05, -0.06, 0.04, 0.04, i * 0.02)).toBeNull();
    expect(d.sample(0.7, 0, 0.08, 0.04, 2)).toBeNull();
    const hit = d.sample(0.7, 0, 0.08, 0.04, 2.04);
    expect(hit!.strength).toBeGreaterThan(0.5);
    for (let i = 0; i < 100; i++)
      expect(d.sample(0.7, 0, 0.08, 0.04, 2.06 + i * 0.02)).toBeNull();
  });
  it("uses independent axle cooldowns and merges closely spaced hits", () => {
    const d = new SuspensionSoundDetector();
    d.sample(0.7, 0, 0.08, 0.04, 0);
    d.sample(0, 0.7, 0.08, 0.08, 0.016);
    const combined = d.sample(0, 0, 0.08, 0.08, 0.04)!;
    const solo = new SuspensionSoundDetector();
    solo.sample(0.7, 0, 0.08, 0.04, 0);
    const one = solo.sample(0, 0, 0.08, 0.04, 0.04)!;
    expect(combined.strength).toBeGreaterThan(one.strength);
    expect(d.sample(0.9, 0, 0.08, 0.08, 0.12)).toBeNull(); // Front still cooling down.
    d.sample(0, 0, 0.08, 0.08, 0.34);
    d.sample(0, 0.9, 0.08, 0.09, 0.35);
    expect(d.sample(0, 0, 0.08, 0.09, 0.39)).not.toBeNull();
  });
  it("scales strength, detects top-out only near full extension and resets cleanly", () => {
    const hit = (velocity: number, travel = 0.07) => {
      const d = new SuspensionSoundDetector();
      d.sample(velocity, 0, travel, 0.04, 0);
      return d.sample(0, 0, travel, 0.04, 0.04);
    };
    expect(hit(0.9)!.strength).toBeGreaterThan(hit(0.25)!.strength);
    expect(hit(-0.5)).toBeNull();
    expect(hit(-0.5, 0.004)).not.toBeNull();
    const d = new SuspensionSoundDetector();
    d.sample(0.8, 0, 0.1, 0.04, 0);
    d.reset();
    expect(d.sample(0, 0, 0.04, 0.04, 1)).toBeNull();
  });
});
