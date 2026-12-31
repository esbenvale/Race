import { describe, it, expect } from "vitest";
import { LapTracker, rankEntries } from "../src/systems/Race";
import { Replay } from "../src/systems/Replay";
import { Motorcycle } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
const driveLap = (r: LapTracker, lap: number, lateral = 0) => {
  for (let i = 0; i <= 160; i++) {
    const t = (i / 160) % 1;
    r.update(t, lateral, 15, lap * 80 + i * 0.5);
  }
};
describe("race progression", () => {
  it("requires all checkpoints, completes laps and records timing", () => {
    const r = new LapTracker(0.99, 3);
    r.update(0, 0, 15, 0);
    for (let lap = 0; lap < 3; lap++) driveLap(r, lap);
    expect(r.completed).toBe(3);
    expect(r.finished).toBe(true);
    expect(r.best).toBeCloseTo(80);
    expect(r.lapTimes).toHaveLength(3);
  });
  it("cannot shortcut directly to the finish", () => {
    const r = new LapTracker(0.99, 1);
    r.update(0, 0, 15, 0);
    r.update(0.9, 0, 15, 20);
    r.update(0.99, 0, 15, 21);
    r.update(0.01, 0, 15, 22);
    expect(r.completed).toBe(0);
    expect(r.next).toBe(1);
  });
  it("rejects reverse-direction checkpoint crossings", () => {
    const r = new LapTracker(0.1, 1);
    r.next = 1;
    r.started = true;
    r.update(0.05, 0, 15, 1);
    expect(r.next).toBe(1);
  });
  it("invalidates laps outside the course", () => {
    const r = new LapTracker(0.99, 1);
    r.update(0, 0, 15, 0);
    driveLap(r, 0, 12);
    expect(r.finished).toBe(false);
    expect(r.completed).toBe(0);
  });
  it("ranks finished riders by finish time, others by checkpoint progress", () => {
    const a = new LapTracker(0.2, 3),
      b = new LapTracker(0.8, 3);
    a.started = b.started = true;
    a.completed = 2;
    b.completed = 1;
    const rows = rankEntries([
      { name: "A", tracker: a, t: 0.2, player: true },
      { name: "B", tracker: b, t: 0.8, player: false },
    ]);
    expect(rows[0].name).toBe("A");
  });
  it("replay is bounded and restores vehicle pose", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD }),
      r = new Replay(1);
    b.x = 42;
    b.speed = 20;
    r.record(0.05, [b]);
    b.x = 0;
    r.apply(0, [b]);
    expect(b.x).toBe(42);
    expect(b.speed).toBe(20);
    expect(r.count).toBe(1);
  });
});
