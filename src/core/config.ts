import { SPEED_UNITS, type SpeedUnit } from "./units";
import { clamp } from "./math";
export type Mode =
  "Quick Race" | "Championship" | "Time Trial" | "Practice" | "Free Ride";
export type BikeClass = "Superbike" | "Supersport" | "Naked";
export interface Build {
  name: string;
  bike: BikeClass;
  paint: string;
  finish: "Gloss" | "Matte" | "Metallic" | "Pearl";
  livery: "Factory" | "Stripes" | "Stealth";
  number: number;
  rims: string;
  wheels: "Forged" | "Split spoke";
  exhaust: "Titanium" | "Carbon" | "Shorty";
  screen: "Clear" | "Smoke" | "Tall";
  mirrors: boolean;
  lights: boolean;
  calipers: string;
  seat: "Race" | "Comfort";
  kit: "Aero" | "Standard";
  engine: number;
  ecu: number;
  pipe: number;
  suspension: number;
  brakes: number;
  tire: "Road" | "Sport" | "Slick";
  gearing: number;
  aero: number;
  rider: "Athletic" | "Tall" | "Compact";
  helmet: "Race" | "Street";
  suit: "One-piece" | "Two-piece";
  suitColor: string;
  accent: string;
  gloves: string;
  boots: string;
  visor: "Smoke" | "Gold" | "Clear";
  riderLivery: "Panels" | "Stripes";
}
export const DEFAULT_BUILD: Build = {
  name: "Factory 01",
  bike: "Superbike",
  paint: "#c1f663",
  finish: "Gloss",
  livery: "Factory",
  number: 27,
  rims: "#b7bdc3",
  wheels: "Forged",
  exhaust: "Titanium",
  screen: "Smoke",
  mirrors: false,
  lights: true,
  calipers: "#e9c56e",
  seat: "Race",
  kit: "Aero",
  engine: 0,
  ecu: 0,
  pipe: 0,
  suspension: 50,
  brakes: 0,
  tire: "Sport",
  gearing: 50,
  aero: 50,
  rider: "Athletic",
  helmet: "Race",
  suit: "One-piece",
  suitColor: "#242b2d",
  accent: "#c1f663",
  gloves: "#222629",
  boots: "#232a2d",
  visor: "Gold",
  riderLivery: "Panels",
};
export interface BikeSpec {
  mass: number;
  power: number;
  torque: number;
  redline: number;
  idle: number;
  drag: number;
  grip: number;
  brake: number;
  wheelbase: number;
  ratios: number[];
  finalDrive: number;
  spring: number;
  damping: number;
}
export function getSpec(b: Build): BikeSpec {
  const bases: Record<BikeClass, number[]> = {
    Superbike: [201, 151, 114, 14200, 0.35, 1.3],
    Supersport: [181, 91, 69, 15500, 0.32, 1.34],
    Naked: [190, 99, 103, 11500, 0.46, 1.24],
  };
  const [mass, power, torque, redline, drag, grip] = bases[b.bike];
  return {
    mass: mass + 76,
    power: power * (1 + b.engine * 0.065 + b.ecu * 0.028 + b.pipe * 0.023),
    torque: torque * (1 + b.engine * 0.06 + b.ecu * 0.025 + b.pipe * 0.018),
    redline: redline + b.ecu * 180,
    idle: 1500,
    drag: drag * (1 - (b.aero - 50) * 0.0015) * (b.kit === "Aero" ? 0.97 : 1),
    grip: grip * { Road: 0.86, Sport: 1, Slick: 1.1 }[b.tire],
    brake: 9.4 * (1 + b.brakes * 0.075),
    wheelbase: b.bike === "Naked" ? 1.45 : 1.42,
    ratios: [2.65, 2.05, 1.72, 1.5, 1.35, 1.23],
    finalDrive: 4.9 * (1 + (b.gearing - 50) * 0.004),
    spring: 26000 + b.suspension * 160,
    damping: 2900 + b.suspension * 13,
  };
}
export const SAVE_KEY = "race-garage-v1";
export interface SavedData {
  version: 1;
  current: Build;
  builds: Build[];
  bests: Record<string, number>;
  volume: number;
  muted: boolean;
  quality: string;
  manual: boolean;
  handling: "Assisted" | "Simulation";
  sensitivity: number;
  motionBlur: number;
  volumetrics: boolean;
  shadows: boolean;
  particles: boolean;
  speedUnit: SpeedUnit;
  speedSense: number;
  wetRoad: boolean;
  reflections: boolean;
  routeEvents: boolean;
  colorGrade: "Natural" | "Cinema" | "Neutral";
}
export function cleanBuild(raw: Partial<Build>): Build {
  const b = { ...DEFAULT_BUILD };
  for (const key of Object.keys(DEFAULT_BUILD) as (keyof Build)[]) {
    const v = raw[key],
      def = DEFAULT_BUILD[key];
    if (typeof def === "boolean" && typeof v === "boolean") (b as any)[key] = v;
    if (typeof def === "number" && typeof v === "number" && Number.isFinite(v))
      (b as any)[key] = clamp(
        v,
        0,
        key === "number"
          ? 999
          : ["suspension", "gearing", "aero"].includes(key)
            ? 100
            : 3,
      );
    if (typeof def === "string" && typeof v === "string") {
      const options: Partial<Record<keyof Build, string[]>> = {
        bike: ["Superbike", "Supersport", "Naked"],
        finish: ["Gloss", "Matte", "Metallic", "Pearl"],
        livery: ["Factory", "Stripes", "Stealth"],
        wheels: ["Forged", "Split spoke"],
        exhaust: ["Titanium", "Carbon", "Shorty"],
        screen: ["Clear", "Smoke", "Tall"],
        seat: ["Race", "Comfort"],
        kit: ["Aero", "Standard"],
        tire: ["Road", "Sport", "Slick"],
        rider: ["Athletic", "Tall", "Compact"],
        helmet: ["Race", "Street"],
        suit: ["One-piece", "Two-piece"],
        visor: ["Smoke", "Gold", "Clear"],
        riderLivery: ["Panels", "Stripes"],
      };
      if (key === "name") b.name = v.replace(/[<>]/g, "").slice(0, 32);
      else if (
        options[key]?.includes(v) ||
        (String(def).startsWith("#") && /^#[0-9a-f]{6}$/i.test(v))
      )
        (b as any)[key] = v;
    }
  }
  return b;
}
export function loadSave(): SavedData {
  const fresh: SavedData = {
    version: 1,
    current: { ...DEFAULT_BUILD },
    builds: [],
    bests: {},
    volume: 0.5,
    muted: false,
    quality: "Auto",
    manual: false,
    handling: "Assisted",
    sensitivity: 1,
    motionBlur: 0.35,
    volumetrics: true,
    shadows: true,
    particles: true,
    speedUnit: "km/h",
    speedSense: 1,
    wetRoad: true,
    reflections: true,
    routeEvents: true,
    colorGrade: "Natural",
  };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s?.version === 1) {
      fresh.current = cleanBuild(s.current || {});
      fresh.builds = Array.isArray(s.builds)
        ? s.builds.slice(0, 12).map(cleanBuild)
        : [];
      fresh.bests = Object.fromEntries(
        Object.entries(s.bests || {}).filter(
          ([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0,
        ),
      ) as Record<string, number>;
      fresh.volume = clamp(Number(s.volume) || 0, 0, 1);
      fresh.quality = ["Auto", "High", "Low"].includes(s.quality)
        ? s.quality
        : "Auto";
      fresh.manual = !!s.manual;
      if (SPEED_UNITS.includes(s.speedUnit)) fresh.speedUnit = s.speedUnit;
      if (["Natural", "Cinema", "Neutral"].includes(s.colorGrade))
        fresh.colorGrade = s.colorGrade;
      if (typeof s.speedSense === "number" && Number.isFinite(s.speedSense))
        fresh.speedSense = clamp(s.speedSense, 0, 1);
      fresh.handling = s.handling === "Simulation" ? "Simulation" : "Assisted";
      if (typeof s.sensitivity === "number" && Number.isFinite(s.sensitivity))
        fresh.sensitivity = clamp(s.sensitivity, 0.5, 1.5);
      if (typeof s.motionBlur === "number" && Number.isFinite(s.motionBlur))
        fresh.motionBlur = clamp(s.motionBlur, 0, 1);
      for (const key of [
        "muted",
        "volumetrics",
        "shadows",
        "particles",
        "wetRoad",
        "reflections",
        "routeEvents",
      ] as const)
        if (typeof s[key] === "boolean") fresh[key] = s[key];
    }
  } catch {
    /* Corrupt or blocked storage: a fresh profile is safe. */
  }
  return fresh;
}
export function persist(s: SavedData) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
