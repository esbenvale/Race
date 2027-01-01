import * as T from "three";
/** A single rigid chase rig: separately smoothing eye and look-at made the rider
 * slide toward the opposite edge while steering, even with correct world travel. */
export function ridingCameraPose(
  position: T.Vector3,
  heading: number,
  speed: number,
  mode: number,
  lean = 0,
) {
  const forward = new T.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const right = new T.Vector3(-forward.z, 0, forward.x);
  const eye = position.clone(),
    target = position.clone();
  if (mode === 2) {
    eye.addScaledVector(forward, 0.19).addScaledVector(right, lean * 0.1);
    eye.y += 1.34;
    target.addScaledVector(forward, 22);
    target.y += 1.25;
  } else {
    eye.addScaledVector(forward, mode === 1 ? -3.3 : -5.2 - speed * 0.017);
    eye.y += mode === 1 ? 1.8 : 2.1;
    target.addScaledVector(forward, mode === 1 ? 6 : 2.5 + speed * 0.055);
    target.y += 1;
  }
  return { eye, target };
}
