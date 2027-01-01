import { afterEach, describe, expect, it, vi } from "vitest";
import * as T from "three";
import { Input } from "../src/systems/Input";
import { Motorcycle, NO_INPUT } from "../src/physics/Motorcycle";
import { DEFAULT_BUILD } from "../src/core/config";
import type { RoadPoint } from "../src/world/Track";

afterEach(() => vi.unstubAllGlobals());
describe("human controls follow the screen, not world X", () => {
  for (const source of ["keyboard", "touch", "gamepad"] as const)
    for (const direction of [-1, 1])
      for (const heading of [0, 1.2, Math.PI]) {
        it(`${source} ${direction < 0 ? "left" : "right"} projects correctly at heading ${heading}`, () => {
          vi.stubGlobal("window", new EventTarget());
          vi.stubGlobal(
            "document",
            Object.assign(new EventTarget(), { querySelectorAll: () => [] }),
          );
          vi.stubGlobal("navigator", {
            getGamepads: () =>
              source === "gamepad"
                ? [{ connected: true, axes: [direction], buttons: [] }]
                : [],
          });
          const input = new Input();
          if (source === "keyboard")
            input.keys.add(direction < 0 ? "ArrowLeft" : "ArrowRight");
          if (source === "touch")
            input.touch[direction < 0 ? "left" : "right"] = 1;
          const bike = new Motorcycle({ ...DEFAULT_BUILD }),
            straight = new Motorcycle({ ...DEFAULT_BUILD });
          bike.heading = straight.heading = heading;
          bike.speed = straight.speed = 25;
          const forward = new T.Vector3(
            Math.sin(heading),
            0,
            Math.cos(heading),
          );
          const camera = new T.PerspectiveCamera(60, 1.5, 0.1, 1000);
          camera.position.copy(forward).multiplyScalar(-6);
          camera.position.y = 2;
          camera.lookAt(forward.clone().multiplyScalar(30));
          camera.updateMatrixWorld();
          const road: RoadPoint = {
            position: new T.Vector3(),
            tangent: forward,
            normal: new T.Vector3(forward.z, 0, -forward.x),
            bank: 0,
            curvature: 0,
            index: 0,
            t: 0,
            distance: 0,
          };
          for (let i = 0; i < 120; i++) {
            bike.step(
              1 / 120,
              { ...input.sample(1 / 120), assisted: true },
              road,
              15,
            );
            straight.step(1 / 120, NO_INPUT, road, 15);
          }
          const turnX = new T.Vector3(bike.x, 0.7, bike.z).project(camera).x;
          const straightX = new T.Vector3(straight.x, 0.7, straight.z).project(
            camera,
          ).x;
          expect((turnX - straightX) * direction).toBeGreaterThan(0.02);
          expect(bike.crashed).toBe(false);
        });
      }
});
