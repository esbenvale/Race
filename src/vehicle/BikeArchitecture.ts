import * as T from "three";
import type { BikeClass } from "../core/config";

export const STEERING_HEAD = new T.Vector3(0, 1.075, 0.46);
export const STEERING_AXIS = new T.Vector3(0, 1, -0.38).normalize();
export function cockpitLayout(bike: BikeClass) {
  return bike === "Naked"
    ? { gripX: 0.38, gripY: 1.24, gripZ: 0.48, dashY: 1.2, dashZ: 0.49 }
    : bike === "Superbike"
      ? { gripX: 0.305, gripY: 1.08, gripZ: 0.39, dashY: 1.145, dashZ: 0.55 }
      : { gripX: 0.28, gripY: 1.135, gripZ: 0.43, dashY: 1.17, dashZ: 0.57 };
}
/** Shared by visible fork/wheel/bars and hand IK; no independent cockpit overlay. */
export function steeredGrip(bike: BikeClass, side: number, angle: number) {
  const l = cockpitLayout(bike);
  const p = new T.Vector3(side * l.gripX, l.gripY, l.gripZ);
  if (bike === "Naked") return p.applyAxisAngle(new T.Vector3(0, 1, 0), angle);
  return p
    .sub(STEERING_HEAD)
    .applyAxisAngle(STEERING_AXIS, angle)
    .add(STEERING_HEAD);
}
