import * as T from "three";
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
  const m = new T.Mesh(new T.CylinderGeometry(rt, r, len, 12), mat);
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
  const m = new T.Mesh(new T.SphereGeometry(1, 24, 16), mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}
export function sculptedLoft(rings: number[][], mat: T.Material) {
  const vertices: number[] = [],
    indices: number[] = [],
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
  for (const [z, y, w, h] of sections)
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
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
    for (let i = 0; i < N; i++) {
      const a = end * N + i,
        b = end * N + ((i + 1) % N);
      indices.push(...(end === 0 ? [center, b, a] : [center, a, b]));
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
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
      const geo = new T.SphereGeometry(1, 18, 12);
      geo.scale(x, y, z);
      geo.translate(0, offset, 0);
      piece(geo, mat, index);
    };
    sphere(0.17, 0.19, 0.13, suit, 0);
    sphere(0.225, 0.25, 0.13, suit, 1, 0.15);
    sphere(0.23, 0.055, 0.138, accent, 1, 0.3);
    sphere(0.11, 0.17, 0.085, accent, 1, 0.13);
    // Leather shoulder / elbow armor, articulated limbs, knee sliders and boots.
    for (let side = 0; side < 2; side++) {
      const k = 2 + side * 6;
      const seg = (index: number, len: number, r: number, mat: T.Material) => {
        len *=
          build.rider === "Tall" ? 1.08 : build.rider === "Compact" ? 0.94 : 1;
        const geo = new T.CylinderGeometry(r * 0.76, r, len, 12, 6);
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
      sphere(0.083, 0.08, 0.082, accent, k, 0.02);
      seg(k + 1, 0.27, 0.055, suit);
      sphere(0.065, 0.075, 0.065, gloves, k + 2);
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
      sphere(0.082, 0.095, 0.14, boots, k + 5);
    }
    const helmetMat = material(build.accent, 0.2, 0.23);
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
      0.75,
      0.16,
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
    const vent = box(0.1, 0.014, 0.012, dark, 0, -0.052, 0.153);
    this.bones[14].add(vent);
    const helmetStripe = box(0.028, 0.012, 0.18, dark, 0, 0.2, -0.005);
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
        sign * 0.3 * Math.cos(steer) + 0.48 * Math.sin(steer),
        1.12 + frontTravel,
        0.48 * Math.cos(steer) - sign * 0.3 * Math.sin(steer),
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
    // Cast wheel assemblies: rounded tire profile, machined rotors and individual spokes.
    const wheel = (front: boolean) => {
      const wheel = new T.Group(),
        radius = 0.322;
      const tire = new T.Mesh(
        new T.TorusGeometry(0.248, 0.075, 12, 48),
        rubber,
      );
      tire.rotation.y = Math.PI / 2;
      tire.scale.z = front ? 0.85 : 1.12;
      wheel.add(tire);
      const r = new T.Mesh(new T.TorusGeometry(0.21, 0.022, 8, 40), rim);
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
        const disc = new T.Mesh(new T.RingGeometry(0.115, 0.184, 40), silver);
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
    // Continuous lofted body panels instead of primitive boxes.
    g.add(
      loft(
        [
          [-0.6, 0.91, 0.1, 0.045],
          [-0.4, 0.97, 0.17, 0.07],
          [-0.18, 1.02, 0.205, 0.14],
          [0.05, 1.04, 0.215, 0.17],
          [0.26, 0.99, 0.19, 0.15],
          [0.36, 0.91, 0.1, 0.06],
        ],
        paint,
      ),
    );
    if (!naked) {
      g.add(
        loft(
          [
            [0.06, 0.53, 0.17, 0.15],
            [0.25, 0.66, 0.245, 0.25],
            [0.46, 0.83, 0.24, 0.26],
            [0.68, 0.9, 0.16, 0.16],
            [0.79, 0.88, 0.015, 0.025],
          ],
          paint,
        ),
      );
      for (const side of [-1, 1]) {
        const coords = [
          [-0.3, 0.5],
          [0.04, 0.37],
          [0.43, 0.45],
          [0.62, 0.74],
          [0.38, 0.86],
          [0.09, 0.79],
        ];
        const verts = coords.map(
          ([z, y]) =>
            new T.Vector3(side * (0.225 + Math.max(0, z) * 0.025), y, z),
        );
        const tris = T.ShapeUtils.triangulateShape(
          coords.map(([z, y]) => new T.Vector2(z, y)),
          [],
        ).flat();
        const geo = new T.BufferGeometry().setFromPoints(verts);
        geo.setIndex(side === 1 ? tris : tris.slice().reverse());
        geo.computeVertexNormals();
        const shell = new T.Mesh(geo, paint);
        g.add(shell);
        const badge = box(
          0.012,
          0.023,
          0.23,
          build.livery === "Stealth" ? carbon : accent,
          side * 0.241,
          0.62,
          0.12,
        );
        badge.rotation.x = -0.34;
        g.add(badge);
        const panel = box(0.02, 0.11, 0.33, black, side * 0.243, 0.75, 0.3);
        panel.rotation.x = 0.32;
        g.add(panel);
        const stripe = box(
          0.021,
          0.03,
          0.28,
          build.livery === "Stealth" ? carbon : accent,
          side * 0.243,
          0.86,
          0.33,
        );
        stripe.rotation.x = 0.3;
        g.add(stripe);
      }
    } else {
      g.add(ellipsoid(0.16, 0.13, 0.06, black, 0, 0.96, 0.58));
      g.add(box(0.32, 0.1, 0.04, silver, 0, 0.96, 0.635));
    }
    g.add(
      loft(
        [
          [-0.99, 0.99, 0.045, 0.015],
          [-0.82, 0.98, 0.13, 0.05],
          [-0.58, 0.91, 0.155, 0.07],
          [-0.42, 0.89, 0.12, 0.04],
        ],
        paint,
      ),
    );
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
      clearcoat: 1,
    });
    const wind = new T.Mesh(
      new T.SphereGeometry(0.26, 24, 16, 0, Math.PI, 0, Math.PI * 0.48),
      screenMat,
    );
    wind.scale.set(0.85, build.screen === "Tall" ? 1.5 : 1, 1);
    wind.rotation.x = -0.55;
    wind.position.set(0, 1.02, naked ? 0.43 : 0.48);
    g.add(wind);
    this.front.add(
      tube([-0.31, 1.12, 0.48], [0.31, 1.12, 0.48], 0.017, silver),
    );
    for (const side of [-1, 1])
      this.front.add(
        tube(
          [side * 0.23, 1.12, 0.48],
          [side * 0.34, 1.12, 0.48],
          0.026,
          rubber,
        ),
      );
    const dashboard = box(0.19, 0.085, 0.027, black, 0, 1.1, 0.43);
    dashboard.rotation.x = -0.45;
    g.add(dashboard);
    const display = box(
      0.145,
      0.05,
      0.004,
      material(0x8be3bb, 0.1, 0.25),
      0,
      1.11,
      0.409,
    );
    display.rotation.x = -0.45;
    g.add(display);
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
      for (const side of [-1, 1])
        g.add(
          ellipsoid(0.07, 0.018, 0.015, lightmat, side * 0.085, 0.9, 0.755),
        );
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
    if (build.kit === "Aero")
      for (const side of [-1, 1]) {
        const wing = box(0.19, 0.015, 0.14, carbon, side * 0.28, 0.82, 0.52);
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
      g.add(plate);
      for (const side of [-1, 1]) {
        const p = new T.Mesh(new T.PlaneGeometry(0.21, 0.13), decalmat);
        p.rotation.y = (side * Math.PI) / 2;
        p.position.set(side * 0.14, 1.0, -0.79);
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
    if (sport) g.scale.set(0.97, 0.98, 0.98);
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
          if (m.map) textures.add(m.map);
        }
      }
    });
    this.rider.skeleton.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => t.dispose());
  }
}
