import { it, expect } from "vitest";
import { Track, TRACKS } from "../src/world/Track";
import { Motorcycle } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
import { RacerAI } from "../src/systems/AI";
import { LapTracker } from "../src/systems/Race";
it.each(TRACKS)(
  "AI navigates $name and completes valid laps",
  (info) => {
    const track = new Track(info),
      b = new Motorcycle({ ...DEFAULT_BUILD }),
      start = track.at(0.99);
    b.reset(
      start.position.x,
      start.position.y,
      start.position.z,
      Math.atan2(start.tangent.x, start.tangent.z),
    );
    const ai = new RacerAI(b, 0.85, 0.8, "Test"),
      tracker = new LapTracker(0.99, 2);
    let maxOffset = 0,
      crashes = 0;
    for (
      let i = 0;
      i < Math.max(300, track.length / 10 + 60) * 120 && !tracker.finished;
      i++
    ) {
      const dt = 1 / 120,
        road = track.nearest(b.x, b.z, ai.hint);
      const c = ai.drive(
        dt,
        track,
        [b],
        tracker.progress(road.t),
        tracker.progress(road.t),
      );
      b.step(dt, c, road, info.width);
      const p = track.nearest(b.x, b.z, ai.hint);
      maxOffset = Math.max(maxOffset, Math.abs(p.distance));
      tracker.update(p.t, p.distance, info.width, i * dt);
      if (b.crashed) {
        crashes++;
        break;
      }
    }
    console.log(info.id, {
      completed: tracker.completed,
      next: tracker.next,
      offset: maxOffset,
      crashes,
      speed: b.speed,
      lean: b.lean,
      slide: b.slideTime,
    });
    expect(crashes).toBe(0);
    expect(maxOffset).toBeLessThan(info.width / 2 + 1);
    expect(tracker.completed).toBe(2);
  },
  20000,
);
