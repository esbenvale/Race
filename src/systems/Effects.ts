import * as T from "three";
import type { Motorcycle } from "../physics/Motorcycle";
/** Fixed-size particle pool; no allocation in the hot update loop. */
export class Effects {
  points: T.Points;
  positions = new Float32Array(180 * 3);
  velocities = new Float32Array(180 * 3);
  life = new Float32Array(180);
  cursor = 0;
  timer = 0;
  constructor() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(this.positions, 3));
    this.points = new T.Points(
      geo,
      new T.PointsMaterial({
        color: 0xc5c1aa,
        size: 0.23,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      }),
    );
    this.points.frustumCulled = false;
    this.positions.fill(-1000);
  }
  update(dt: number, bike: Motorcycle, offroad: boolean) {
    this.timer += dt;
    if ((offroad || bike.slip > 0.18) && bike.speed > 4 && this.timer > 0.025) {
      this.timer = 0;
      const i = this.cursor++ % 180,
        j = i * 3;
      this.positions[j] = bike.x - Math.sin(bike.heading) * 0.7;
      this.positions[j + 1] = bike.y + 0.2;
      this.positions[j + 2] = bike.z - Math.cos(bike.heading) * 0.7;
      this.velocities[j] = (Math.random() - 0.5) * 2;
      this.velocities[j + 1] = Math.random() * 1.6;
      this.velocities[j + 2] = (Math.random() - 0.5) * 2;
      this.life[i] = 0.7;
    }
    for (let i = 0; i < 180; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const j = i * 3;
      if (this.life[i] <= 0) {
        this.positions[j + 1] = -1000;
        continue;
      }
      this.positions[j] += this.velocities[j] * dt;
      this.positions[j + 1] += this.velocities[j + 1] * dt;
      this.positions[j + 2] += this.velocities[j + 2] * dt;
      this.velocities[j + 1] -= dt * 0.7;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }
  clear() {
    this.life.fill(0);
    this.positions.fill(-1000);
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
