import { batchStaticHardware } from "./StaticBatch";
import { CrashDamage } from "./CrashDamage";
import { importedHead, importedCalipers } from "./ImportedDetails";
import {
  cockpitLayout,
  steeredGrip,
  STEERING_HEAD,
  STEERING_AXIS,
} from "./BikeArchitecture";
import { CrashRig } from "./CrashRig";
import { SuspensionRig } from "./SuspensionRig";
import { addMechanicalDetails } from "./MechanicalDetails";
import {
  tireCarcass,
  brakeRotor,
  fairingPanel,
  CoilCurve,
  tireNormal,
} from "./BikeGeometry";
import { garmentLimb, helmetShell, helmetVisor } from "./RiderGeometry";
import { vehicleTexture, releaseVehicleTexture } from "./VehicleAssets";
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
  active = true;
  headHidden = false;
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
    const suit = new T.MeshPhysicalMaterial({
        color: build.suitColor,
        roughness: 0.84,
        metalness: 0,
        sheen: 0.16,
        sheenRoughness: 0.8,
        sheenColor: 0x5e6265,
      }),
      accent = material(build.accent, 0.12, 0.5),
      dark = material(0x11181b, 0.08, 0.65),
      gloves = material(build.gloves, 0.08, 0.62),
      boots = material(build.boots, 0.05, 0.6);
    const albedo = vehicleTexture("rider/leather-color.jpg", 3),
      leather = vehicleTexture("rider/leather-normal.jpg", 3),
      roughness = vehicleTexture("rider/leather-roughness.jpg", 3);
    for (const mat of [suit, dark, gloves, boots, accent]) {
      mat.map = albedo;
      mat.normalMap = leather;
      mat.normalScale.set(0.15, 0.15);
      mat.roughnessMap = roughness;
      mat.metalness = 0;
      mat.envMapIntensity = 0.6;
      mat.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader
          .replace(
            "#include <map_fragment>",
            `
          #ifdef USE_MAP
            vec4 grain=texture2D(map,vMapUv);
            diffuseColor.rgb*=.82+.3*grain.g;
          #endif
        `,
          )
          .replace(
            "#include <roughnessmap_fragment>",
            "#include <roughnessmap_fragment>\nroughnessFactor = 0.6 + 0.35 * roughnessFactor;",
          );
      };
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
        0.0017,
        5,
        false,
      );
      piece(seam, accent, 1).name = "Double-stitched leather seam";
    }
    const zipper = new T.BoxGeometry(0.006, 0.37, 0.006);
    zipper.translate(0, 0.28, 0.113);
    piece(zipper, dark, 1);
    // An original sewn number patch and reflective upper-back insert make the
    // rider readable under actual street lights, without emissive clothing.
    let patchMap: T.CanvasTexture | null = null;
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = 256;
      canvas.height = 128;
      const c = canvas.getContext("2d")!;
      c.fillStyle = "#151d22";
      c.fillRect(0, 0, 256, 128);
      c.strokeStyle = "#a2a8a9";
      c.lineWidth = 3;
      c.setLineDash([3, 3]);
      c.strokeRect(5, 5, 246, 118);
      c.fillStyle = "#deded5";
      c.textAlign = "center";
      c.font = "700 68px sans-serif";
      c.fillText(String(build.number).padStart(2, "0"), 128, 77);
      c.font = "14px sans-serif";
      c.fillText("VALEZOR GT / MOTORSPORT", 128, 106);
      patchMap = new T.CanvasTexture(canvas);
      patchMap.colorSpace = T.SRGBColorSpace;
      patchMap.anisotropy = 4;
    }
    const patchMat = new T.MeshStandardMaterial({
      map: patchMap,
      color: 0xe3e2d8,
      roughness: 0.94,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    const patch = new T.PlaneGeometry(0.15, 0.075, 4, 2);
    patch.rotateY(Math.PI);
    patch.translate(0, 0.22, -0.145);
    piece(patch, patchMat, 1).name = "Embroidered rider number patch";
    const reflective = new T.MeshStandardMaterial({
      color: 0xbfc6c9,
      metalness: 0.35,
      roughness: 0.35,
    });
    for (const side of [-1, 1]) {
      const strip = new T.BoxGeometry(0.074, 0.008, 0.004);
      strip.translate(side * 0.13, 0.435, -0.128);
      piece(strip, reflective, 1).name = "Non-emissive reflective suit insert";
    }
    // Leather shoulder / elbow armor, articulated limbs, knee sliders and boots.
    for (let side = 0; side < 2; side++) {
      const k = 2 + side * 6;
      // Small fitted armor plates; the limbs themselves are continuous garments.
      sphere(0.066, 0.025, 0.06, dark, k, 0.022);
      const palm = new T.SphereGeometry(1, 24, 16);
      palm.scale(0.043, 0.027, 0.055);
      palm.translate(0, 0.003, -0.012);
      piece(palm, gloves, k + 2).name = "Fitted leather glove";
      for (let finger = 0; finger < 4; finger++) {
        const x = -0.028 + finger * 0.018;
        const curve = new T.CatmullRomCurve3([
          new T.Vector3(x, 0.006, 0.019),
          new T.Vector3(x, 0.002, 0.043),
          new T.Vector3(x, -0.022, 0.046),
          new T.Vector3(x, -0.035, 0.023),
        ]);
        piece(
          new T.TubeGeometry(curve, 14, 0.008, 8, false),
          gloves,
          k + 2,
        ).name = "Wrapped glove finger";
        const armor = new T.SphereGeometry(1, 12, 8);
        armor.scale(0.008, 0.006, 0.012);
        armor.translate(x, 0.029, 0.012);
        piece(armor, dark, k + 2);
      }
      const sign = side === 0 ? -1 : 1;
      const thumbCurve = new T.CatmullRomCurve3([
        new T.Vector3(sign * 0.035, 0.002, -0.015),
        new T.Vector3(sign * 0.052, -0.01, 0.009),
        new T.Vector3(sign * 0.041, -0.03, 0.026),
      ]);
      piece(new T.TubeGeometry(thumbCurve, 14, 0.011, 8, false), gloves, k + 2);
      sphere(
        0.081,
        0.027,
        0.071,
        build.riderLivery === "Panels" ? accent : dark,
        k + 3,
        0.34,
      );
      sphere(0.064, 0.09, 0.065, boots, k + 5);
      const shin = new T.SphereGeometry(1, 20, 16);
      shin.scale(0.047, 0.105, 0.018);
      shin.translate(0, 0.26, 0.058);
      piece(shin, dark, k + 4).name = "Molded boot shin protector";
      for (const side of [-1, 1]) {
        const ankle = new T.CylinderGeometry(0.022, 0.022, 0.008, 20);
        ankle.rotateZ(Math.PI / 2);
        ankle.translate(side * 0.062, -0.005, 0.015);
        piece(ankle, dark, k + 5);
      }
      for (let rib = 0; rib < 4; rib++) {
        const flex = new T.TorusGeometry(0.052, 0.003, 6, 20, Math.PI);
        flex.rotateY(Math.PI / 2);
        flex.translate(0, 0.035 + rib * 0.012, 0);
        piece(flex, dark, k + 5);
      }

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
      sphere(0.052, 0.03, 0.055, dark, k + 4);
    }
    const helmetMat = new T.MeshPhysicalMaterial({
      color: build.accent,
      metalness: 0.08,
      roughness: 0.27,
      clearcoat: 1,
      clearcoatRoughness: 0.19,
    });
    piece(helmetShell(build.helmet === "Race"), helmetMat, 14).name =
      "Apertured full-face helmet shell";
    const visor = new T.MeshPhysicalMaterial({
      color:
        build.visor === "Gold"
          ? 0xa79769
          : build.visor === "Clear"
            ? 0xa9bdc1
            : 0x263239,
      metalness: build.visor === "Gold" ? 0.65 : 0.08,
      roughness: 0.12,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: build.visor === "Clear" ? 0.38 : 0.96,
      side: T.DoubleSide,
      depthWrite: false,
    });
    piece(helmetVisor(), visor, 14).name = "Recessed optical visor";
    // A balaclava and inset face keep a clear visor from revealing an empty shell.
    const lining = material(0x171a1c, 0, 0.92),
      skin = material(0xb67b59, 0, 0.78);
    const faceStart = this.parts.length;
    const head = new T.SphereGeometry(1, 24, 20);
    head.scale(0.117, 0.143, 0.126);
    head.translate(0, 0.012, 0);
    piece(head, lining, 14);
    const face = new T.SphereGeometry(1, 24, 16);
    face.scale(0.079, 0.064, 0.028);
    face.translate(0, 0.044, 0.115);
    piece(face, skin, 14);
    const nose = new T.SphereGeometry(1, 12, 12);
    nose.scale(0.013, 0.022, 0.016);
    nose.translate(0, 0.027, 0.141);
    piece(nose, skin, 14);
    for (const side of [-1, 1]) {
      const eye = new T.SphereGeometry(1, 12, 8);
      eye.scale(0.016, 0.005, 0.004);
      eye.translate(side * 0.031, 0.054, 0.141);
      piece(eye, lining, 14);
    }

    const fallbackFace = this.parts.slice(faceStart);
    const sealCurve = new T.CatmullRomCurve3([
      new T.Vector3(-0.135, -0.02, 0.065),
      new T.Vector3(-0.09, -0.018, 0.145),
      new T.Vector3(0, -0.018, 0.18),
      new T.Vector3(0.135, -0.02, 0.065),
      new T.Vector3(0.135, 0.095, 0.065),
      new T.Vector3(0, 0.103, 0.18),
      new T.Vector3(-0.135, 0.095, 0.065),
      new T.Vector3(-0.135, -0.02, 0.065),
    ]);
    piece(new T.TubeGeometry(sealCurve, 80, 0.0035, 7, false), dark, 14).name =
      "Visor aperture rubber seal";
    const chin = loft(
      [
        [-0.035, -0.07, 0.13, 0.045],
        [0.07, -0.065, 0.135, 0.04],
        [0.155, -0.055, 0.085, 0.027],
        [0.175, -0.06, 0.035, 0.02],
      ],
      helmetMat,
    );
    chin.name = "Sculpted helmet chin bar";
    this.bones[14].add(chin);
    for (const side of [-1, 1]) {
      const pivot = new T.Mesh(
        new T.CylinderGeometry(0.017, 0.017, 0.008, 20),
        dark,
      );
      pivot.rotation.z = Math.PI / 2;
      pivot.position.set(side * 0.143, 0.03, 0.048);
      this.bones[14].add(pivot);
      const vent = box(0.026, 0.006, 0.026, dark, side * 0.065, 0.165, 0.036);
      vent.rotation.z = side * 0.18;
      this.bones[14].add(vent);
    }
    const neckGeo = new T.CylinderGeometry(0.059, 0.069, 0.12, 24);
    neckGeo.translate(0, -0.16, -0.014);
    piece(neckGeo, dark, 14);
    const vent = box(0.065, 0.009, 0.012, dark, 0, -0.052, 0.175);
    this.bones[14].add(vent);
    const helmetStripe = ellipsoid(0.016, 0.004, 0.09, dark, 0, 0.188, -0.012);
    this.bones[14].add(helmetStripe);
    sphere(0.106, 0.014, 0.108, dark, 14, -0.115);
    if (build.helmet === "Race") {
      const spoiler = loft(
        [
          [-0.214, 0.022, 0.08, 0.006],
          [-0.182, 0.032, 0.123, 0.009],
          [-0.14, 0.036, 0.113, 0.012],
        ],
        helmetMat,
      );
      spoiler.name = "Helmet rear aerodynamic spoiler";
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
    this.group.updateMatrixWorld(true);
    // Convert rigid piece-local vertices to a real common bind pose before
    // adding blended garments. All meshes then share one coherent skeleton.
    for (const part of this.parts)
      part.geometry.applyMatrix4(
        this.bones[part.userData.riderBone].matrixWorld,
      );
    this.skeleton.calculateInverses();
    for (const part of this.parts) part.bind(this.skeleton, new T.Matrix4());
    const garmentMat = suit.clone();
    garmentMat.color.set(0xffffff);
    garmentMat.vertexColors = true;
    garmentMat.onBeforeCompile = suit.onBeforeCompile;
    const dye = new T.Color(build.suitColor),
      panelColor = new T.Color(build.suitColor).lerp(
        new T.Color(
          build.riderLivery === "Stripes" ? build.suitColor : build.accent,
        ),
        0.5,
      );
    for (let side = 0; side < 2; side++)
      for (const leg of [false, true]) {
        const k = 2 + side * 6 + (leg ? 3 : 0);
        const joints = [k, k + 1, k + 2].map((i) =>
          this.bones[i].getWorldPosition(new T.Vector3()),
        );
        const radii: [number, number, number] = leg
          ? [0.093, 0.067, 0.052]
          : [0.067, 0.048, 0.033];
        for (const [from, to, index] of [
          [0, 0.5, k],
          [0.5, 1, k + 1],
        ]) {
          const geo = garmentLimb(
            joints,
            k,
            k + 1,
            from,
            to,
            radii,
            panelColor,
            dye,
          );
          const mesh = new T.SkinnedMesh(geo, garmentMat);
          mesh.userData.riderBone = index;
          mesh.userData.continuousGarment = true;
          mesh.name = leg
            ? "Deforming tailored trouser leg"
            : "Deforming tailored leather sleeve";
          mesh.bind(this.skeleton, new T.Matrix4());
          mesh.frustumCulled = false;
          mesh.castShadow = true;
          this.group.add(mesh);
          this.parts.push(mesh);
        }
      }
    if (build.bike !== "Naked")
      void importedHead(
        this.skeleton,
        this.group,
        this.parts,
        fallbackFace,
        () => this.active,
        () => !this.headHidden,
      );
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
    pitch = 0,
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
    const style = this.build.ridingStyle ?? "Classic",
      hang = style === "Hang-off" ? 1.7 : style === "Attack" ? 1.35 : 1;
    const wheelie = clamp(pitch * 4, 0, 0.5),
      corner = clamp(Math.abs(lean), 0, 1);
    const shiftX = -lean * 0.11 * hang,
      tuck = clamp(speed / (style === "Attack" ? 48 : 65), 0, 1),
      hip = new T.Vector3(shiftX, 1.0 + (scale - 1) * 0.1, -0.35),
      shoulder = new T.Vector3(
        shiftX * 0.8,
        1.38 - tuck * 0.13 + brake * 0.055 + (scale - 1) * 0.35,
        0.04 + tuck * 0.14 + wheelie * 0.12,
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
      const hand = steeredGrip(this.build.bike, sign, steer);
      if (crash > 0) hand.copy(sh).add(new T.Vector3(sign * 0.22, -0.07, -0.3));
      const elbow = this.ik(
        sh,
        hand,
        0.29 * scale,
        0.27 * scale,
        new T.Vector3(
          sign * (style === "Attack" ? 1.6 : 1),
          -0.3 + corner * (style === "Attack" ? 0.3 : 0),
          -0.5,
        ),
      );
      this.bone(k, sh, elbow);
      this.bone(k + 1, elbow, hand);
      this.bone(k + 2, hand);
      this.orientBone(k + 2, 0, steer, sign * 0.04);
      const hipSide = hip.clone().add(new T.Vector3(sign * 0.13, -0.03, 0));
      const foot = new T.Vector3(
        sign * 0.24,
        0.53 + (side === 0 ? this.poseShift * 0.06 : 0),
        -0.24,
      );
      if (crash > 0)
        foot.copy(hipSide).add(new T.Vector3(sign * 0.15, -0.25, -0.42));
      const inside = sign === -Math.sign(lean);
      const knee = this.ik(
        hipSide,
        foot,
        0.4 * scale,
        0.39 * scale,
        new T.Vector3(
          sign * (0.45 + (inside ? corner * hang : corner * 0.25) * 0.8),
          -0.1 - (inside ? corner * 0.4 : 0),
          1,
        ),
      );
      this.bone(k + 3, hipSide, knee);
      this.bone(k + 4, knee, foot);
      this.bone(k + 5, foot);
      this.orientBone(k + 5, -0.3, 0, 0);
    }
  }
}
export class BikeModel {
  private retiredGeometry: T.BufferGeometry[] = [];
  private batched = false;
  optimizeStaticHardware() {
    if (this.batched) return;
    this.batched = true;
    const result = batchStaticHardware(this.root);
    this.retiredGeometry = result.retired;
    this.root.userData.hardwareBatch = {
      removed: result.removed,
      batches: result.batches,
    };
  }
  root = new T.Group();
  leanGroup = new T.Group();
  front = new T.Group();
  frontWheel = new T.Group();
  rearWheel = new T.Group();
  rider: Rider;
  swingarm = new T.Group();
  suspension = new T.Group();
  materials: T.Material[] = [];
  suspensionRig!: SuspensionRig;
  crashRig = new CrashRig();
  damageRig!: CrashDamage;
  tireMaterial!: T.MeshStandardMaterial;
  rearTireMaterial!: T.MeshStandardMaterial;
  brakeHeatMaterial!: T.MeshStandardMaterial;
  exhaustHeatMaterial!: T.MeshStandardMaterial;
  groundHeight: (x: number, z: number) => number = () => this.root.position.y;
  riderContact?: (p: T.Vector3, radius: number) => boolean;
  private crashLocal = Array.from({ length: 15 }, () => new T.Vector3());
  private crashInverse = new T.Matrix4();
  private crashAxis = new T.Vector3();
  private previousCrashTime = 0;
  instrumentCanvas = document.createElement("canvas");
  instrumentTexture!: T.CanvasTexture;
  cockpitGlass!: T.MeshPhysicalMaterial;
  setFirstPerson(active: boolean) {
    active = active && !this.crashRig.active;
    this.rider.group.visible = true;
    this.rider.headHidden = active;
    for (const part of this.rider.parts)
      part.visible =
        !part.userData.replacedFace &&
        (!active || [3, 4, 9, 10].includes(part.userData.riderBone));
    this.rider.bones[14].visible = !active;
    this.cockpitGlass.opacity = active
      ? 0.12
      : this.build.screen === "Clear"
        ? 0.27
        : 0.52;
  }
  get viewPose() {
    return {
      position: this.root.position,
      heading: this.root.rotation.y,
      lean: this.leanGroup.rotation.z,
      pitch: -this.leanGroup.rotation.x,
    };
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
    this.suspensionRig = new SuspensionRig(this.front, this.swingarm);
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
      metalness: build.finish === "Metallic" ? 0.65 : 0.06,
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
    rubber.bumpScale = 0.0003;
    const tireRubber = rubber.clone();
    this.tireMaterial = tireRubber;
    this.brakeHeatMaterial = silver.clone();
    this.brakeHeatMaterial.emissive.setRGB(1, 0.045, 0.002);
    this.brakeHeatMaterial.emissiveIntensity = 0;
    this.exhaustHeatMaterial = silver.clone();
    this.exhaustHeatMaterial.emissive.setRGB(1, 0.035, 0.001);
    this.exhaustHeatMaterial.emissiveIntensity = 0;
    tireRubber.normalMap =
      build.tire === "Slick"
        ? null
        : tireNormal(build.tire === "Road" ? 26 : 18);
    tireRubber.normalScale.set(0.35, 0.35);
    this.rearTireMaterial = tireRubber.clone();
    // Forged rim wells, tapered split spokes and floating drilled rotors.
    const wheel = (front: boolean) => {
      const assembly = new T.Group();
      assembly.name = front ? "Front wheel assembly" : "Rear wheel assembly";
      const tire = new T.Mesh(
        tireCarcass(
          front,
          build.bike === "Naked"
            ? undefined
            : build.bike === "Superbike"
              ? 0.105
              : 0.085,
        ),
        front ? tireRubber : this.rearTireMaterial,
      );
      tire.name = "Profiled radial tire with recessed tread";
      assembly.add(tire);
      const barrel = new T.Mesh(
        new T.CylinderGeometry(0.213, 0.213, front ? 0.103 : 0.15, 72, 1, true),
        rim,
      );
      barrel.rotation.z = Math.PI / 2;
      assembly.add(barrel);
      for (const side of [-1, 1]) {
        const lip = new T.Mesh(new T.TorusGeometry(0.213, 0.006, 8, 72), rim);
        lip.rotation.y = Math.PI / 2;
        lip.position.x = side * (front ? 0.052 : 0.076);
        assembly.add(lip);
      }
      const spokeCount =
        build.bike === "Naked"
          ? build.wheels === "Forged"
            ? 5
            : 10
          : build.bike === "Superbike"
            ? build.wheels === "Forged"
              ? 7
              : 6
            : build.wheels === "Forged"
              ? 6
              : 5;
      for (let i = 0; i < spokeCount; i++)
        for (const branch of build.wheels === "Forged" ? [-1, 1] : [0]) {
          const a = (i / spokeCount) * Math.PI * 2,
            b = a + 0.15 + branch * 0.12;
          const spoke = tube(
            [0, Math.cos(a) * 0.05, Math.sin(a) * 0.05],
            [0, Math.cos(b) * 0.207, Math.sin(b) * 0.207],
            build.wheels === "Forged" ? 0.009 : 0.007,
            rim,
          );
          spoke.scale.x = 0.75;
          assembly.add(spoke);
        }
      assembly.add(tube([-0.086, 0, 0], [0.086, 0, 0], 0.036, silver));
      const rotorGeo = brakeRotor(front);
      for (const side of front ? [-1, 1] : [1]) {
        const rotor = new T.Mesh(rotorGeo, this.brakeHeatMaterial);
        rotor.position.x = side * (front ? 0.08 : 0.098);
        rotor.name = "Through-drilled stainless brake rotor";
        assembly.add(rotor);
        const carrier = new T.Mesh(
          new T.RingGeometry(front ? 0.045 : 0.037, front ? 0.105 : 0.083, 48),
          black,
        );
        carrier.rotation.y = (side * Math.PI) / 2;
        carrier.position.x = rotor.position.x;
        assembly.add(carrier);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2,
            r = front ? 0.105 : 0.083;
          const bobbin = new T.Mesh(
            new T.CylinderGeometry(0.006, 0.006, 0.008, 10),
            caliper,
          );
          bobbin.rotation.z = Math.PI / 2;
          bobbin.position.set(
            rotor.position.x,
            Math.cos(a) * r,
            Math.sin(a) * r,
          );
          assembly.add(bobbin);
        }
      }
      return assembly;
    };
    this.frontWheel = wheel(true);
    this.frontWheel.position.set(0, 0.335, 0.74);
    this.front.add(this.frontWheel);
    g.add(this.front);
    this.rearWheel = wheel(false);
    this.rearWheel.position.set(0, 0.335, -0.71);
    this.swingarm.add(this.rearWheel);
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
      (build.bike === "Naked" ? g : this.front).add(
        tube(
          [side * 0.1, 0.67, 0.61],
          [side * 0.16, 1.04, 0.4],
          0.027,
          caliper,
        ),
      );
      this.suspensionRig.sliders.add(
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
    }
    g.add(this.swingarm);
    g.add(ellipsoid(0.205, 0.22, 0.24, carbon, 0, 0.56, -0.02));

    const shock = this.suspensionRig.shock;
    const spring = new T.Mesh(
      new T.TubeGeometry(new CoilCurve(), 192, 0.007, 8, false),
      caliper,
    );
    spring.name = "Continuous rear suspension coil";
    this.suspensionRig.spring.add(spring);
    const shaft = tube([0, 0, 0], [0, 0.26, 0], 0.014, silver);
    this.suspensionRig.shaft.add(shaft);
    const damper = tube([0, 0.15, 0], [0, 0.26, 0], 0.026, black);
    this.suspensionRig.spring.add(damper);
    g.add(shock);
    const naked = build.bike === "Naked",
      sport = build.bike === "Supersport",
      endurance = build.model === "Endurance" && !naked;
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
    if (endurance) {
      tank.scale.x = 1.11;
      tank.name = "Endurance expanded fuel tank";
    } else tank.name = `${build.bike} sculpted fuel tank`;
    g.add(tank);
    if (!naked) {
      const nose = loft(
        endurance
          ? [
              [0.28, 1.055, 0.22, 0.12],
              [0.47, 1.12, sport ? 0.23 : 0.27, 0.17],
              [0.66, 1.1, 0.23, 0.15],
              [0.83, 1.015, 0.2, 0.105],
              [0.91, 0.99, 0.14, 0.06],
            ]
          : sport
            ? [
                [0.3, 1.025, 0.16, 0.12],
                [0.46, 1.06, 0.195, 0.14],
                [0.61, 1.04, 0.19, 0.13],
                [0.74, 0.99, 0.13, 0.085],
                [0.82, 0.965, 0.06, 0.035],
              ]
            : [
                [0.3, 1.015, 0.235, 0.085],
                [0.47, 1.035, 0.265, 0.11],
                [0.62, 1.02, 0.24, 0.09],
                [0.735, 0.96, 0.205, 0.055],
                [0.82, 0.94, 0.15, 0.025],
              ],
        paint,
      );
      nose.name = endurance
        ? "Endurance high-volume nose cowl"
        : `${build.bike} angular nose cowl`;
      g.add(nose);
      const belly = loft(
        [
          [-0.3, 0.44, 0.07, 0.04],
          [-0.1, 0.415, 0.137, 0.035],
          [0.25, 0.43, 0.15, 0.05],
          [0.45, 0.5, 0.09, 0.04],
        ],
        carbon,
      );
      belly.name = "Carbon belly pan";
      g.add(belly);
      for (const side of [-1, 1]) {
        const panel = new T.Mesh(fairingPanel(side, sport), paint);
        panel.name = `${build.bike} beveled fairing with open cooling duct`;
        g.add(panel);
        const duct = box(
          0.014,
          0.097,
          0.14,
          carbon,
          side * (sport ? 0.18 : 0.213),
          0.795,
          0.3,
        );
        duct.rotation.x = -0.35;
        g.add(duct);
        for (let slat = 0; slat < 3; slat++) {
          const vane = box(
            0.028,
            0.006,
            0.1,
            black,
            side * (sport ? 0.197 : 0.229),
            0.76 + slat * 0.027,
            0.32,
          );
          vane.rotation.x = -0.3;
          g.add(vane);
        }
        for (const [z, y] of [
          [-0.21, 0.6],
          [0.4, 0.55],
          [0.5, 0.91],
        ]) {
          const screw = new T.Mesh(
            new T.CylinderGeometry(0.0045, 0.0045, 0.003, 8),
            silver,
          );
          screw.rotation.z = Math.PI / 2;
          screw.position.set(side * (sport ? 0.199 : 0.231), y, z);
          g.add(screw);
        }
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
    if (endurance) {
      tail.scale.x = 1.2;
      tail.scale.y = 0.97;
      tail.name = "Endurance enclosed tail profile";
    } else tail.name = `${build.bike} tail profile`;
    g.add(tail);
    if (!naked) {
      for (const side of [-1, 1]) {
        if (sport) {
          const intake = ellipsoid(
            0.055,
            0.041,
            0.024,
            black,
            side * 0.09,
            0.99,
            0.79,
          );
          intake.name = "Supersport recessed ram-air intake";
          g.add(intake);
          for (let k = 0; k < 4; k++)
            g.add(
              box(
                0.012,
                0.13,
                0.11,
                carbon,
                side * (0.18 + k * 0.004),
                0.64 + k * 0.022,
                0.16 - k * 0.055,
              ),
            );
          const rail = tube(
            [side * 0.11, 0.85, -0.72],
            [side * 0.14, 0.75, -0.27],
            0.014,
            silver,
          );
          rail.name = "Supersport exposed subframe rail";
          g.add(rail);
        } else {
          const wing = box(0.23, 0.014, 0.19, carbon, side * 0.29, 0.9, 0.53);
          wing.rotation.z = -side * 0.09;
          wing.name = "Superbike integrated twin-plane aerofoil";
          g.add(wing);
          const endplate = box(0.012, 0.07, 0.2, paint, side * 0.4, 0.9, 0.53);
          g.add(endplate);
          const blade = box(0.2, 0.012, 0.16, carbon, side * 0.28, 0.95, 0.52);
          g.add(blade);
          const tailVent = box(
            0.08,
            0.055,
            0.2,
            black,
            side * 0.105,
            1.02,
            -0.78,
          );
          tailVent.name = "Superbike split tail vent";
          g.add(tailVent);
        }
      }
    }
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
      opacity: build.screen === "Clear" ? 0.27 : 0.52,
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
      (naked ? 0.35 : 0.8) * (build.screen === "Tall" ? 1.5 : 1),
      1,
    );
    wind.rotation.x = -0.55;
    wind.position.set(0, 1.02, naked ? 0.43 : 0.48);
    g.add(wind);
    const layout = cockpitLayout(build.bike);
    if (naked) {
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
    } else {
      const clampPlate = box(0.36, 0.025, 0.13, silver, 0, 1.075, 0.46);
      clampPlate.name = `${build.bike} machined upper triple clamp`;
      this.front.add(clampPlate);
      for (const side of [-1, 1]) {
        const start = [side * 0.13, 1.075, 0.46],
          end = [side * (layout.gripX + 0.045), layout.gripY, layout.gripZ];
        const bar = tube(start, end, 0.015, silver);
        bar.name = `${build.bike} separate swept clip-on`;
        this.front.add(bar);
        this.front.add(
          tube(
            [side * (layout.gripX - 0.05), layout.gripY, layout.gripZ],
            end,
            0.025,
            rubber,
          ),
        );
        const cap = ellipsoid(
          0.015,
          0.025,
          0.025,
          black,
          side * (layout.gripX + 0.055),
          layout.gripY,
          layout.gripZ,
        );
        this.front.add(cap);
      }
    }
    const dash = new T.Group();
    dash.name = "Live rider instruments";
    dash.position.set(0, layout.dashY, layout.dashZ);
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
    if (sport) dash.scale.set(0.85, 1.13, 1);
    g.add(dash);
    this.updateInstruments({
      speed: 0,
      gear: 1,
      rpm: 1500,
      spec: { redline: 14000 },
    } as Motorcycle);
    g.add(tube([-0.17, 0.39, -0.14], [-0.17, 0.4, -0.58], 0.015, silver));
    // Mandrel-bent headers merge underneath the sump into the collector.
    for (let i = 0; i < 4; i++) {
      const x = -0.1 + i * 0.065;
      const header = new T.Mesh(
        new T.TubeGeometry(
          new T.CatmullRomCurve3([
            new T.Vector3(x, 0.62, 0.22),
            new T.Vector3(x, 0.47, 0.29),
            new T.Vector3(x, 0.3, 0.19),
            new T.Vector3(0.08 + i * 0.025, 0.27, -0.12),
            new T.Vector3(0.22, 0.28, -0.2),
          ]),
          40,
          0.017,
          12,
          false,
        ),
        this.exhaustHeatMaterial,
      );
      header.name = "Bent stainless exhaust header";
      g.add(header);
    }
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
    if (!naked && !sport) {
      const shield = box(0.075, 0.16, 0.37, carbon, 0.245, 0.39, -0.42);
      shield.rotation.x = -0.12;
      shield.name = "Superbike underslung exhaust heat shield";
      g.add(shield);
    }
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
        const bezel = new T.Mesh(
          new T.TorusGeometry(0.119, 0.005, 8, 48),
          black,
        );
        bezel.position.copy(lens.position);
        bezel.position.z += 0.003;
        g.add(bezel);
        const projector = new T.Mesh(
          new T.CircleGeometry(0.044, 32),
          new T.MeshPhysicalMaterial({
            color: 0xbac6c5,
            metalness: 0.25,
            roughness: 0.08,
            clearcoat: 1,
          }),
        );
        projector.position.set(0, 1.05, 0.695);
        g.add(projector);
      } else if (sport) {
        const lens = ellipsoid(0.055, 0.045, 0.022, lightmat, 0, 0.94, 0.765);
        lens.name = "Single projector headlamp";
        g.add(lens);
      } else
        for (const side of [-1, 1]) {
          const lens = ellipsoid(
            0.056,
            0.009,
            0.017,
            lightmat,
            side * 0.09,
            0.976,
            0.726,
          );
          const housing = ellipsoid(
            0.065,
            0.017,
            0.019,
            black,
            side * 0.09,
            0.976,
            0.716,
          );
          housing.rotation.z = side * -0.12;
          g.add(housing);
          lens.rotation.z = side * -0.12;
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
    if (endurance) {
      const housing = loft(
        [
          [0.73, 1.01, 0.19, 0.08],
          [0.86, 1.02, 0.2, 0.08],
          [0.93, 1.02, 0.17, 0.07],
        ],
        black,
      );
      housing.name = "Endurance twin projector housing";
      g.add(housing);
      for (const side of [-1, 1]) {
        const lens = new T.Mesh(
          new T.CircleGeometry(0.057, 32),
          new T.MeshStandardMaterial({
            color: 0xe5f6ff,
            emissive: 0xc6e9ff,
            emissiveIntensity: build.lights ? 1.5 : 0,
            roughness: 0.12,
          }),
        );
        lens.position.set(side * 0.085, 1.02, 0.937);
        lens.name = "Endurance circular projector";
        g.add(lens);
      }
      const tailBox = loft(
        [
          [-1.015, 1.055, 0.06, 0.055],
          [-0.82, 1.04, 0.13, 0.08],
          [-0.62, 0.97, 0.12, 0.05],
        ],
        paint,
      );
      tailBox.name = "Endurance tail cowl";
      g.add(tailBox);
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
      if (!naked) g.add(plate);
      else {
        plate.geometry.dispose();
      }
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
      const a = Math.PI * (0.17 + (i / 36) * 0.66);
      for (let j = 0; j <= 12; j++) {
        const x = (j / 12 - 0.5) * 0.158,
          r = 0.355 - 0.017 * Math.pow(Math.abs(x / 0.079), 2);
        fenderPositions.push(
          x,
          0.335 + Math.sin(a) * r,
          0.74 + Math.cos(a) * r,
        );
        if (i < 36 && j < 12) {
          const n = i * 13 + j;
          fenderIndices.push(n, n + 1, n + 13, n + 1, n + 14, n + 13);
        }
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
    addMechanicalDetails(g, this.front, this.rearWheel, build, {
      silver,
      black,
      carbon,
      caliper,
      rubber,
    });
    for (const child of [...this.front.children]) {
      if (child === this.suspensionRig.sliders) continue;
      // Origin-authored pipes have position.y=0 even when they are bars. Use
      // their actual envelope so suspension cannot lift the cockpit or grips.
      const lower = naked
        ? child.position.y < 0.69
        : new T.Box3().setFromObject(child).max.y < 0.81;
      if (lower) this.suspensionRig.sliders.add(child);
    }
    for (const name of [
      "Steel drive-chain link plates",
      "Drive-chain rollers",
    ]) {
      const chain = g.getObjectByName(name);
      if (chain) this.swingarm.add(chain);
    }
    this.suspensionRig.rebaseRear();
    this.suspensionRig.update(0.04, 0.04);
    if (!naked) {
      this.front.position.copy(STEERING_HEAD);
      for (const child of this.front.children)
        child.position.sub(STEERING_HEAD);
      this.suspensionRig.frontBase.copy(this.suspensionRig.sliders.position);
    }
    if (!naked)
      void importedCalipers(
        this.front,
        this.suspensionRig.sliders,
        this.suspensionRig.frontBase,
        () => !this.disposed,
        build.calipers,
      );
    this.root.userData.design = build.bike;
    this.rider = new Rider(build);
    if (rider) g.add(this.rider.group);
    this.damageRig = new CrashDamage(g, paint, this.rider.parts);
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
    this.damageRig.update(b.damage, b.impactSide);
    this.tireMaterial.normalScale.setScalar(0.35 * (1 - 0.9 * b.frontWear));
    this.tireMaterial.roughness = 0.88 - 0.16 * b.frontWear;
    this.rearTireMaterial.normalScale.setScalar(0.35 * (1 - 0.9 * b.rearWear));
    this.rearTireMaterial.roughness = 0.88 - 0.16 * b.rearWear;
    this.brakeHeatMaterial.emissiveIntensity =
      2 * Math.max(0, (b.brakeTemperature - 350) / 500) ** 2;
    this.exhaustHeatMaterial.emissiveIntensity =
      0.7 * Math.max(0, (b.exhaustTemperature - 500) / 350) ** 2;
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
    if (this.build.bike === "Naked") {
      this.front.rotation.set(0, b.steering, 0);
      this.front.position.y = 0;
    } else this.front.quaternion.setFromAxisAngle(STEERING_AXIS, b.steering);
    this.suspensionRig.update(b.frontCompression, b.rearCompression);
    this.frontWheel.rotation.x = b.wheelSpin;
    this.rearWheel.rotation.x = b.wheelSpin;
    if (b.crashed) {
      if (b.crashTime < this.previousCrashTime) this.crashRig.reset();
      this.previousCrashTime = b.crashTime;
      if (!this.crashRig.active) {
        // Seed from the last riding pose, before the chassis has fallen over.
        this.leanGroup.rotation.z = lerp(p.lean, b.lean, alpha);
        this.root.updateMatrixWorld(true);
        this.crashRig.start(
          this.rider.bones,
          b.crashSpeed || b.speed,
          b.heading,
          b.lean >= 0 ? 1 : -1,
        );
      }
      const t = b.crashTime;
      this.leanGroup.rotation.z =
        b.lean + Math.sin(t * 17) * 0.15 * Math.exp(-t * 2);
      this.leanGroup.rotation.y = Math.sin(t * 6) * 0.18 * Math.exp(-t * 1.4);
      this.leanGroup.position.y =
        0.12 * Math.min(1, t * 6) +
        Math.abs(Math.sin(t * 13)) * 0.06 * Math.exp(-t * 2);
      this.crashRig.update(dt, this.groundHeight, this.riderContact);
      this.root.updateMatrixWorld(true);
      this.crashInverse.copy(this.rider.group.matrixWorld).invert();
      for (let i = 0; i < 15; i++)
        this.crashLocal[i]
          .copy(this.crashRig.points[i])
          .applyMatrix4(this.crashInverse);
      const r = this.rider,
        q = this.crashLocal;
      r.bone(0, q[0]);
      r.bone(1, q[0], q[1]);
      this.crashAxis
        .copy(q[1])
        .sub(q[0])
        .normalize()
        .multiplyScalar(0.16)
        .add(q[14]);
      r.bone(14, q[14], this.crashAxis);
      for (const k of [2, 5, 8, 11]) {
        r.bone(k, q[k], q[k + 1]);
        r.bone(k + 1, q[k + 1], q[k + 2]);
        this.crashAxis
          .copy(q[k + 2])
          .sub(q[k + 1])
          .normalize()
          .multiplyScalar(0.1)
          .add(q[k + 2]);
        r.bone(k + 2, q[k + 2], this.crashAxis);
      }
    } else {
      this.crashRig.reset();
      this.previousCrashTime = 0;
      this.leanGroup.position.y =
        -(this.suspensionRig.frontTravel + this.suspensionRig.rearTravel) * 0.5;
      this.leanGroup.rotation.y = 0;
      this.rider.pose(
        b.lean,
        b.steering,
        inputBrake,
        b.speed,
        b.shiftTime,
        0,
        dt,
        0,
        b.pitch,
      );
    }
  }
  private disposed = false;
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.rider.active = false;
    const geos = new Set<T.BufferGeometry>(),
      mats = new Set<T.Material>(),
      textures = new Set<T.Texture>();
    const collect = (o: T.Object3D) => {
      if (o instanceof T.Mesh) {
        if (o instanceof T.InstancedMesh) o.dispose();
        geos.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          mats.add(m);
          for (const value of Object.values(m))
            if (value instanceof T.Texture) textures.add(value);
        }
      }
    };
    this.root.traverse(collect);
    this.retiredGeometry.forEach((g) => geos.add(g));
    this.retiredGeometry = [];
    if (!this.rider.group.parent) this.rider.group.traverse(collect);
    this.rider.skeleton.dispose();
    geos.forEach((g) => g.dispose());
    mats.forEach((m) => m.dispose());
    textures.forEach((t) => {
      if (!releaseVehicleTexture(t)) t.dispose();
    });
  }
}
