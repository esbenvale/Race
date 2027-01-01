import * as T from "three";
import type { Motorcycle } from "../physics/Motorcycle";
import { clamp, seeded } from "../core/math";

/** Bounded, reusable GPU particles and instanced skid marks. No per-frame mesh creation. */
export class Effects {
  group = new T.Group();
  readonly capacity = 640;
  positions = new Float32Array(this.capacity * 3);
  velocities = new Float32Array(this.capacity * 3);
  colors = new Float32Array(this.capacity * 3);
  sizes = new Float32Array(this.capacity);
  life = new Float32Array(this.capacity);
  remaining = new Float32Array(this.capacity);
  kind = new Uint8Array(this.capacity);
  floor = new Float32Array(this.capacity);
  private observed = new WeakMap<
    Motorcycle,
    { impact: number; crashed: boolean }
  >();
  /** Edge-triggered burst works even when collision has already stopped the bike. */
  observe(bike: Motorcycle) {
    let old = this.observed.get(bike);
    if (!old) {
      old = { impact: 0, crashed: false };
      this.observed.set(bike, old);
    }
    if (bike.impactSequence > old.impact || (bike.crashed && !old.crashed))
      this.impact(bike);
    old.impact = bike.impactSequence;
    old.crashed = bike.crashed;
  }
  impact(bike: Motorcycle) {
    const severity = clamp(
      (bike.impactStrength || bike.crashSpeed || bike.speed) / 30,
      0.2,
      1,
    );
    for (let n = 0; n < Math.ceil(12 + severity * 35); n++)
      this.emit(bike, n % 4 === 0 ? 4 : 2);
    for (let n = 0; n < 8; n++) this.emit(bike, 0);
  }
  points: T.Points;
  cursor = 0;
  timer = 0;
  markTimer = 0;
  markLife = new Float32Array(256);
  markCursor = 0;
  marks: T.InstancedMesh;
  private random = seeded(9241);
  private debrisColor = new T.Color();
  private dummy = new T.Object3D();
  constructor() {
    this.group.name = "Pooled dust, tire smoke, impact sparks and skid marks";
    const geo = new T.BufferGeometry();
    geo.setAttribute("particleKind", new T.BufferAttribute(this.kind, 1));
    geo.setAttribute("position", new T.BufferAttribute(this.positions, 3));
    geo.setAttribute("particleColor", new T.BufferAttribute(this.colors, 3));
    geo.setAttribute("particleLife", new T.BufferAttribute(this.life, 1));
    geo.setAttribute("particleSize", new T.BufferAttribute(this.sizes, 1));
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { pixelScale: { value: 480 } },
      vertexShader: `
      attribute vec3 particleColor; attribute float particleLife,particleSize,particleKind; uniform float pixelScale; varying vec3 vColor; varying float vLife,vKind;
      void main(){vKind=particleKind;vec4 p=modelViewMatrix*vec4(position,1.);vColor=particleColor;vLife=particleLife;gl_PointSize=clamp(particleSize*pixelScale/max(1.,-p.z),1.,65.);gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 vColor; varying float vLife,vKind;
      void main(){vec2 p=gl_PointCoord-vec2(.5);if(vKind>3.5&&(p.y>.45-abs(p.x)*1.8||p.y<-.35))discard;if(vKind>1.5&&vKind<2.5&&abs(p.x)>.12)discard;float r=length(p)*2.;if(r>1.)discard;float opacity=(1.-smoothstep(.1,1.,r))*vLife*.52;gl_FragColor=vec4(vColor,opacity);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    });
    this.points = new T.Points(geo, mat);
    this.points.frustumCulled = false;
    const markGeo = new T.PlaneGeometry(0.14, 0.8);
    markGeo.rotateX(-Math.PI / 2);
    markGeo.setAttribute(
      "markFade",
      new T.InstancedBufferAttribute(this.markLife, 1),
    );
    const markMat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      vertexShader: `attribute float markFade; varying float fade;varying vec2 vUv;void main(){fade=markFade;vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`,
      fragmentShader:
        "varying float fade;varying vec2 vUv;void main(){float edge=smoothstep(0.,.2,vUv.x)*(1.-smoothstep(.8,1.,vUv.x));gl_FragColor=vec4(.025,.028,.024,fade*.38*edge);}",
    });
    this.marks = new T.InstancedMesh(markGeo, markMat, 256);
    this.marks.frustumCulled = false;
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < 256; i++) this.marks.setMatrixAt(i, this.dummy.matrix);
    this.positions.fill(-1000);
    this.group.add(this.marks, this.points);
  }
  emit(bike: Motorcycle, type: number) {
    const i = this.cursor++ % this.capacity,
      j = i * 3,
      r = this.random;
    this.positions[j] =
      bike.x - Math.sin(bike.heading) * 0.7 + (r() - 0.5) * 0.2;
    this.positions[j + 1] = bike.y + (type === 2 ? 0.1 : 0.22);
    this.positions[j + 2] =
      bike.z - Math.cos(bike.heading) * 0.7 + (r() - 0.5) * 0.2;
    this.velocities[j] =
      (r() - 0.5) * (type === 2 ? 7 : 2) -
      Math.sin(bike.heading) * bike.speed * 0.08;
    this.velocities[j + 1] = type === 2 ? r() * 3 : 0.5 + r();
    this.velocities[j + 2] =
      (r() - 0.5) * (type === 2 ? 7 : 2) -
      Math.cos(bike.heading) * bike.speed * 0.08;
    if (type === 3) {
      // Alternate actual front/rear tire contact points and fan droplets out.
      const front = i % 3 === 0,
        offset = front ? 0.73 : -0.7;
      this.positions[j] =
        bike.x + Math.sin(bike.heading) * offset + (r() - 0.5) * 0.07;
      this.positions[j + 1] = bike.y + 0.08;
      this.positions[j + 2] =
        bike.z + Math.cos(bike.heading) * offset + (r() - 0.5) * 0.07;
      const fan = (r() - 0.5) * Math.min(6, bike.speed * 0.12);
      this.velocities[j] =
        -Math.sin(bike.heading) * bike.speed * 0.17 +
        Math.cos(bike.heading) * fan;
      this.velocities[j + 2] =
        -Math.cos(bike.heading) * bike.speed * 0.17 -
        Math.sin(bike.heading) * fan;
      this.velocities[j + 1] = 0.8 + r() * Math.min(3, bike.speed * 0.04);
    }
    this.remaining[i] =
      type === 3
        ? 0.3 + r() * 0.45
        : type === 2
          ? 0.25 + r() * 0.4
          : 1.1 + r() * 0.7;
    this.kind[i] = type;
    this.life[i] = 1;
    this.sizes[i] =
      type === 3 ? 0.035 + r() * 0.06 : type === 2 ? 0.06 : 0.18 + r() * 0.22;
    this.colors.set(
      type === 3
        ? [0.72, 0.82, 0.89]
        : type === 2
          ? [3.5, 1.3 + r() * 0.6, 0.12]
          : type === 1
            ? [0.66, 0.68, 0.67]
            : [0.54, 0.47, 0.34],
      j,
    );
    this.floor[i] = bike.y + 0.025;
    if (type === 2 || type === 4) {
      const side = bike.lean >= 0 ? -1 : 1;
      this.positions[j] =
        bike.x + Math.cos(bike.heading) * side * 0.3 + (r() - 0.5) * 0.35;
      this.positions[j + 1] = bike.y + 0.16;
      this.positions[j + 2] =
        bike.z - Math.sin(bike.heading) * side * 0.3 + (r() - 0.5) * 0.35;
      if (type === 4) {
        this.velocities[j] = (r() - 0.5) * 5;
        this.velocities[j + 1] = 1.5 + r() * 3;
        this.velocities[j + 2] = (r() - 0.5) * 5;
        this.sizes[i] = 0.045 + r() * 0.04;
        this.remaining[i] = 1.2 + r();
        const paint = this.debrisColor.set(bike.build.paint);
        this.colors.set([paint.r, paint.g, paint.b], j);
      }
    }
  }
  update(dt: number, bike: Motorcycle, offroad: boolean, wet = false) {
    this.observe(bike);
    this.timer += dt;
    this.markTimer += dt;
    if (wet && !offroad && bike.speed > 3 && this.timer > 0.016) {
      this.timer = 0;
      const count = Math.min(8, Math.ceil(bike.speed / 12));
      for (let n = 0; n < count; n++) this.emit(bike, 3);
    }
    if (
      bike.speed > 4 &&
      this.timer > 0.018 &&
      (offroad || bike.slip > 0.12 || bike.crashed)
    ) {
      this.timer = 0;
      const type = bike.crashed && !offroad ? 2 : offroad ? 0 : 1;
      for (let i = 0; i < (type === 2 ? 5 : 2); i++) this.emit(bike, type);
    }
    if (
      !offroad &&
      !wet &&
      bike.speed > 6 &&
      (bike.slip > 0.2 || bike.acceleration < -7.5) &&
      this.markTimer > 0.035
    ) {
      this.markTimer = 0;
      const i = this.markCursor++ % 256;
      this.dummy.scale.set(1, 1, clamp(bike.speed * 0.045, 0.7, 2));
      this.dummy.position.set(
        bike.x - Math.sin(bike.heading) * 0.7,
        bike.y + 0.035,
        bike.z - Math.cos(bike.heading) * 0.7,
      );
      this.dummy.rotation.set(0, bike.heading, 0);
      this.dummy.updateMatrix();
      this.marks.setMatrixAt(i, this.dummy.matrix);
      this.markLife[i] = 1;
      this.marks.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < this.capacity; i++) {
      if (this.life[i] <= 0) continue;
      this.remaining[i] -= dt;
      const j = i * 3;
      if (this.remaining[i] <= 0) {
        this.life[i] = 0;
        this.positions[j + 1] = -1000;
        continue;
      }
      this.life[i] = Math.min(
        1,
        this.remaining[i] * (this.kind[i] === 2 ? 3 : 1),
      );
      for (let axis = 0; axis < 3; axis++) {
        this.positions[j + axis] += this.velocities[j + axis] * dt;
        this.velocities[j + axis] *= Math.exp(-dt * 0.8);
      }
      this.velocities[j + 1] += dt * (this.kind[i] >= 2 ? -9.81 : 0.3);
      if (
        (this.kind[i] === 2 || this.kind[i] === 4) &&
        this.positions[j + 1] < this.floor[i]
      ) {
        this.positions[j + 1] = this.floor[i];
        this.velocities[j + 1] = Math.abs(this.velocities[j + 1]) * 0.24;
        this.velocities[j] *= 0.65;
        this.velocities[j + 2] *= 0.65;
      }
      if (this.kind[i] < 2 || this.kind[i] === 3)
        this.sizes[i] += dt * (this.kind[i] === 3 ? 0.09 : 0.3);
    }
    for (let i = 0; i < 256; i++)
      this.markLife[i] = Math.max(0, this.markLife[i] - dt / 24);
    for (const name of [
      "position",
      "particleKind",
      "particleColor",
      "particleLife",
      "particleSize",
    ])
      this.points.geometry.attributes[name].needsUpdate = true;
    this.marks.geometry.attributes.markFade.needsUpdate = true;
    (this.points.material as T.ShaderMaterial).uniforms.pixelScale.value =
      Math.min(innerHeight, 1000);
  }
  clear() {
    this.life.fill(0);
    this.markLife.fill(0);
    this.positions.fill(-1000);
    this.cursor = this.markCursor = 0;
    this.timer = this.markTimer = 0;
    this.observed = new WeakMap();
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.particleLife.needsUpdate = true;
    this.marks.geometry.attributes.markFade.needsUpdate = true;
  }
}
