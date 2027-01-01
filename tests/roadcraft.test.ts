import { Group } from "three";
import { createCircuitDetails } from "../src/world/CircuitDetails";
import { Heightfield } from "../src/world/Heightfield";
import { WorldStream } from "../src/world/WorldStream";
import { describe, it, expect } from "vitest";
import { Track, TRACKS } from "../src/world/Track";
import { RouteEvents } from "../src/world/RouteEvents";
import { ROUTE_IDENTITIES, sectorName } from "../src/world/RouteIdentity";
import { DEFAULT_BUILD } from "../src/core/config";
import { Motorcycle } from "../src/physics/Motorcycle";
import { RacerAI } from "../src/systems/AI";
import { Replay, ReplayClock } from "../src/systems/Replay";
import { LapTracker } from "../src/systems/Race";
import { CollisionWorld } from "../src/physics/CollisionWorld";
function place(track: Track, t: number, offset = 0, speed = 25) {
  const p = track.at(t),
    b = new Motorcycle({ ...DEFAULT_BUILD });
  b.reset(
    p.position.x + p.normal.x * offset,
    p.position.y,
    p.position.z + p.normal.z * offset,
    Math.atan2(p.tangent.x, p.tangent.z),
  );
  b.speed = speed;
  return b;
}
describe("roadcraft race decisions", () => {
  it("commits to a clear passing corridor and does not flip with small lead movements", () => {
    const track = new Track(TRACKS[0]),
      b = place(track, 0.02, 0, 30),
      lead = place(track, 0.02 + 15 / track.length, 0, 24),
      ai = new RacerAI(b, 0.85, 0.8, "Test");
    ai.drive(0.12, track, [b, lead], 0, 0);
    expect(ai.tactic).toMatch(/Pass/);
    const initial = ai.tactic;
    for (let i = 0; i < 12; i++) {
      lead.x += i % 2 ? 0.08 : -0.08;
      ai.drive(0.12, track, [b, lead], 0, 0);
      expect(ai.tactic).toBe(initial);
    }
    expect(Math.abs(ai.offset)).toBeGreaterThan(1.5);
    expect(Math.abs(ai.offset)).toBeLessThan(track.info.width / 2 - 2);
  });
  it("follows instead of diving into occupied passing corridors", () => {
    const track = new Track(TRACKS[0]),
      b = place(track, 0.02, 0, 30),
      lead = place(track, 0.02 + 10 / track.length, 0, 20);
    const sides = [-2.8, 2.8].map((v) =>
        place(track, 0.02 + 5 / track.length, v, 27),
      ),
      ai = new RacerAI(b, 0.85, 0.8, "Test");
    const c = ai.drive(0.2, track, [b, lead, ...sides], 0, 0);
    expect(ai.tactic).toBe("Follow");
    expect(c.brake).toBeGreaterThan(0);
    expect(ai.offset).toBe(0);
  });
  it("has distinct patience thresholds without extra physics privileges", () => {
    const track = new Track(TRACKS[0]),
      b = place(track, 0.02, 0, 25),
      lead = place(track, 0.02 + 15 / track.length, 0, 25);
    const fast = new RacerAI(b, 0.85, 0.85, "Attack"),
      patient = new RacerAI(b, 0.85, 0.5, "Patient");
    fast.drive(0.2, track, [b, lead], 0, 0);
    patient.drive(0.2, track, [b, lead], 0, 0);
    expect(fast.tactic).toMatch(/Pass/);
    expect(patient.tactic).toBe("Follow");
    expect(fast.personality).not.toBe(patient.personality);
    expect(fast.rubber).toBeGreaterThanOrEqual(0.95);
    expect(fast.rubber).toBeLessThanOrEqual(1.05);
  });
});
describe("readable deterministic work zones", () => {
  it.each(TRACKS)(
    "keeps $name deterministic, sparse, clear of the start and with an open corridor",
    (info) => {
      const track = new Track(info),
        a = new RouteEvents(track),
        b = new RouteEvents(track);
      expect(a.obstacles).toEqual(b.obstacles);
      expect(a.zones).toHaveLength(2);
      for (const zone of a.zones) {
        expect(zone.t * track.length).toBeGreaterThan(180);
        for (const o of zone.obstacles) {
          expect(Math.abs(o.offset) - o.halfWidth).toBeGreaterThanOrEqual(
            info.width / 2 - 3,
          );
        }
      }
      expect(a.warning(a.zones[0].t - 120 / track.length)).toContain(
        "ROADWORKS",
      );
      expect(new RouteEvents(track, false).obstacles).toHaveLength(0);
      const owner = new Group(),
        stream = new WorldStream(owner);
      owner.add(createCircuitDetails(track, new Heightfield(track), stream));
      expect(stream.chunks.some((c) => c.id === "signature-landmark")).toBe(
        true,
      );
      const sectorBoards = stream.chunks.filter((c) =>
        /^marker:.*:S[123] ·/.test(c.id),
      );
      expect(sectorBoards).toHaveLength(3);
      stream.dispose();
      expect(ROUTE_IDENTITIES[info.id].landmark.length).toBeGreaterThan(4);
      expect(sectorName(info.id, 0.7)).toContain("S3");
    },
    // Endurance maps build the full production heightfield. This is a
    // correctness check, not a five-second performance benchmark on shared CI.
    30_000,
  );
  it("sweeps fast cone hits once, with mild speed loss and reversible visual timestamps", () => {
    const track = new Track(TRACKS[0]),
      events = new RouteEvents(track),
      cone = events.obstacles.find((o) => o.kind === "cone")!,
      b = place(track, cone.t, cone.offset, 50);
    b.previous.x = cone.x - Math.sin(cone.yaw) * 4;
    b.previous.z = cone.z - Math.cos(cone.yaw) * 4;
    b.x = cone.x + Math.sin(cone.yaw) * 4;
    b.z = cone.z + Math.cos(cone.yaw) * 4;
    events.contact([b], 2);
    expect(events.hits.get(cone.id)).toBe(2);
    expect(b.speed).toBeCloseTo(48.5);
    expect(b.crashed).toBe(false);
    events.contact([b], 3);
    expect(b.speed).toBeCloseTo(48.5);
  });
  it("AI chooses the open corridor before a closure, not a pass toward the barrier", () => {
    const track = new Track(TRACKS[0]),
      events = new RouteEvents(track),
      zone = events.zones[0],
      b = place(track, zone.t - 80 / track.length),
      ai = new RacerAI(b, 0.85, 0.8, "Test");
    for (let i = 0; i < 80; i++) ai.drive(1 / 60, track, [b], 0, 0, events);
    expect(ai.tactic).toBe("Roadworks");
    expect(Math.sign(ai.offset)).toBe(-zone.side);
  });
  it("solid barrier shape collides with CCD rather than behaving like decoration", async () => {
    const track = new Track(TRACKS[0]),
      events = new RouteEvents(track),
      barrier = events.obstacles.find((o) => o.kind === "barrier")!,
      b = place(track, barrier.t, barrier.offset, 40),
      world = new CollisionWorld();
    b.x = barrier.x - Math.sin(b.heading) * 8;
    b.z = barrier.z - Math.cos(b.heading) * 8;
    b.snapshot();
    await world.init();
    world.setup(track, [b], undefined, undefined, events);
    try {
      for (let i = 0; i < 60 && !b.crashed; i++) {
        b.snapshot();
        b.x += (Math.sin(b.heading) * b.speed) / 120;
        b.z += (Math.cos(b.heading) * b.speed) / 120;
        world.step(1 / 120);
      }
      expect(b.impactSequence).toBeGreaterThan(0);
      expect(b.speed).toBeLessThan(35);
    } finally {
      world.dispose();
    }
  });
  it.each(TRACKS)(
    "AI clears both $name closures using the ordinary solver",
    (info) => {
      const track = new Track(info),
        events = new RouteEvents(track);
      for (const zone of events.zones) {
        const start = (zone.t - 150 / track.length + 1) % 1,
          b = place(track, start, 0, 0),
          ai = new RacerAI(b, 0.85, 0.8, "Test");
        let minClearance = Infinity,
          passed = false;
        for (let i = 0; i < 120 * 32; i++) {
          const road = track.nearest(b.x, b.z, ai.hint),
            c = ai.drive(1 / 120, track, [b], 0, 0, events);
          b.step(1 / 120, c, road, info.width);
          for (const o of zone.obstacles)
            if (o.kind === "barrier")
              minClearance = Math.min(
                minClearance,
                Math.hypot(b.x - o.x, b.z - o.z),
              );
          if (
            ((road.t - zone.t + 1) % 1) * track.length > 35 &&
            ((road.t - zone.t + 1) % 1) * track.length < 100
          ) {
            passed = true;
            break;
          }
        }
        expect(passed).toBe(true);
        expect(b.crashed).toBe(false);
        expect(minClearance).toBeGreaterThan(1.8);
      }
    },
  );
});
describe("line lab replay and lap explanations", () => {
  it("rejects a missed-checkpoint lap explicitly and restarts validation at the line", () => {
    const r = new LapTracker(0.99, 1);
    r.update(0, 0, 15, 0);
    r.lastT = 0.99;
    r.next = 4;
    r.update(0.01, 0, 15, 40);
    expect(r.rejectedLaps).toBe(1);
    expect(r.lastRejection).toContain("checkpoint 5");
    expect(r.next).toBe(1);
    expect(r.completed).toBe(0);
    expect(r.validLap).toBe(true);
  });

  it("interpolates pose, wraps heading and restores recorded inputs on arbitrary seeks", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD }),
      r = new Replay(1);
    b.heading = Math.PI - 0.1;
    b.x = 2;
    b.brakeInput = 0.2;
    r.record(0.05, [b]);
    b.heading = -Math.PI + 0.1;
    b.x = 4;
    b.brakeInput = 0.8;
    b.throttleInput = 0;
    r.record(0.05, [b]);
    r.apply(0.025, [b]);
    expect(b.x).toBeCloseTo(3);
    expect(Math.abs(b.heading)).toBeCloseTo(Math.PI);
    expect(b.brakeInput).toBeCloseTo(0.5);
    r.apply(999, [b]);
    expect(b.x).toBeCloseTo(4);
    r.apply(-5, [b]);
    expect(b.x).toBeCloseTo(2);
    r.apply(NaN, [b]);
    expect(b.x).toBeCloseTo(2);
  });
  it("pauses, slows down, clamps seeks, and stops at the end without wrapping", () => {
    const c = new ReplayClock();
    c.rate = 0.25;
    c.advance(2, 5);
    expect(c.time).toBe(0.5);
    c.paused = true;
    c.advance(3, 5);
    expect(c.time).toBe(0.5);
    c.seek(99, 5);
    expect(c.time).toBe(5);
    c.seek(-5, 5);
    expect(c.time).toBe(0);
    c.paused = false;
    c.rate = 2;
    c.advance(9, 5);
    expect(c.time).toBe(5);
    expect(c.paused).toBe(true);
  });
  it("bounds highlight markers and ignores recording after capacity", () => {
    const b = new Motorcycle({ ...DEFAULT_BUILD }),
      r = new Replay(1);
    for (let i = 0; i < 600; i++) r.mark("Test");
    expect(r.markers).toHaveLength(512);
    r.count = r.capacity;
    r.record(1, [b]);
    expect(r.count).toBe(r.capacity);
    expect(r.duration).toBe(0);
  });
  it("explains track-limit and recovery invalidation", () => {
    const r = new LapTracker(0.99, 1);
    r.update(0, 0, 15, 0);
    r.update(0.01, 12, 15, 1);
    expect(r.invalidReason).toBe("Track limits");
    r.invalidate("Recovery used");
    expect(r.validLap).toBe(false);
    expect(r.invalidReason).toBe("Recovery used");
  });
});
