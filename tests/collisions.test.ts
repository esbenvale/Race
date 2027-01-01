import { RouteEvents } from "../src/world/RouteEvents";
import { it, expect } from "vitest";
import { CollisionWorld } from "../src/physics/CollisionWorld";
import { Track, TRACKS } from "../src/world/Track";
import { Motorcycle } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
import { RacerAI } from "../src/systems/AI";
import { LapTracker } from "../src/systems/Race";
it("Rapier resolves a high-speed chassis impact against the circuit guardrail", async () => {
  const world = new CollisionWorld();
  await world.init();
  const track = new Track(TRACKS[0]),
    p = track.at(0.05),
    b = new Motorcycle({ ...DEFAULT_BUILD });
  b.reset(
    p.position.x + p.normal.x * (track.info.width / 2 + 1),
    p.position.y,
    p.position.z + p.normal.z * (track.info.width / 2 + 1),
    Math.atan2(p.normal.x, p.normal.z),
  );
  b.speed = 35;
  world.setup(track, [b]);
  for (let i = 0; i < 100; i++) {
    b.snapshot();
    b.x += (Math.sin(b.heading) * b.speed) / 120;
    b.z += (Math.cos(b.heading) * b.speed) / 120;
    world.step(1 / 120);
  }
  const offset = track.nearest(b.x, b.z).distance;
  expect(Math.abs(offset)).toBeLessThan(track.info.width / 2 + 3.5);
  expect(b.speed).toBeLessThan(10);
  expect(b.crashed).toBe(true);
  world.dispose();
});
it.each([false, true])(
  "a five-bike AI grid can race with Rapier contacts and checkpoint progression (work zones: %s)",
  async (enabled) => {
    const world = new CollisionWorld();
    await world.init();
    const track = new Track(TRACKS[0]);
    const bikes = Array.from({ length: 5 }, (_, i) => {
      const b = new Motorcycle({ ...DEFAULT_BUILD }),
        p = track.at(1 - (10 + i * 5) / track.length),
        side = i % 2 ? 2.4 : -2.4;
      b.reset(
        p.position.x + p.normal.x * side,
        p.position.y,
        p.position.z + p.normal.z * side,
        Math.atan2(p.tangent.x, p.tangent.z),
      );
      return b;
    });
    const ais = bikes.map(
        (b, i) => new RacerAI(b, 0.88 - i * 0.024, 0.7, "AI" + i),
      ),
      trackers = bikes.map((b) => new LapTracker(track.nearest(b.x, b.z).t, 1));
    const events = new RouteEvents(track, enabled);
    world.setup(track, bikes, undefined, undefined, events);
    let crashes = 0;
    for (
      let step = 0;
      step < 150 * 120 && !trackers.every((t) => t.finished);
      step++
    ) {
      const dt = 1 / 120;
      for (let i = 0; i < bikes.length; i++) {
        const b = bikes[i],
          road = track.nearest(b.x, b.z, ais[i].hint);
        b.step(
          dt,
          ais[i].drive(dt, track, bikes, 0, 0, events),
          road,
          track.info.width,
        );
        if (b.crashed) {
          crashes++;
          const p = track.nearest(b.x, b.z);
          b.reset(
            p.position.x,
            p.position.y,
            p.position.z,
            Math.atan2(p.tangent.x, p.tangent.z),
          );
          trackers[i].validLap = false;
        }
      }
      world.step(dt);
      events.contact(bikes, step * dt);
      bikes.forEach((b, i) => {
        const p = track.nearest(b.x, b.z, ais[i].hint);
        b.y = track.groundAt(p);
        trackers[i].update(p.t, p.distance, track.info.width, step * dt);
      });
    }
    console.log("Rapier grid race", {
      finished: trackers.filter((t) => t.finished).length,
      crashes,
    });
    expect(trackers.filter((t) => t.finished).length).toBeGreaterThanOrEqual(3);
    expect(bikes.every((b) => Number.isFinite(b.x + b.z + b.speed))).toBe(true);
    world.dispose();
  },
  30000,
);
