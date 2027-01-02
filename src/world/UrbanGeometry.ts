import * as T from "three";
import { WorldStream } from "./WorldStream";
import type { Track } from "./Track";
import type { Heightfield } from "./Heightfield";
import { seeded } from "../core/math";
import { urbanSurface } from "./UrbanMaterials";

type Transform = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  yaw?: number;
  tint?: T.Color;
};
type Fixture = {
  position: T.Vector3;
  color: number;
  intensity: number;
  distance: number;
};
export const CITY_LIGHT_BUDGET = 8;
export const CITY_SHOPS = [
  "KITA COFFEE",
  "NORTHLINE HOTEL",
  "MIDNIGHT MARKET",
  "MOTOR WORKS",
  "DISTRICT RECORDS",
  "CENTRAL STATION",
];

/** A fixed light pool: thousands of fixtures never become thousands of lights.
 * Every active light illuminates the actual bike, rider and road with distance falloff.
 */
export function cityLightPool(root: T.Group, fixtures: Fixture[]) {
  const lights = Array.from({ length: CITY_LIGHT_BUDGET }, () => {
    const l = new T.PointLight(0xffffff, 0, 28, 2);
    l.name = "Pooled city luminaire";
    root.add(l);
    return l;
  });
  const update = (x: number, z: number, budget = CITY_LIGHT_BUDGET) => {
    budget = Math.max(0, Math.min(CITY_LIGHT_BUDGET, Math.floor(budget)));
    const nearest = fixtures
      .map((f) => ({ f, d: (f.position.x - x) ** 2 + (f.position.z - z) ** 2 }))
      .filter((e) => e.d < 95 ** 2)
      .sort((a, b) => a.d - b.d)
      .slice(0, budget);
    lights.forEach((l, i) => {
      const f = nearest[i]?.f;
      l.visible = i < budget;
      l.intensity = f?.intensity ?? 0;
      if (f) {
        l.position.copy(f.position);
        l.color.setHex(f.color);
        l.distance = f.distance;
      }
    });
  };
  root.userData.updateLighting = update;
  root.userData.lightBudget = CITY_LIGHT_BUDGET;
  return update;
}

/** Original, depth-cued room atlas, not a claimed photographic building asset. */
function roomAtlas() {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const c = canvas.getContext("2d")!;
  const gradient = c.createLinearGradient(0, 0, 0, 256);
  gradient.addColorStop(0, "#7e7264");
  gradient.addColorStop(0.38, "#f2deba");
  gradient.addColorStop(1, "#695347");
  c.fillStyle = gradient;
  c.fillRect(0, 0, 512, 256);
  c.fillStyle = "#b5a184";
  c.beginPath();
  c.moveTo(0, 0);
  c.lineTo(90, 45);
  c.lineTo(90, 190);
  c.lineTo(0, 256);
  c.fill();
  c.fillStyle = "#746659";
  c.beginPath();
  c.moveTo(512, 0);
  c.lineTo(430, 45);
  c.lineTo(430, 190);
  c.lineTo(512, 256);
  c.fill();
  c.fillStyle = "#fff0ca";
  c.fillRect(150, 32, 210, 6);
  c.fillStyle = "#342d2a";
  c.fillRect(110, 166, 260, 9);
  c.fillRect(125, 175, 9, 48);
  c.fillRect(350, 175, 9, 48);
  c.fillStyle = "#273139";
  c.fillRect(180, 126, 70, 39);
  c.fillRect(190, 165, 8, 33);
  c.fillStyle = "#a7947a";
  for (let y = 16; y < 236; y += 15) c.fillRect(2, y, 45, 2);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
function signTexture(text: string, index: number) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 256;
  const c = canvas.getContext("2d")!;
  c.fillStyle = index % 2 ? "#16252b" : "#241c1b";
  c.fillRect(0, 0, 1024, 256);
  c.strokeStyle = index % 2 ? "#91d5d4" : "#f2c88c";
  c.lineWidth = 7;
  c.strokeRect(12, 12, 1000, 232);
  c.fillStyle = c.strokeStyle;
  c.font = "600 76px sans-serif";
  c.textAlign = "center";
  c.fillText(text, 512, 136, 940);
  c.font = "24px sans-serif";
  c.fillStyle = "#b3b7b1";
  c.fillText("MIDNIGHT DISTRICT  /  EST. 1998", 512, 197);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Close street walls, recessed glazing, shop arcades and layered roof silhouettes.
 * Registration stores only seeded descriptors and collision proxies. Geometry,
 * textures and detail are created by local stream factories, equally on PC/touch.
 */
export function createUrbanGeometry(
  track: Track,
  field: Heightfield,
  stream?: WorldStream,
) {
  const root = new T.Group();
  root.name = "Midnight District / street architecture";
  const queue = stream || new WorldStream(root),
    rng = seeded(503),
    fixtures: Fixture[] = [];
  let templates: ReturnType<typeof makeTemplates> | undefined;
  const makeTemplates = () => {
    const cube = queue.retain(new T.BoxGeometry()),
      pane = queue.retain(new T.PlaneGeometry(1, 1));
    const concrete = urbanSurface(queue, "concrete");
    const metal = queue.retain(
      new T.MeshStandardMaterial({
        name: "Painted street metal",
        color: 0x242d35,
        roughness: 0.48,
        metalness: 0.65,
      }),
    );
    const glass = queue.retain(
      new T.MeshPhysicalMaterial({
        name: "Recessed architectural glazing",
        color: 0x182b37,
        metalness: 0.32,
        roughness: 0.19,
        clearcoat: 1,
        clearcoatRoughness: 0.12,
      }),
    );
    const skyline = queue.retain(concrete.clone());
    skyline.name = "Distant city towers / window-grid material";
    skyline.color.setHex(0x536477);
    skyline.emissive.setHex(0xffd5a0);
    skyline.emissiveIntensity = 0.6;
    skyline.onBeforeCompile = (shader, renderer) => {
      concrete.onBeforeCompile(shader, renderer);
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        vec2 wallUv=abs(cityNormal.x)>.6?cityWorld.zy:cityWorld.xy;
        vec2 cell=fract(wallUv/vec2(2.8,3.4));
        float cityWindow=step(.19,cell.x)*step(cell.x,.78)*step(.18,cell.y)*step(cell.y,.76)*(1.-step(.7,abs(cityNormal.y)));
        float cityLit=step(.68,fract(sin(dot(floor(wallUv/vec2(2.8,3.4)),vec2(17.13,63.71)))*43758.54));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015,.025,.04),cityWindow);
      `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          "#include <emissivemap_fragment>\ntotalEmissiveRadiance*=cityWindow*cityLit;",
        );
    };
    skyline.customProgramCacheKey = () => "city-skyline-window-grid";
    const atlas = roomAtlas();
    if (atlas) queue.retain(atlas);
    const rooms = queue.retain(
      new T.MeshPhysicalMaterial({
        name: "Depth-cued illuminated rooms",
        map: atlas,
        emissiveMap: atlas,
        emissive: 0xffd9a6,
        emissiveIntensity: 0.85,
        color: 0xb6b8b5,
        roughness: 0.32,
        metalness: 0.05,
        clearcoat: 0.5,
      }),
    );
    rooms.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\n#ifdef USE_COLOR\n totalEmissiveRadiance*=vColor;\n#endif",
      );
    };
    const warm = queue.retain(
      new T.MeshBasicMaterial({
        name: "Warm white architectural light",
        color: new T.Color(0xffd2a0).multiplyScalar(2),
      }),
    );
    const cool = queue.retain(
      new T.MeshBasicMaterial({
        name: "Cool signage light",
        color: new T.Color(0x8dc7e4).multiplyScalar(2),
      }),
    );
    const red = queue.retain(
      new T.MeshStandardMaterial({
        color: 0x681f20,
        emissive: 0xff4030,
        emissiveIntensity: 0.8,
        roughness: 0.4,
      }),
    );
    const signs = CITY_SHOPS.map((text, i) => {
      const texture = signTexture(text, i);
      if (texture) queue.retain(texture);
      return queue.retain(
        new T.MeshStandardMaterial({
          name: `Illuminated shop sign / ${text}`,
          map: texture,
          emissiveMap: texture,
          emissive: 0xffffff,
          emissiveIntensity: 1.15,
          roughness: 0.45,
        }),
      );
    });
    return {
      cube,
      pane,
      concrete,
      skyline,
      metal,
      glass,
      rooms,
      warm,
      cool,
      red,
      signs,
    };
  };
  function mesh(
    g: T.Group,
    w: number,
    h: number,
    d: number,
    mat: T.Material,
    x = 0,
    y = 0,
    z = 0,
  ) {
    const m = new T.Mesh((templates ??= makeTemplates()).cube, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  }
  function batch(
    g: T.Group,
    name: string,
    geometry: T.BufferGeometry,
    material: T.Material,
    list: Transform[],
  ) {
    if (!list.length) return;
    const m = new T.InstancedMesh(geometry, material, list.length),
      dummy = new T.Object3D();
    m.name = name;
    list.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.rotation.set(0, p.yaw || 0, 0);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      if (p.tint) m.setColorAt(i, p.tint);
    });
    m.castShadow = name !== "Recessed room windows";
    m.receiveShadow = true;
    m.computeBoundingSphere();
    g.add(m);
  }
  function packBoxes(g: T.Group) {
    if (!templates) return;
    const groups = new Map<T.Material, T.Mesh[]>();
    for (const child of [...g.children]) {
      if (
        !(child instanceof T.Mesh) ||
        child instanceof T.InstancedMesh ||
        child.geometry !== templates.cube ||
        Array.isArray(child.material)
      )
        continue;
      if (!groups.has(child.material)) groups.set(child.material, []);
      groups.get(child.material)!.push(child);
    }
    for (const [material, list] of groups) {
      if (list.length < 2) continue;
      const instanced = new T.InstancedMesh(
        templates.cube,
        material,
        list.length,
      );
      instanced.name = `Instanced city kit / ${material.name || "street detail"}`;
      list.forEach((m, i) => {
        m.updateMatrix();
        instanced.setMatrixAt(i, m.matrix);
        m.removeFromParent();
      });
      instanced.castShadow = instanced.receiveShadow = true;
      instanced.computeBoundingSphere();
      g.add(instanced);
    }
  }
  let buildings = 0;
  for (let distance = 0; distance < track.length; distance += 29)
    for (const side of [-1, 1]) {
      const p = track.at(distance / track.length),
        yaw = Math.atan2(p.tangent.x, p.tangent.z);
      const w = 11 + rng() * 6,
        d = 20 + rng() * 5,
        h = 16 + Math.floor(rng() * 13) * 3.3;
      const offset = track.info.width / 2 + 10 + w / 2 + rng() * 3;
      const pos = p.position.clone().addScaledVector(p.normal, side * offset);
      if (
        field.clearance(pos.x, pos.z) <
        Math.hypot(w, d) / 2 + track.info.width / 2 + 5
      )
        continue;
      // Street-facing buildings use the pavement level, not a hill crest under a flat footprint.
      pos.y = p.position.y - 0.28;
      const index = buildings++,
        kind = index % 4;
      const proxy = new T.Group();
      proxy.userData.physicsBox = {
        center: [pos.x, pos.y + h / 2, pos.z],
        half: [w / 2, h / 2, d / 2],
        yaw,
      };
      root.add(proxy);
      const shopPos = pos
        .clone()
        .addScaledVector(p.normal, -side * (w / 2 + 0.4));
      shopPos.y += 3.4;
      fixtures.push({
        position: shopPos,
        color: index % 3 === 0 ? 0x8fc6e1 : 0xffc18b,
        intensity: 70,
        distance: 13,
      });
      queue.add(
        `urban:${distance}:${side}`,
        root,
        pos.x,
        pos.z,
        Math.hypot(w, d) / 2,
        () => {
          const t = (templates ??= makeTemplates()),
            g = new T.Group();
          g.position.copy(pos);
          g.rotation.y = yaw;
          g.name = `${kind === 0 ? "Glass office" : kind === 1 ? "Arcaded retail" : kind === 2 ? "Residential" : "Hotel"} / district block ${index}`;
          g.userData.cityBlock = true;
          mesh(g, w, h, d, t.concrete, 0, h / 2, 0);
          mesh(g, w + 0.4, 0.4, d + 0.4, t.metal, 0, h + 0.1, 0);
          mesh(
            g,
            w * 0.66,
            3.4,
            d * 0.58,
            t.concrete,
            -side * w * 0.12,
            h + 1.8,
            0,
          );
          mesh(g, 2.4, 1.2, 3.2, t.metal, w * 0.23, h + 0.9, d * 0.18);
          mesh(g, 1.6, 0.12, 2.4, t.metal, w * 0.23, h + 1.58, d * 0.18);
          const front = -side * (w / 2 + 0.06),
            facing = (-side * Math.PI) / 2;
          const frames: Transform[] = [],
            panes: Transform[] = [],
            dark: Transform[] = [],
            ledges: Transform[] = [];
          const cols = Math.max(4, Math.floor(d / 2.8)),
            spacing = (d - 1.6) / cols,
            floors = Math.floor((h - 4.5) / 3.3);
          for (let floor = 0; floor < floors; floor++) {
            const y = 5 + floor * 3.3;
            for (let col = 0; col < cols; col++) {
              const z = -d / 2 + 0.8 + (col + 0.5) * spacing,
                lit = (floor * 17 + col * 13 + index * 7) % 11 < 4;
              const target = lit ? panes : dark;
              target.push({
                x: front - side * 0.02,
                y,
                z,
                sx: 1.85,
                sy: 2.05,
                sz: 1,
                yaw: facing,
                tint: new T.Color(
                  lit ? (col % 3 === 0 ? 0x9eb5c4 : 0xffe1b6) : 0x9da8ad,
                ),
              });
              frames.push(
                {
                  x: front - side * 0.08,
                  y,
                  z: z - 0.99,
                  sx: 0.18,
                  sy: 2.35,
                  sz: 0.09,
                },
                {
                  x: front - side * 0.08,
                  y,
                  z: z + 0.99,
                  sx: 0.18,
                  sy: 2.35,
                  sz: 0.09,
                },
                {
                  x: front - side * 0.08,
                  y: y + 1.12,
                  z,
                  sx: 0.18,
                  sy: 0.1,
                  sz: 2.05,
                },
                {
                  x: front - side * 0.08,
                  y: y - 1.12,
                  z,
                  sx: 0.18,
                  sy: 0.1,
                  sz: 2.05,
                },
              );
            }
            ledges.push({
              x: front - side * 0.15,
              y: y - 1.2,
              z: 0,
              sx: 0.42,
              sy: 0.13,
              sz: d,
            });
          }
          // All four elevations are finished: turning into a street must not
          // reveal an untextured blank side on an otherwise detailed building.
          for (const [axis, direction] of [
            ["x", side],
            ["z", -1],
            ["z", 1],
          ] as const) {
            const span = axis === "x" ? d : w,
              count = Math.max(3, Math.floor(span / 2.8));
            for (let floor = 0; floor < floors; floor++)
              for (let col = 0; col < count; col++) {
                const y = 5 + floor * 3.3,
                  along =
                    -span / 2 + 0.8 + ((col + 0.5) * (span - 1.6)) / count;
                const x = axis === "x" ? direction * (w / 2 + 0.08) : along;
                const z = axis === "z" ? direction * (d / 2 + 0.08) : along;
                const lit =
                  (floor * 13 + col * 7 + index * 3 + (axis === "z" ? 5 : 0)) %
                    11 <
                  3;
                (lit ? panes : dark).push({
                  x,
                  y,
                  z,
                  sx: 1.85,
                  sy: 2.05,
                  sz: 1,
                  yaw:
                    axis === "x"
                      ? (direction * Math.PI) / 2
                      : direction === 1
                        ? 0
                        : Math.PI,
                  tint: new T.Color(lit ? 0xeed9b7 : 0x8d9da8),
                });
                for (const edge of [-1, 1]) {
                  frames.push({
                    x: axis === "x" ? x : along + edge * 0.99,
                    y,
                    z: axis === "z" ? z : along + edge * 0.99,
                    sx: axis === "x" ? 0.18 : 0.09,
                    sy: 2.35,
                    sz: axis === "x" ? 0.09 : 0.18,
                  });
                  frames.push({
                    x,
                    y: y + edge * 1.12,
                    z,
                    sx: axis === "x" ? 0.18 : 2.05,
                    sy: 0.1,
                    sz: axis === "x" ? 2.05 : 0.18,
                  });
                }
              }
          }
          batch(g, "Window mullions", t.cube, t.metal, frames);
          batch(g, "Recessed room windows", t.pane, t.rooms, panes);
          batch(g, "Reflective dark glazing", t.pane, t.glass, dark);
          batch(g, "Projecting stone ledges", t.cube, t.concrete, ledges);
          // Ground-floor arcade columns, shop glazing and a framed luminous fascia.
          for (let z = -d / 2 + 1; z < d / 2; z += 4.4) {
            mesh(g, 0.2, 2.8, 3.9, t.glass, front - side * 0.04, 1.9, z);
            mesh(
              g,
              0.48,
              3.7,
              0.36,
              t.concrete,
              front - side * 0.3,
              1.85,
              z - 2.1,
            );
            mesh(g, 0.8, 0.12, 3.9, t.metal, front - side * 0.35, 3.2, z);
          }
          mesh(g, 1.5, 0.2, d + 1, t.metal, front - side * 0.4, 3.75, 0);
          mesh(
            g,
            0.055,
            0.065,
            d * 0.94,
            kind === 0 ? t.cool : t.warm,
            front - side * 1.15,
            3.65,
            0,
          );
          const sign = new T.Mesh(t.pane, t.signs[index % t.signs.length]);
          sign.scale.set(Math.min(8, d * 0.58), 1.65, 1);
          sign.position.set(front - side * 0.4, 4.25, 0);
          sign.rotation.y = facing;
          sign.name = CITY_SHOPS[index % CITY_SHOPS.length];
          g.add(sign);
          if (kind === 3) {
            mesh(g, 0.65, 9.5, 1.7, t.metal, front - side * 0.6, 10, d * 0.35);
            mesh(g, 0.08, 8.8, 1.15, t.red, front - side * 0.96, 10, d * 0.35);
          }
          // Real fire-escape platforms/rails break up the flat silhouette.
          if (kind === 2)
            for (let y = 7; y < h - 3; y += 6.6) {
              mesh(
                g,
                1.4,
                0.12,
                3.8,
                t.metal,
                front - side * 0.5,
                y,
                -d * 0.26,
              );
              for (const z of [-d * 0.26 - 1.7, -d * 0.26 + 1.7])
                mesh(
                  g,
                  0.06,
                  1.05,
                  0.06,
                  t.metal,
                  front - side * 1.1,
                  y + 0.52,
                  z,
                );
              mesh(
                g,
                0.07,
                0.07,
                3.6,
                t.metal,
                front - side * 1.1,
                y + 1.05,
                -d * 0.26,
              );
            }
          packBoxes(g);
          return g;
        },
      );
    }
  let skylineCount = 0;
  for (let z = field.minZ + 500; z < field.minZ + field.size - 500; z += 85)
    for (let x = field.minX + 500; x < field.minX + field.size - 500; x += 85) {
      const clearance = field.clearance(x, z);
      if (clearance < 95 || clearance > 235) continue;
      const w = 19 + rng() * 10,
        d = 18 + rng() * 10,
        h = 48 + rng() * 65,
        y = field.height(x, z),
        index = skylineCount++;
      const proxy = new T.Group();
      proxy.userData.physicsBox = {
        center: [x, y + h / 2, z],
        half: [w / 2, h / 2, d / 2],
        yaw: 0,
      };
      root.add(proxy);
      queue.add(`city-skyline:${index}`, root, x, z, 22, () => {
        const t = (templates ??= makeTemplates()),
          g = new T.Group();
        g.name = "Layered city skyline";
        g.position.set(x, y, z);
        g.userData.citySkyline = true;
        mesh(g, w, h, d, t.skyline, 0, h / 2, 0);
        mesh(g, w * 0.7, h * 0.18, d * 0.72, t.skyline, -w * 0.08, h * 1.09, 0);
        mesh(g, 0.3, 7, 0.3, t.metal, 0, h * 1.18 + 3.5, 0);
        return g;
      });
    }
  root.userData.skylineCount = skylineCount;
  // One detailed street tile contains both sides, rather than spending separate
  // resident slots on every lamp, bin, tree planter and drainage grate.
  for (let distance = 0; distance < track.length; distance += 36) {
    const p = track.at(distance / track.length),
      yaw = Math.atan2(p.tangent.x, p.tangent.z),
      i = Math.round(distance / 36);
    for (const side of [-1, 1]) {
      const location = p.position
        .clone()
        .addScaledVector(p.normal, side * (track.info.width / 2 + 2.15));
      location.y += 6.35;
      fixtures.push({
        position: location,
        color: i % 4 === 0 ? 0xc0d8ee : 0xffd7ad,
        intensity: 220,
        distance: 29,
      });
    }
    queue.add(`city-street:${i}`, root, p.position.x, p.position.z, 23, () => {
      const t = (templates ??= makeTemplates()),
        g = new T.Group();
      g.name = "City pavement / lamps, drains and furniture";
      g.position.copy(p.position);
      g.rotation.y = yaw;
      for (const side of [-1, 1]) {
        const x = side * (track.info.width / 2 + 4.1);
        mesh(g, 0.22, 7, 0.22, t.metal, x, 3.5, 0);
        mesh(g, 0.48, 0.6, 0.48, t.metal, x, 0.3, 0);
        mesh(g, 2.8, 0.14, 0.18, t.metal, x - side * 1.3, 7, 0);
        mesh(g, 1.4, 0.08, 0.5, t.warm, x - side * 1.95, 6.9, 0);
        // Raised stone curb, drainage slots and individually spaced pavement joints.
        for (let dz = -16; dz <= 16; dz += 4) {
          const road = track.at((distance + dz) / track.length);
          const local = road.position
            .clone()
            .addScaledVector(road.normal, side * (track.info.width / 2 + 3.5))
            .sub(p.position)
            .applyAxisAngle(new T.Vector3(0, 1, 0), -yaw);
          const curb = mesh(
            g,
            0.23,
            0.28,
            4.1,
            t.concrete,
            local.x,
            local.y + 0.07,
            local.z,
          );
          curb.rotation.y = Math.atan2(road.tangent.x, road.tangent.z) - yaw;
        }
        for (let z = -14; z < 16; z += 7) {
          mesh(
            g,
            0.5,
            0.03,
            1.15,
            t.metal,
            side * (track.info.width / 2 + 2.65),
            0.027,
            z,
          );
          for (let slot = 0; slot < 5; slot++)
            mesh(
              g,
              0.4,
              0.014,
              0.035,
              t.glass,
              side * (track.info.width / 2 + 2.65),
              0.045,
              z - 0.45 + slot * 0.22,
            );
        }
        const px = side * (track.info.width / 2 + 7.2);
        mesh(g, 1.7, 0.55, 3.2, t.concrete, px, 0.35, 8);
        mesh(g, 1.5, 0.04, 3, t.metal, px, 0.64, 8);
        // Slatted bench and its two grounded supports.
        for (let slat = 0; slat < 4; slat++)
          mesh(g, 0.12, 0.08, 2.2, t.metal, px - 0.3 + slat * 0.2, 0.59, -6);
        for (const z of [-6.8, -5.2])
          mesh(g, 0.7, 0.5, 0.1, t.metal, px, 0.29, z);
        mesh(g, 0.16, 0.65, 2.2, t.metal, px + side * 0.45, 0.9, -6);
        // Utility cabinet and a bus-stop shelter on alternate city blocks.
        if (i % 3 === 0) {
          mesh(g, 0.65, 1.3, 1, t.metal, px, 0.65, -10);
          mesh(g, 2.1, 0.14, 5.4, t.metal, px, 2.8, 0);
          for (const z of [-2.4, 2.4])
            mesh(g, 0.1, 2.8, 0.1, t.metal, px + side * 0.8, 1.4, z);
          mesh(g, 0.055, 2.1, 4.8, t.glass, px + side * 0.8, 1.5, 0);
          mesh(g, 0.8, 1.7, 0.08, t.signs[5], px, 1.6, 2.45);
        }
      }
      packBoxes(g);
      return g;
    });
  }
  root.userData.buildingCount = buildings;
  root.userData.fixtureCount = fixtures.length;
  cityLightPool(root, fixtures);
  return root;
}
