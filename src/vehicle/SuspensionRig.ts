import * as T from "three";
import { clamp } from "../core/math";
const UP = new T.Vector3(0, 1, 0),
  X = new T.Vector3(1, 0, 0);
/** Chassis-fixed upper fork, steering sliders, pivoted rear arm and telescoping
 * shock. Geometry is authored in bike space and rebased once at construction. */
export class SuspensionRig {
  readonly sliders = new T.Group();
  readonly shock = new T.Group();
  readonly spring = new T.Group();
  readonly shaft = new T.Group();
  readonly rearPivot = new T.Vector3(0, 0.58, -0.24);
  private upper = new T.Vector3(0, 0.88, -0.46);
  private lower = new T.Vector3(0, 0.63, -0.32);
  private position = new T.Vector3();
  private axis = new T.Vector3();
  readonly frontBase = new T.Vector3();
  frontTravel = 0;
  rearTravel = 0;
  shockLength = 0;
  constructor(
    public front: T.Group,
    public swingarm: T.Group,
  ) {
    this.sliders.name = "Telescopic front fork sliders";
    front.add(this.sliders);
    this.shock.name = "Articulated rear shock";
    this.spring.name = "Compressing rear shock spring";
    this.shaft.name = "Rear shock piston";
    this.shock.add(this.spring, this.shaft);
  }
  rebaseRear() {
    this.swingarm.position.copy(this.rearPivot);
    for (const child of this.swingarm.children)
      child.position.sub(this.rearPivot);
  }
  update(frontCompression: number, rearCompression: number) {
    this.frontTravel = clamp(frontCompression, 0, 0.13) - 0.04;
    this.rearTravel = clamp(rearCompression, 0, 0.13) - 0.04;
    // Sliding follows the fork rake, not a translation of the bars/triple clamps.
    this.sliders.position
      .copy(this.frontBase)
      .add(this.axis.set(0, this.frontTravel, -this.frontTravel * 0.38));
    const restZ = -0.71 - this.rearPivot.z,
      restY = 0.335 - this.rearPivot.y;
    const radius = Math.hypot(restZ, restY);
    this.swingarm.rotation.x =
      Math.asin(clamp((restY + this.rearTravel) / radius, -1, 1)) -
      Math.asin(restY / radius);
    this.position
      .copy(this.lower)
      .sub(this.rearPivot)
      .applyAxisAngle(X, this.swingarm.rotation.x)
      .add(this.rearPivot);
    this.axis.copy(this.upper).sub(this.position);
    this.shockLength = this.axis.length();
    this.shock.position.copy(this.position);
    this.shock.quaternion.setFromUnitVectors(UP, this.axis.normalize());
    this.spring.scale.y = this.shockLength / 0.26;
    this.shaft.scale.y = this.shockLength / 0.26;
  }
}
