import * as T from "three";
import { clamp } from "../core/math";
/** Speed is physical m/s; feedback is continuous, not a constant wide-angle lens. */
export function speedCamera(speed: number, mode: number, strength = 1) {
  const pace = Math.pow(clamp(speed / 75, 0, 1), 0.8) * clamp(strength, 0, 1);
  return { pace, fov: (mode === 2 ? 70 : 56) + pace * (mode === 2 ? 20 : 23) };
}
/** One anchored rig avoids the old opposite-direction sideways camera sweep. */
export function ridingCameraPose(
  position: T.Vector3,
  heading: number,
  speed: number,
  mode: number,
  lean = 0,
  acceleration = 0,
  time = 0,
  strength = 1,
  upright = false,
) {
  const forward = new T.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const right = new T.Vector3(-forward.z, 0, forward.x);
  const eye = position.clone(),
    target = position.clone();
  const { pace } = speedCamera(speed, mode, strength);
  const load = clamp(acceleration, -12, 10) * 0.007 * strength;
  const vibration =
    (Math.sin(time * 39) + Math.sin(time * 61) * 0.4) * pace * 0.0025;
  if (mode === 2) {
    // Behind the bars, not on top of the screen. Keep instruments and hands
    // in the lower field of view while preserving a clear road/horizon.
    eye
      .addScaledVector(forward, -0.23 - load)
      .addScaledVector(right, lean * 0.18);
    eye.y += (upright ? 1.56 : 1.46) - pace * 0.065 + vibration;
    target.addScaledVector(forward, 24);
    target.y += 1.18 - load * 1.5;
  } else {
    eye.addScaledVector(
      forward,
      mode === 1 ? -3.3 + pace * 0.35 : -5.2 + pace * 0.7,
    );
    eye.y += (mode === 1 ? 1.72 : 2.0) - pace * 0.18 + vibration;
    target.addScaledVector(forward, mode === 1 ? 6 : 4);
    target.y += 0.95 - load;
  }
  return { eye, target };
}
