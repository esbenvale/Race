import { speedText, type SpeedUnit } from "../core/units";
import * as T from "three";
import { microSurface } from "./Surfaces";
import type { Build } from "../core/config";
import { clamp, lerp, damp } from "../core/math";
import type { Motorcycle } from "../physics/Motorcycle";
const UP = new T.Vector3(0, 1, 0);
export function material(
  color: T.ColorRepresentation,
  metalness = 0,
  roughness = 0.5,
) {
  return new T.MeshStandardMaterial({ color, metalness, roughness });
}
export function box(
  w: number,
  h: number,
  d: number,
  mat: T.Material,
  x = 0,
  y = 0,
  z = 0,
) {
  const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
export function cylinder(
  r: number,
  rt: number,
  len: number,
  mat: T.Material,
  a: T.Vector3,
  b: T.Vector3,
) {
  const m = new T.Mesh(new T.CylinderGeometry(rt, r, len, 24), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}
function tube(a: number[], b: number[], r: number, mat: T.Material) {
  const av = new T.Vector3(...a),
    bv = new T.Vector3(...b);
  return cylinder(r, r, av.distanceTo(bv), mat, av, bv);
}
function ellipsoid(
  w: number,
  h: number,
  d: number,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
) {
  const m = new T.Mesh(new T.SphereGeometry(1, 32, 24), mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
export function sculptedLoft(rings: number[][], mat: T.Material) {
  const vertices: number[] = [],
    indices: number[] = [],
    uvs: number[] = [],
    N = 32;
  const cubic = (a: number, b: number, c: number, d: number, t: number) =>
    0.5 *
    (2 * b +
      (-a + c) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (-a + 3 * b - 3 * c + d) * t * t * t);
  const sections: number[][] = [];
  for (let j = 0; j < rings.length - 1; j++)
    for (let step = 0; step < 5; step++) {
      sections.push(
        rings[j].map((_, k) =>
          cubic(
            rings[Math.max(0, j - 1)][k],
            rings[j][k],
            rings[j + 1][k],
            rings[Math.min(rings.length - 1, j + 2)][k],
            step / 5,
          ),
        ),
      );
    }
  sections.push(rings[rings.length - 1]);
  for (const [j, [z, y, w, h]] of sections.entries())
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      uvs.push(i / N, j / (sections.length - 1));
      vertices.push(
        Math.cos(a) * Math.max(0.002, w) * (1 - 0.045 * Math.cos(a * 4)),
        y + Math.sin(a) * Math.max(0.002, h),
        z,
      );
    }
  for (let j = 0; j < sections.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i,
        b = j * N + ((i + 1) % N);
      indices.push(a, b, a + N, b, b + N, a + N);
    }
  for (const end of [0, sections.length - 1]) {
    const [z, y] = sections[end],
      center = vertices.length / 3;
    vertices.push(0, y, z);
    uvs.push(0.5, end === 0 ? 0 : 1);
    for (let i = 0; i < N; i++) {
      const a = end * N + i,
        b = end * N + ((i + 1) % N);
      indices.push(...(end === 0 ? [center, b, a] : [center, a, b]));
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new T.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}
const loft = sculptedLoft;
function numberTexture(number: number, bg: string) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "#111a17";
  ctx.textAlign = "center";
  ctx.font = "italic 900 148px sans-serif";
  ctx.fillText(String(number).padStart(2, "0"), 128, 180);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
export class Rider {
  group = new T.Group();
  bones: T.Bone[] = [];
  skeleton: T.Skeleton;
  parts: T.SkinnedMesh[] = [];
  phase = 0;
  poseLean = 0;
  poseBrake = 0;
  poseSpeed = 0;
  poseShift = 0;
  parents = [-1, 0, 1, 2, 3, 0, 5, 6, 1, 8, 9, 0, 11, 12, 1, 1, 1, 1];
  boneTargets = Array.from({ length: 18 }, () => new T.Matrix4());
  private inverseParent = new T.Matrix4();
  private orientation = new T.Quaternion();
  private direction = new T.Vector3();
  private unitScale = new T.Vector3(1, 1, 1);
  private identityMatrix = new T.Matrix4();
  private poseEuler = new T.Euler();
  private parentOrientation = new T.Quaternion();
  constructor(public build: Build) {
    this.phase = build.number * 0.137;
    const suit = material(build.suitColor, 0.08, 0.64),
      accent = material(build.accent, 0.12, 0.5),
      dark = material(0x11181b, 0.08, 0.65),
      gloves = material(build.gloves, 0.08, 0.62),
      boots = material(build.boots, 0.05, 0.6);
    const leather = microSurface("leather");
    for (const mat of [suit, dark, gloves, boots]) {
      mat.bumpMap = leather;
      mat.bumpScale = 0.0012;
    }
    for (let i = 0; i < 18; i++) {
      const b = new T.Bone();
      this.bones.push(b);
      this.group.add(b);
    }
    // Hip → spine → shoulders/head and hip → legs. Poses below are solved in
    // model space then converted into parent-local bone transforms.
    this.parents.forEach((parent, i) => {
      if (parent >= 0) this.bones[parent].add(this.bones[i]);
    });
    this.skeleton = new T.Skeleton(this.bones);
    this.skeleton.calculateInverses();
    const piece = (geo: T.BufferGeometry, mat: T.Material, index: number) => {
      const n = geo.attributes.position.count;
      const idx = new Uint16Array(n * 4),
        weights = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        idx[i * 4] = index;
        weights[i * 4] = 1;
      }
      geo.setAttribute("skinIndex", new T.Uint16BufferAttribute(idx, 4));
      geo.setAttribute("skinWeight", new T.Float32BufferAttribute(weights, 4));
      const mesh = new T.SkinnedMesh(geo, mat);
      mesh.userData.riderBone = index;
      mesh.bind(this.skeleton);
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.group.add(mesh);
      this.parts.push(mesh);
      return mesh;
    };
    const sphere = (
      x: number,
      y: number,
      z: number,
      mat: T.Material,
      index: number,
      offset = 0,
    ) => {
      const geo = new T.SphereGeometry(1, 28, 20);
      geo.scale(x, y, z);
      geo.translate(0, offset, 0);
      piece(geo, mat, index);
    };
    // Tailored torso: waist → ribcage → shoulders, not stacked spherical armor.
    sphere(0.16, 0.105, 0.13, dark, 0);
    const torso = loft(
      [
        [0, 0, 0.145, 0.1],
        [0.12, 0, 0.15, 0.105],
        [0.3, 0, 0.185, 0.12],
        [0.46, 0, 0.218, 0.115],
        [0.53, 0, 0.145, 0.085],
      ],
      suit,
    );
    torso.geometry.rotateX(-Math.PI / 2);
    piece(torso.geometry, suit, 1).name = "Tailored leather torso";
    const backPanel = loft(
      [
        [0.1, 0, 0.12, 0.014],
        [0.28, 0, 0.145, 0.02],
        [0.43, 0, 0.17, 0.018],
        [0.48, 0, 0.1, 0.01],
      ],
      dark,
    );
    backPanel.geometry.rotateX(-Math.PI / 2);
    backPanel.geometry.translate(0, 0, -0.112);
    piece(backPanel.geometry, dark, 1);
    // Back protector hump, collar, zipper and paired stitched piping follow spine.
    const hump = new T.SphereGeometry(1, 24, 16);
    hump.scale(0.085, 0.13, 0.055);
    hump.translate(0, 0.34, -0.135);
    piece(hump, dark, 1);
    const collar = new T.TorusGeometry(0.081, 0.012, 8, 32);
    collar.rotateX(Math.PI / 2);
    collar.translate(0, 0.51, 0);
    piece(collar, dark, 1);
    for (const side of [-1, 1]) {
      const seam = new T.TubeGeometry(
        new T.CatmullRomCurve3([
          new T.Vector3(side * 0.11, 0.08, -0.101),
          new T.Vector3(side * 0.147, 0.28, -0.12),
          new T.Vector3(side * 0.18, 0.44, -0.09),
        ]),
        18,
        0.003,
        5,
        false,
      );
      piece(seam, accent, 1);
    }
    const zipper = new T.BoxGeometry(0.006, 0.37, 0.006);
    zipper.translate(0, 0.28, 0.113);
    piece(zipper, dark, 1);
    // Leather shoulder / elbow armor, articulated limbs, knee sliders and boots.
    for (let side = 0; side < 2; side++) {
      const k = 2 + side * 6;
      const seg = (index: number, len: number, r: number, mat: T.Material) => {
        len *=
          build.rider === "Tall" ? 1.08 : build.rider === "Compact" ? 0.94 : 1;
        const geo = new T.CylinderGeometry(r * 0.8, r * 0.94, len, 24, 10);
        const pos = geo.attributes.position;
        for (let v = 0; v < pos.count; v++) {
          const t = pos.getY(v) / len + 0.5,
            muscle = 1 + Math.sin(t * Math.PI) * 0.16;
          pos.setXYZ(
            v,
            pos.getX(v) * muscle,
            pos.getY(v) + len / 2,
            pos.getZ(v) * muscle,
          );
        }
        geo.computeVertexNormals();
        piece(geo, mat, index);
      };
      seg(k, 0.29, 0.07, suit);
      sphere(0.072, 0.065, 0.072, accent, k, 0.02);
      sphere(0.058, 0.06, 0.058, dark, k + 1);
      seg(k + 1, 0.27, 0.055, suit);
      sphere(0.052, 0.048, 0.065, gloves, k + 2);
      const knuckles = new T.SphereGeometry(1, 16, 10);
      knuckles.scale(0.045, 0.014, 0.026);
      knuckles.translate(0, 0.032, 0.012);
      piece(knuckles, dark, k + 2);
      const thumb = new T.CapsuleGeometry(0.017, 0.041, 4, 8);
      thumb.rotateZ(side === 0 ? -0.6 : 0.6);
      thumb.translate(side === 0 ? 0.048 : -0.048, 0, 0.028);
      piece(thumb, gloves, k + 2);
      seg(k + 3, 0.4, 0.098, suit);
      sphere(
        0.11,
        0.07,
        0.105,
        build.riderLivery === "Panels" ? accent : dark,
        k + 3,
        0.34,
      );
      seg(k + 4, 0.39, 0.074, suit);
      sphere(0.064, 0.09, 0.065, boots, k + 5);
      const boot = loft(
        [
          [-0.09, -0.035, 0.04, 0.035],
          [-0.03, -0.035, 0.065, 0.05],
          [0.1, -0.045, 0.064, 0.041],
          [0.19, -0.05, 0.044, 0.025],
        ],
        boots,
      );
      piece(boot.geometry, boots, k + 5).name = "Articulated racing boot";
      const sole = new T.BoxGeometry(0.12, 0.014, 0.24);
      sole.translate(0, -0.083, 0.045);
      piece(sole, dark, k + 5);
      sphere(0.071, 0.061, 0.068, dark, k + 4);
    }
    const helmetMat = new T.MeshPhysicalMaterial({
      color: build.accent,
      metalness: 0.08,
      roughness: 0.27,
      clearcoat: 1,
      clearcoatRoughness: 0.19,
    });
    sphere(
      0.145,
      build.helmet === "Race" ? 0.18 : 0.165,
      0.17,
      helmetMat,
      14,
      0.02,
    );
    const visor = material(
      build.visor === "Gold"
        ? 0xb89752
        : build.visor === "Clear"
          ? 0xadc4c7
          : 0x151f25,
      0.52,
      0.25,
    );
    const vg = new T.SphereGeometry(
      1,
      24,
      12,
      0,
      Math.PI,
      Math.PI * 0.29,
      Math.PI * 0.29,
    );
    vg.scale(0.149, 0.183, 0.179);
    vg.translate(0, 0.02, 0.002);
    piece(vg, visor, 14);
    const chin = loft(
      [
        [-0.035, -0.07, 0.13, 0.055],
        [0.07, -0.075, 0.135, 0.053],
        [0.155, -0.068, 0.085, 0.039],
        [0.175, -0.06, 0.035, 0.02],
      ],
      helmetMat,
    );
    this.bones[14].add(chin);
    const seal = new T.Mesh(
      new T.TorusGeometry(0.115, 0.008, 8, 40, Math.PI),
      dark,
    );
    seal.scale.set(1.25, 0.46, 1);
    seal.position.set(0, 0.02, 0.146);
    this.bones[14].add(seal);
    const neckGeo = new T.CylinderGeometry(0.059, 0.069, 0.12, 24);
    neckGeo.translate(0, -0.16, -0.014);
    piece(neckGeo, dark, 14);
    const vent = box(0.065, 0.009, 0.012, dark, 0, -0.052, 0.175);
    this.bones[14].add(vent);
    const helmetStripe = ellipsoid(0.016, 0.009, 0.11, dark, 0, 0.195, -0.012);
    this.bones[14].add(helmetStripe);
    sphere(0.15, 0.035, 0.14, dark, 14, -0.055);
    if (build.helmet === "Race") {
      const spoiler = box(0.29, 0.025, 0.1, helmetMat, 0, 0.03, -0.17);
      this.bones[14].add(spoiler);
    }
    if (build.suit === "Two-piece") {
      const belt = box(0.34, 0.04, 0.25, dark);
      this.bones[0].add(belt);
    }
    if (build.riderLivery === "Stripes") {
      const stripe = box(0.07, 0.36, 0.022, accent, 0, 0.13, -0.13);
      this.bones[1].add(stripe);
    }
    this.pose(0, 0, 0, 0, 0);
  }
  bone(i: number, a: T.Vector3, b?: T.Vector3) {
    this.orientation.identity();
    if (b)
      this.orientation.setFromUnitVectors(
        UP,
        this.direction.copy(b).sub(a).normalize(),
      );
    const target = this.boneTargets[i].compose(
        a,
        this.orientation,
        this.unitScale,
      ),
      parent = this.parents[i];
    this.inverseParent
      .copy(parent >= 0 ? this.boneTargets[parent] : this.identityMatrix)
      .invert()
      .multiply(target)
      .decompose(
        this.bones[i].position,
        this.bones[i].quaternion,
        this.bones[i].scale,
      );
  }
  orientBone(i: number, x: number, y: number, z: number) {
    this.orientation.setFromEuler(this.poseEuler.set(x, y, z));
    const parent = this.parents[i];
    if (parent >= 0) {
      const parentRotation = this.parentOrientation
        .setFromRotationMatrix(this.boneTargets[parent])
        .invert();
      this.bones[i].quaternion.copy(parentRotation).multiply(this.orientation);
    } else this.bones[i].quaternion.copy(this.orientation);
  }
  ik(
    start: T.Vector3,
    end: T.Vector3,
    l1: number,
    l2: number,
    pole: T.Vector3,
  ) {
    const delta = end.clone().sub(start),
      d = clamp(delta.length(), 0.01, l1 + l2 - 0.001),
      axis = delta.normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
      h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
    const normal = pole
      .clone()
      .sub(axis.clone().multiplyScalar(pole.dot(axis)))
      .normalize();
    return start
      .clone()
      .addScaledVector(axis, along)
      .addScaledVector(normal, h);
  }
  pose(
    lean: number,
    steer: number,
    brake: number,
    speed: number,
    shift: number,
    crash = 0,
    dt = 1 / 60,
    frontTravel = 0,
  ) {
    this.poseShift = damp(this.poseShift, shift > 0 ? 1 : 0, 18, dt);
    this.poseLean = damp(this.poseLean, lean, 12, dt);
    this.poseBrake = damp(this.poseBrake, brake, 10, dt);
    this.poseSpeed = damp(this.poseSpeed, speed, 7, dt);
    lean = this.poseLean;
    brake = this.poseBrake;
    speed = this.poseSpeed;
    const scale =
      this.build.rider === "Tall"
        ? 1.08
        : this.build.rider === "Compact"
          ? 0.94
          : 1;
    const shiftX = -lean * 0.11,
      tuck = clamp(speed / 65, 0, 1),
      hip = new T.Vector3(shiftX, 1.0 + (scale - 1) * 0.1, -0.35),
      shoulder = new T.Vector3(
        shiftX * 0.8,
        1.38 - tuck * 0.13 + brake * 0.055 + (scale - 1) * 0.35,
        0.04 + tuck * 0.14,
      ),
      neck = shoulder.clone().add(new T.Vector3(0, 0.11, 0.07));
    if (crash > 0) {
      hip.set(Math.sin(crash * 4) * 0.15, 0.4, -0.8);
      shoulder.set(0.4, 0.28, -1.1);
      neck.copy(shoulder).add(new T.Vector3(0.15, 0, -0.1));
    }
    this.bone(0, hip);
    this.bone(1, hip, shoulder);
    this.bone(14, neck);
    this.orientBone(
      14,
      -0.18 + tuck * 0.25,
      Math.sin(this.phase * 0.8) * 0.025 - lean * 0.2,
      lean * 0.1,
    );
    this.phase += dt;
    for (let side = 0; side < 2; side++) {
      const sign = side === 0 ? -1 : 1,
        k = 2 + side * 6;
      const sh = shoulder.clone().add(new T.Vector3(sign * 0.205, 0, 0));
      const hand = new T.Vector3(
        sign * (this.build.bike === "Naked" ? 0.38 : 0.3) * Math.cos(steer) +
          0.48 * Math.sin(steer),
        (this.build.bike === "Naked" ? 1.24 : 1.12) + frontTravel,
        0.48 * Math.cos(steer) -
          sign * (this.build.bike === "Naked" ? 0.38 : 0.3) * Math.sin(steer),
      );
      if (crash > 0) hand.copy(sh).add(new T.Vector3(sign * 0.22, -0.07, -0.3));
      const elbow = this.ik(
        sh,
        hand,
        0.29 * scale,
        0.27 * scale,
        new T.Vector3(sign, -0.3, -0.5),
      );
      this.bone(k, sh, elbow);
      this.bone(k + 1, elbow, hand);
      this.bone(k + 2, hand);
      const hipSide = hip.clone().add(new T.Vector3(sign * 0.13, -0.03, 0));
      const foot = new T.Vector3(
        sign * 0.24,
        0.53 + (side === 0 ? this.poseShift * 0.06 : 0),
        -0.24,
      );
      if (crash > 0)
        foot.copy(hipSide).add(new T.Vector3(sign * 0.15, -0.25, -0.42));
      const knee = this.ik(
        hipSide,
        foot,
        0.4 * scale,
        0.39 * scale,
        new T.Vector3(sign * (0.45 + Math.abs(lean) * 0.8), -0.1, 1),
      );
      this.bone(k + 3, hipSide, knee);
      this.bone(k + 4, knee, foot);
      this.bone(k + 5, foot);
      this.orientBone(k + 5, -0.3, 0, 0);
    }
  }
}
export class BikeModel {
  root = new T.Group();
  leanGroup = new T.Group();
  front = new T.Group();
  frontWheel = new T.Group();
  rearWheel = new T.Group();
  rider: Rider;
  swingarm = new T.Group();
  suspension = new T.Group();
  materials: T.Material[] = [];
  instrumentCanvas = document.createElement("canvas");
  instrumentTexture!: T.CanvasTexture;
  cockpitGlass!: T.MeshPhysicalMaterial;
  setFirstPerson(active: boolean) {
    this.rider.group.visible = true;
    for (const part of this.rider.parts)
      part.visible =
        !active || [3, 4, 9, 10].includes(part.userData.riderBone);
    this.rider.bones[14].visible = !active;
    this.cockpitGlass.opacity = active
      ? 0.12
      : this.build.screen === "Clear"
        ? 0.27
        : 0.65;
  }
  updateInstruments(b: Motorcycle, unit: SpeedUnit = "km/h") {
    const value = `${speedText(b.speed, unit)}|${b.gear}|${Math.round(b.rpm / 150)}|${unit}`;
    if (this.instrumentCanvas.dataset.value === value) return;
    this.instrumentCanvas.dataset.value = value;
    const ctx = this.instrumentCanvas.getContext("2d")!;
    ctx.fillStyle = "#071316";
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#263c41";
    ctx.fillRect(24, 20, 464, 24);
    ctx.fillStyle = b.rpm / b.spec.redline > 0.9 ? "#ff7158" : "#bdf663";
    ctx.fillRect(24, 20, 464 * Math.min(1, b.rpm / b.spec.redline), 24);
    ctx.font = "700 110px sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(speedText(b.speed, unit), 24, 160);
    ctx.font = "bold 26px sans-serif";
    ctx.fillStyle = "#d6e9e7";
    ctx.fillText(unit.toUpperCase(), 30, 203);
    ctx.fillStyle = "#bdf663";
    ctx.font = "bold 80px sans-serif";
    ctx.fillText(String(b.gear), 385, 153);
    ctx.font = "20px sans-serif";
    ctx.fillStyle = "#829b9c";
    ctx.fillText("GEAR", 375, 198);
    ctx.font = "18px sans-serif";
    ctx.fillText(
      `${this.build.bike.toUpperCase()} / ${Math.round(b.rpm)} RPM`,
      24,
      238,
    );
    this.instrumentTexture.needsUpdate = true;
  }
  constructor(
    public build: Build,
    rider = true,
  ) {
    this.root.add(this.leanGroup);
    const g = this.leanGroup;
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 64;
    const sc = shadowCanvas.getContext("2d")!;
    const gradient = sc.createRadialGradient(32, 32, 2, 32, 32, 31);
    gradient.addColorStop(0, "rgba(0,0,0,.5)");
    gradient.addColorStop(0.5, "rgba(0,0,0,.28)");
    gradient.addColorStop(1, "rgba(0,0,0,0)");
    sc.fillStyle = gradient;
    sc.fillRect(0, 0, 64, 64);
    const shadow = new T.Mesh(
      new T.PlaneGeometry(1.2, 2.7),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.025;
    shadow.renderOrder = 1;
    this.root.add(shadow);
    const rough = { Gloss: 0.23, Matte: 0.83, Metallic: 0.29, Pearl: 0.18 }[
      build.finish
    ];
    const paint = new T.MeshPhysicalMaterial({
      color: build.paint,
      metalness: build.finish === "Metallic" ? 0.8 : 0.3,
      roughness: rough,
      clearcoat: build.finish === "Matte" ? 0 : 1,
      clearcoatRoughness: 0.16,
      iridescence: build.finish === "Pearl" ? 0.8 : 0,
    });
    const black = material(0x111719, 0.2, 0.43),
      rubber = material(0x111314, 0.02, 0.88),
      silver = material(0xa8b2b4, 0.88, 0.28),
      rim = material(build.rims, 0.85, 0.27),
      carbon = material(0x20282b, 0.48, 0.4),
      caliper = material(build.calipers, 0.75, 0.3),
      accent = material(0xe9ede5, 0.15, 0.36);
    carbon.bumpMap = microSurface("carbon");
    carbon.bumpScale = 0.001;
    rubber.bumpMap = microSurface("rubber");
    rubber.bumpScale = 0.0007;
    // Cast wheel assemblies: rounded tire profile, machined rotors and individual spokes.
    const wheel = (front: boolean) => {
      const wheel = new T.Group(),
        radius = 0.322;
      const tire = new T.Mesh(
        new T.TorusGeometry(0.248, 0.075, 24, 72),
        rubber,
      );
      tire.rotation.y = Math.PI / 2;
      tire.scale.z = front ? 0.85 : 1.12;
      wheel.add(tire);
      const r = new T.Mesh(new T.TorusGeometry(0.21, 0.022, 16, 64), rim);
      r.rotation.y = Math.PI / 2;
      wheel.add(r);
      for (let i = 0; i < (build.wheels === "Forged" ? 5 : 10); i++) {
        const a = (i / (build.wheels === "Forged" ? 5 : 10)) * Math.PI * 2;
        wheel.add(
          tube(
            [0, Math.cos(a) * 0.04, Math.sin(a) * 0.04],
            [0, Math.cos(a + 0.12) * 0.2, Math.sin(a + 0.12) * 0.2],
            0.011,
            rim,
          ),
        );
      }
      wheel.add(tube([-0.11, 0, 0], [0.11, 0, 0], 0.035, silver));
      for (const side of front ? [-1, 1] : [1]) {
        const disc = new T.Mesh(new T.RingGeometry(0.115, 0.184, 64), silver);
        disc.rotation.y = Math.PI / 2;
        disc.position.x = side * 0.08;
        disc.material = silver.clone();
        (disc.material as T.MeshStandardMaterial).side = T.DoubleSide;
        wheel.add(disc);
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const hole = new T.Mesh(new T.CircleGeometry(0.009, 6), black);
          hole.rotation.y = Math.PI / 2;
          hole.position.set(
            side * 0.081,
            Math.cos(a) * 0.155,
            Math.sin(a) * 0.155,
          );
          wheel.add(hole);
        }
      }
      // Small diagonal tread grooves.
      for (let i = 0; i < 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        const mark = box(0.095, 0.003, 0.013, carbon);
        mark.position.set(
          0,
          Math.cos(a) * (radius + 0.001),
          Math.sin(a) * (radius + 0.001),
        );
        mark.rotation.x = a;
        mark.rotation.z = 0.3;
        wheel.add(mark);
      }
      return wheel;
    };
    this.frontWheel = wheel(true);
    this.frontWheel.position.set(0, 0.335, 0.74);
    this.front.add(this.frontWheel);
    g.add(this.front);
    this.rearWheel = wheel(false);
    this.rearWheel.position.set(0, 0.335, -0.71);
    g.add(this.rearWheel);
    // Alloy twin-spar chassis, swingarm, shock and engine block.
    for (const side of [-1, 1]) {
      g.add(
        tube(
          [side * 0.13, 0.58, -0.49],
          [side * 0.22, 0.88, 0.3],
          0.048,
          silver,
        ),
      );
      g.add(
        tube(
          [side * 0.13, 0.58, -0.49],
          [side * 0.12, 0.85, -0.05],
          0.04,
          silver,
        ),
      );
      this.swingarm.add(
        tube(
          [side * 0.145, 0.58, -0.24],
          [side * 0.14, 0.335, -0.71],
          0.035,
          carbon,
        ),
      );
      g.add(
        tube(
          [side * 0.1, 0.67, 0.61],
          [side * 0.16, 1.04, 0.4],
          0.027,
          caliper,
        ),
      );
      this.front.add(
        tube(
          [side * 0.13, 0.335, 0.74],
          [side * 0.13, 1.09, 0.46],
          0.025,
          silver,
        ),
      );
      this.front.add(
        tube(
          [side * 0.13, 0.68, 0.61],
          [side * 0.13, 1.1, 0.455],
          0.035,
          caliper,
        ),
      );
      this.front.add(box(0.055, 0.14, 0.09, caliper, side * 0.09, 0.39, 0.61));
    }
    g.add(this.swingarm);
    g.add(ellipsoid(0.205, 0.22, 0.24, carbon, 0, 0.56, -0.02));
    for (let i = 0; i < 5; i++)
      g.add(box(0.43, 0.018, 0.25, silver, 0, 0.48 + i * 0.045, 0.04));
    g.add(tube([0, 0.6, -0.3], [0, 0.9, -0.52], 0.032, caliper));
    for (let i = 0; i < 8; i++) {
      const spring = new T.Mesh(
        new T.TorusGeometry(0.046, 0.008, 6, 16),
        caliper,
      );
      spring.rotation.x = Math.PI / 2 - 0.5;
      spring.position.set(0, 0.65 + i * 0.025, -0.34 - i * 0.014);
      g.add(spring);
    }
    const naked = build.bike === "Naked",
      sport = build.bike === "Supersport";
    // Distinct silhouettes and cockpit geometry, not a uniformly scaled skin.
    const tank = loft(
      naked
        ? [
            [-0.58, 0.91, 0.08, 0.04],
            [-0.35, 1.03, 0.19, 0.1],
            [-0.06, 1.06, 0.245, 0.18],
            [0.2, 1.02, 0.23, 0.16],
            [0.35, 0.94, 0.11, 0.05],
          ]
        : sport
          ? [
              [-0.56, 0.91, 0.08, 0.035],
              [-0.29, 0.97, 0.145, 0.07],
              [0.02, 1.02, 0.175, 0.14],
              [0.23, 0.98, 0.16, 0.12],
              [0.34, 0.91, 0.08, 0.04],
            ]
          : [
              [-0.6, 0.91, 0.1, 0.045],
              [-0.4, 0.97, 0.17, 0.07],
              [-0.18, 1.02, 0.205, 0.14],
              [0.05, 1.04, 0.215, 0.17],
              [0.26, 0.99, 0.19, 0.15],
              [0.36, 0.91, 0.1, 0.06],
            ],
      paint,
    );
    tank.name = `${build.bike} sculpted fuel tank`;
    g.add(tank);
    if (!naked) {
      const fairing = loft(
        sport
          ? [
              [-0.32, 0.56, 0.075, 0.07],
              [-0.12, 0.56, 0.17, 0.12],
              [0.15, 0.66, 0.195, 0.2],
              [0.43, 0.86, 0.18, 0.22],
              [0.65, 0.97, 0.13, 0.12],
              [0.78, 0.94, 0.025, 0.025],
            ]
          : [
              [-0.36, 0.58, 0.1, 0.09],
              [-0.18, 0.59, 0.225, 0.17],
              [0.1, 0.64, 0.25, 0.23],
              [0.38, 0.8, 0.255, 0.27],
              [0.63, 0.91, 0.185, 0.17],
              [0.79, 0.9, 0.035, 0.045],
            ],
        paint,
      );
      fairing.name = sport
        ? "Supersport narrow race fairing"
        : "Superbike wide aero fairing";
      g.add(fairing);
      for (const side of [-1, 1]) {
        const badge = box(
          0.008,
          0.013,
          0.2,
          build.livery === "Stealth" ? carbon : accent,
          side * (sport ? 0.19 : 0.248),
          0.58,
          0.08,
        );
        badge.rotation.x = -0.2;
        g.add(badge);
        const vent = ellipsoid(
          0.012,
          0.04,
          0.12,
          black,
          side * (sport ? 0.19 : 0.249),
          0.75,
          0.3,
        );
        g.add(vent);
        for (let slat = 0; slat < 3; slat++)
          g.add(
            box(
              0.009,
              0.004,
              0.15,
              carbon,
              side * (sport ? 0.2 : 0.26),
              0.73 + slat * 0.018,
              0.29,
            ),
          );
      }
    } else {
      const roundLamp = new T.Mesh(
        new T.CylinderGeometry(0.135, 0.14, 0.09, 48),
        silver,
      );
      roundLamp.rotation.x = Math.PI / 2;
      roundLamp.position.set(0, 1.05, 0.64);
      roundLamp.name = "Naked round headlight housing";
      g.add(roundLamp);
      for (const side of [-1, 1]) {
        const brace = tube(
          [side * 0.22, 0.5, -0.3],
          [side * 0.25, 0.95, 0.25],
          0.027,
          paint,
        );
        brace.name = "Exposed tubular frame";
        g.add(brace);
      }
    }
    const tail = loft(
      naked
        ? [
            [-0.94, 0.91, 0.09, 0.04],
            [-0.72, 0.94, 0.155, 0.07],
            [-0.45, 0.92, 0.16, 0.05],
          ]
        : sport
          ? [
              [-1.02, 1.08, 0.025, 0.02],
              [-0.83, 1.05, 0.09, 0.035],
              [-0.57, 0.95, 0.125, 0.05],
              [-0.42, 0.9, 0.1, 0.035],
            ]
          : [
              [-0.99, 0.99, 0.045, 0.015],
              [-0.82, 0.98, 0.13, 0.05],
              [-0.58, 0.91, 0.155, 0.07],
              [-0.42, 0.89, 0.12, 0.04],
            ],
      paint,
    );
    tail.name = `${build.bike} tail profile`;
    g.add(tail);
    g.add(
      ellipsoid(
        0.138,
        build.seat === "Comfort" ? 0.055 : 0.033,
        0.23,
        black,
        0,
        0.955,
        -0.49,
      ),
    );
    g.add(ellipsoid(0.12, 0.036, 0.22, carbon, 0, 0.955, -0.83));
    const screenMat = new T.MeshPhysicalMaterial({
      color: build.screen === "Clear" ? 0xc9e2dc : 0x18312f,
      metalness: 0.1,
      roughness: 0.08,
      transparent: true,
      opacity: build.screen === "Clear" ? 0.27 : 0.8,
      side: T.DoubleSide,
      depthWrite: false,
      clearcoat: 1,
    });
    this.cockpitGlass = screenMat;
    const wind = new T.Mesh(
      new T.SphereGeometry(0.26, 24, 16, 0, Math.PI, 0, Math.PI * 0.48),
      screenMat,
    );
    wind.name = `${build.bike} wind deflector`;
    wind.scale.set(
      naked ? 0.62 : sport ? 0.73 : 0.85,
      (naked ? 0.45 : 1) * (build.screen === "Tall" ? 1.5 : 1),
      1,
    );
    wind.rotation.x = -0.55;
    wind.position.set(0, 1.02, naked ? 0.43 : 0.48);
    g.add(wind);
    this.front.add(
      tube(
        [naked ? -0.4 : -0.31, naked ? 1.24 : 1.12, 0.48],
        [naked ? 0.4 : 0.31, naked ? 1.24 : 1.12, 0.48],
        0.017,
        silver,
      ),
    );
    for (const side of [-1, 1])
      this.front.add(
        tube(
          [side * (naked ? 0.31 : 0.23), naked ? 1.24 : 1.12, 0.48],
          [side * (naked ? 0.42 : 0.34), naked ? 1.24 : 1.12, 0.48],
          0.026,
          rubber,
        ),
      );
    const dash = new T.Group();
    dash.name = "Live rider instruments";
    dash.position.set(0, naked ? 1.2 : 1.13, 0.49);
    dash.rotation.x = 0.65;
    dash.add(box(0.255, 0.137, 0.035, black));
    this.instrumentCanvas.width = 512;
    this.instrumentCanvas.height = 256;
    this.instrumentTexture = new T.CanvasTexture(this.instrumentCanvas);
    this.instrumentTexture.colorSpace = T.SRGBColorSpace;
    const display = new T.Mesh(
      new T.PlaneGeometry(0.23, 0.115),
      new T.MeshBasicMaterial({
        map: this.instrumentTexture,
        toneMapped: false,
      }),
    );
    display.rotation.y = Math.PI;
    display.position.z = -0.019;
    dash.add(display);
    g.add(dash);
    this.updateInstruments({
      speed: 0,
      gear: 1,
      rpm: 1500,
      spec: { redline: 14000 },
    } as Motorcycle);
    g.add(tube([-0.17, 0.39, -0.14], [-0.17, 0.4, -0.58], 0.015, silver));
    // Exhaust headers and selectable silencers.
    for (let i = 0; i < 4; i++)
      g.add(
        tube(
          [-0.1 + i * 0.065, 0.52, 0.19],
          [0.12 + i * 0.035, 0.28, -0.14],
          0.018,
          silver,
        ),
      );
    g.add(tube([0.22, 0.28, -0.15], [0.27, 0.39, -0.65], 0.035, silver));
    const exhaustMat = build.exhaust === "Carbon" ? carbon : silver;
    g.add(
      tube(
        [0.27, 0.38, -0.52],
        [
          0.29,
          build.exhaust === "Shorty" ? 0.41 : 0.55,
          build.exhaust === "Shorty" ? -0.77 : -0.94,
        ],
        build.exhaust === "Shorty" ? 0.055 : 0.065,
        exhaustMat,
      ),
    );
    g.add(tube([0.29, 0.55, -0.93], [0.29, 0.56, -0.96], 0.043, black));
    for (const side of [-1, 1]) {
      g.add(
        tube(
          [side * 0.17, 0.52, -0.23],
          [side * 0.29, 0.52, -0.23],
          0.018,
          silver,
        ),
      );
      if (build.mirrors) {
        this.front.add(
          tube(
            [side * 0.2, 1.09, 0.55],
            [side * 0.38, 1.26, 0.61],
            0.012,
            black,
          ),
        );
        this.front.add(
          ellipsoid(0.09, 0.045, 0.03, silver, side * 0.38, 1.26, 0.61),
        );
      }
    }
    if (build.lights) {
      const lightmat = new T.MeshStandardMaterial({
        color: 0xf4fff0,
        emissive: 0xdaffdb,
        emissiveIntensity: 2,
      });
      if (naked) {
        const lens = new T.Mesh(new T.CircleGeometry(0.115, 48), lightmat);
        lens.position.set(0, 1.05, 0.692);
        lens.name = "Round LED headlamp";
        g.add(lens);
      } else if (sport) {
        const lens = ellipsoid(0.055, 0.045, 0.022, lightmat, 0, 0.94, 0.765);
        lens.name = "Single projector headlamp";
        g.add(lens);
      } else
        for (const side of [-1, 1]) {
          const lens = ellipsoid(
            0.079,
            0.012,
            0.02,
            lightmat,
            side * 0.09,
            0.91,
            0.75,
          );
          lens.name = "Twin blade LED headlamps";
          g.add(lens);
        }
      g.add(
        box(
          0.18,
          0.025,
          0.02,
          new T.MeshStandardMaterial({
            color: 0xff1d19,
            emissive: 0xff1000,
            emissiveIntensity: 2,
          }),
          0,
          0.975,
          -0.976,
        ),
      );
    }
    if (build.kit === "Aero" && !naked)
      for (const side of [-1, 1]) {
        const wing = box(
          sport ? 0.1 : 0.22,
          0.015,
          sport ? 0.1 : 0.18,
          carbon,
          side * (sport ? 0.22 : 0.32),
          0.82,
          0.52,
        );
        wing.rotation.z = side * 0.1;
        g.add(wing);
      }
    if (build.livery !== "Stealth") {
      const decalmat = new T.MeshStandardMaterial({
        map: numberTexture(build.number, build.paint),
        roughness: 0.4,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const plate = new T.Mesh(new T.PlaneGeometry(0.19, 0.2), decalmat);
      plate.position.set(0, 0.99, 0.719);
      plate.rotation.x = -0.5;
      if(!naked)g.add(plate);else {plate.geometry.dispose();}
      for (const side of [-1, 1]) {
        const p = new T.Mesh(new T.PlaneGeometry(0.15, 0.075), decalmat);
        p.rotation.y = (side * Math.PI) / 2;
        p.position.set(side * 0.132, 0.988, -0.79);
        g.add(p);
      }
      if (build.livery === "Stripes")
        for (const side of [-1, 1]) {
          const stripe = box(
            0.045,
            0.009,
            0.38,
            accent,
            side * 0.07,
            1.195,
            0.015,
          );
          stripe.rotation.x = 0.05;
          g.add(stripe);
        }
    }
    // Shaped front mudguard, radiator fins, flush fasteners and braided lines.
    const fenderPositions: number[] = [],
      fenderIndices: number[] = [];
    for (let i = 0; i <= 36; i++) {
      const a = Math.PI * (0.15 + (i / 36) * 0.7);
      for (const side of [-1, 1])
        fenderPositions.push(
          side * 0.092,
          0.33 + Math.sin(a) * 0.36,
          0.74 + Math.cos(a) * 0.36,
        );
      if (i < 36) {
        const n = i * 2;
        fenderIndices.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
      }
    }
    const fenderGeometry = new T.BufferGeometry();
    fenderGeometry.setAttribute(
      "position",
      new T.Float32BufferAttribute(fenderPositions, 3),
    );
    fenderGeometry.setIndex(fenderIndices);
    fenderGeometry.computeVertexNormals();
    const fenderPaint = paint.clone();
    fenderPaint.side = T.DoubleSide;
    const fender = new T.Mesh(fenderGeometry, fenderPaint);
    fender.name = "Curved front mudguard";
    this.front.add(fender);
    const cap = new T.Mesh(
      new T.CylinderGeometry(0.055, 0.055, 0.006, 32),
      silver,
    );
    cap.position.set(0, naked ? 1.243 : sport ? 1.165 : 1.211, 0.02);
    g.add(cap);
    for (const side of [-1, 1]) {
      const kneePad = ellipsoid(
        0.013,
        0.082,
        0.12,
        black,
        side * (sport ? 0.16 : 0.196),
        1.04,
        -0.12,
      );
      g.add(kneePad);
      for (const [y, z] of [
        [0.54, 0.02],
        [0.73, 0.43],
        [0.89, -0.7],
      ]) {
        const bolt = new T.Mesh(
          new T.CylinderGeometry(0.006, 0.006, 0.008, 6),
          silver,
        );
        bolt.rotation.z = Math.PI / 2;
        bolt.position.set(side * 0.25, y, z);
        g.add(bolt);
      }
      const line = new T.Mesh(
        new T.TubeGeometry(
          new T.CatmullRomCurve3([
            new T.Vector3(side * 0.16, 1.08, 0.48),
            new T.Vector3(side * 0.19, 0.77, 0.57),
            new T.Vector3(side * 0.13, 0.42, 0.72),
          ]),
          20,
          0.004,
          5,
          false,
        ),
        black,
      );
      this.front.add(line);
    }
    for (let fin = 0; fin < 14; fin++)
      g.add(box(0.29, 0.007, 0.025, silver, 0, 0.48 + fin * 0.02, 0.39));
    this.root.userData.design = build.bike;
    this.rider = new Rider(build);
    if (rider) g.add(this.rider.group);
    this.root.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = !(o.material instanceof T.MeshBasicMaterial);
        o.receiveShadow = !(o.material instanceof T.MeshBasicMaterial);
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        this.materials.push(...mats);
      }
    });
  }
  animate(b: Motorcycle, alpha: number, inputBrake = 0, dt = 1 / 60) {
    const p = b.previous;
    this.root.position.set(
      lerp(p.x, b.x, alpha),
      lerp(p.y, b.y, alpha),
      lerp(p.z, b.z, alpha),
    );
    let delta = b.heading - p.heading;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    this.root.rotation.y = p.heading + delta * alpha;
    this.leanGroup.rotation.z =
      lerp(p.lean, b.lean, alpha) +
      b.recoveryLean * (b.recoveryTime / 0.65) ** 2;
    this.leanGroup.rotation.x = -lerp(p.pitch, b.pitch, alpha);
    this.front.rotation.y = b.steering;
    this.front.position.y = 0.04 - b.frontCompression;
    this.swingarm.rotation.x = (b.rearCompression - 0.04) * 1.1;
    this.frontWheel.rotation.x = b.wheelSpin;
    this.rearWheel.rotation.x = b.wheelSpin;
    this.frontWheel.position.y = 0.33;
    this.rearWheel.position.y = 0.37 - b.rearCompression;
    this.rider.pose(
      b.lean,
      b.steering,
      inputBrake,
      b.speed,
      b.shiftTime,
      b.crashed ? b.crashTime : 0,
      dt,
      this.front.position.y,
    );
  }
  dispose() {
    const geos = new Set<T.BufferGeometry>(),
      mats = new Set<T.Material>(),
      textures = new Set<T.Texture>();
    this.root.traverse((o) => {
      if (o instanceof T.Mesh) {
        geos.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          mats.add(m);
          for (const value of Object.values(m))
            if (value instanceof T.Texture) textures.add(value);
        }
      }
    });
    this.rider.skeleton.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  }
}
