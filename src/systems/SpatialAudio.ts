import { clamp } from "../core/math";
export interface AudioListenerPose {
  x: number;
  z: number;
  heading: number;
}
/** +Z heading zero: screen right is world -X, matching the actual view basis. */
export function cameraPan(
  source: { x: number; z: number },
  camera: AudioListenerPose,
) {
  return clamp(
    (-(source.x - camera.x) * Math.cos(camera.heading) +
      (source.z - camera.z) * Math.sin(camera.heading)) /
      18,
    -0.85,
    0.85,
  );
}
export class TachWarning {
  private armed = true;
  update(rpm: number, redline: number, manual: boolean, crashed: boolean) {
    const ratio = rpm / Math.max(1, redline);
    if (ratio < 0.84 || crashed || !manual) this.armed = true;
    if (manual && !crashed && ratio >= 0.94 && this.armed) {
      this.armed = false;
      return true;
    }
    return false;
  }
  reset() {
    this.armed = true;
  }
}
