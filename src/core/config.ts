import { freshCareer, cleanCareer, type CareerState } from "./Career";
import { DEFAULT_KEYS, DEFAULT_PAD, cleanKeys, cleanPad } from "./Bindings";
import type { WeatherMode } from "../systems/SessionWeather";
import { SPEED_UNITS, type SpeedUnit } from "./units";
import { clamp } from "./math";
export type Mode =
  | "Quick Race"
  | "Championship"
  | "Time Trial"
  | "Practice"
  | "Free Ride"
  | "Career";
export const HANDLING_LEVELS = [
  "Arcade",
  "Assisted",
  "Sport",
  "Simulation",
] as const;
export type HandlingLevel = (typeof HANDLING_LEVELS)[number];
export type BikeClass = "Superbike" | "Supersport" | "Naked";
export interface Build {
  name: string;
  bike: BikeClass;
  model: "Factory" | "Endurance";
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
  frontPreload: number;
  rearPreload: number;
  frontCompressionDamping: number;
  frontReboundDamping: number;
  rearCompressionDamping: number;
  rearReboundDamping: number;
  frontPressure: number;
  rearPressure: number;
  gear1: number;
  gear2: number;
  gear3: number;
  gear4: number;
  gear5: number;
  gear6: number;
  tractionControl: number;
  abs: number;
  frameFlex: number;
  rider: "Athletic" | "Tall" | "Compact";
  ridingStyle: "Classic" | "Hang-off" | "Attack";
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
  model: "Factory",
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
  frontPreload: 8,
  rearPreload: 8,
  frontCompressionDamping: 50,
  frontReboundDamping: 50,
  rearCompressionDamping: 50,
  rearReboundDamping: 50,
  frontPressure: 2.2,
  rearPressure: 2.4,
  gear1: 2.65,
  gear2: 2.05,
  gear3: 1.72,
  gear4: 1.5,
  gear5: 1.35,
  gear6: 1.23,
  tractionControl: 0,
  abs: 0,
  frameFlex: 50,
  rider: "Athletic",
  ridingStyle: "Classic",
  helmet: "Race",
  suit: "One-piece",
  suitColor: "#242b2d",
  accent: "#c1f663",
  gloves: "#222629",
  boots: "#232a2d",
  visor: "Gold",
  riderLivery: "Panels",
};
/** Bounds are shared by save migration and the actual setup controls. */
export const SETUP_FIELDS = {
  frontPreload: {
    label: "Front preload",
    min: 0,
    max: 20,
    step: 1,
    unit: "mm",
  },
  rearPreload: { label: "Rear preload", min: 0, max: 20, step: 1, unit: "mm" },
  frontCompressionDamping: {
    label: "Front compression damping",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
  frontReboundDamping: {
    label: "Front rebound damping",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
  rearCompressionDamping: {
    label: "Rear compression damping",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
  rearReboundDamping: {
    label: "Rear rebound damping",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
  frontPressure: {
    label: "Front tire pressure",
    min: 1.6,
    max: 3.2,
    step: 0.05,
    unit: "bar",
  },
  rearPressure: {
    label: "Rear tire pressure",
    min: 1.6,
    max: 3.4,
    step: 0.05,
    unit: "bar",
  },
  gear1: {
    label: "First gear ratio",
    min: 2.1,
    max: 3.3,
    step: 0.01,
    unit: ":1",
  },
  gear2: {
    label: "Second gear ratio",
    min: 1.8,
    max: 2.09,
    step: 0.01,
    unit: ":1",
  },
  gear3: {
    label: "Third gear ratio",
    min: 1.55,
    max: 1.79,
    step: 0.01,
    unit: ":1",
  },
  gear4: {
    label: "Fourth gear ratio",
    min: 1.36,
    max: 1.54,
    step: 0.01,
    unit: ":1",
  },
  gear5: {
    label: "Fifth gear ratio",
    min: 1.26,
    max: 1.35,
    step: 0.01,
    unit: ":1",
  },
  gear6: {
    label: "Sixth gear ratio",
    min: 1,
    max: 1.25,
    step: 0.01,
    unit: ":1",
  },
  tractionControl: {
    label: "Traction control",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
  abs: { label: "ABS", min: 0, max: 100, step: 1, unit: "%" },
  frameFlex: {
    label: "Frame compliance",
    min: 0,
    max: 100,
    step: 1,
    unit: "%",
  },
} satisfies Partial<
  Record<
    keyof Build,
    { label: string; min: number; max: number; step: number; unit: string }
  >
>;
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
  const endurance = b.model === "Endurance" && b.bike !== "Naked";
  return {
    mass: mass + 76 + (endurance ? 8 : 0),
    power:
      power *
      (endurance ? 0.94 : 1) *
      (1 + b.engine * 0.065 + b.ecu * 0.028 + b.pipe * 0.023),
    torque:
      torque *
      (endurance ? 1.04 : 1) *
      (1 + b.engine * 0.06 + b.ecu * 0.025 + b.pipe * 0.018),
    redline: redline + b.ecu * 180,
    idle: 1500,
    drag:
      drag *
      (endurance ? 1.06 : 1) *
      (1 - (b.aero - 50) * 0.0015) *
      (b.kit === "Aero" ? 0.97 : 1),
    grip: grip * { Road: 0.86, Sport: 1, Slick: 1.1 }[b.tire],
    brake: 9.4 * (1 + b.brakes * 0.075),
    wheelbase: b.bike === "Naked" ? 1.45 : 1.42,
    ratios: [b.gear1, b.gear2, b.gear3, b.gear4, b.gear5, b.gear6],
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
  handling: HandlingLevel;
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
  career: CareerState;
  weather: WeatherMode;
  daylightCycle: boolean;
  springButtons: boolean;
  lensEffects: boolean;
  bloom: boolean;
  ambientOcclusion: boolean;
  keys: typeof DEFAULT_KEYS;
  pad: typeof DEFAULT_PAD;
}
export function cleanBuild(raw: Partial<Build>): Build {
  const b = { ...DEFAULT_BUILD };
  for (const key of Object.keys(DEFAULT_BUILD) as (keyof Build)[]) {
    const v = raw[key],
      def = DEFAULT_BUILD[key];
    if (typeof def === "boolean" && typeof v === "boolean") (b as any)[key] = v;
    if (
      typeof def === "number" &&
      typeof v === "number" &&
      Number.isFinite(v)
    ) {
      const range = SETUP_FIELDS[key as keyof typeof SETUP_FIELDS];
      const max =
        key === "number"
          ? 999
          : ["suspension", "gearing", "aero"].includes(key)
            ? 100
            : 3;
      (b as any)[key] = range
        ? Number(
            (
              Math.round(clamp(v, range.min, range.max) / range.step) *
              range.step
            ).toFixed(4),
          )
        : clamp(v, 0, max);
    }
    if (typeof def === "string" && typeof v === "string") {
      const options: Partial<Record<keyof Build, string[]>> = {
        bike: ["Superbike", "Supersport", "Naked"],
        model: ["Factory", "Endurance"],
        finish: ["Gloss", "Matte", "Metallic", "Pearl"],
        livery: ["Factory", "Stripes", "Stealth"],
        wheels: ["Forged", "Split spoke"],
        exhaust: ["Titanium", "Carbon", "Shorty"],
        screen: ["Clear", "Smoke", "Tall"],
        seat: ["Race", "Comfort"],
        kit: ["Aero", "Standard"],
        tire: ["Road", "Sport", "Slick"],
        rider: ["Athletic", "Tall", "Compact"],
        ridingStyle: ["Classic", "Hang-off", "Attack"],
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
  if (b.bike === "Naked") b.model = "Factory";
  return b;
}
export function setupPreset(build: Build, preset: string) {
  const setup = Object.fromEntries(
    Object.keys(SETUP_FIELDS).map((k) => [k, DEFAULT_BUILD[k as keyof Build]]),
  );
  if (preset === "Compliant")
    Object.assign(setup, {
      frontPreload: 5,
      rearPreload: 5,
      frontCompressionDamping: 30,
      rearCompressionDamping: 30,
      frontReboundDamping: 40,
      rearReboundDamping: 40,
    });
  else if (preset === "Firm")
    Object.assign(setup, {
      frontPreload: 12,
      rearPreload: 12,
      frontCompressionDamping: 70,
      rearCompressionDamping: 70,
      frontReboundDamping: 65,
      rearReboundDamping: 65,
    });
  else if (preset !== "Balanced") return build;
  return cleanBuild({ ...build, ...setup });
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
    career: freshCareer(),
    weather: "Static",
    daylightCycle: false,
    springButtons: true,
    lensEffects: true,
    bloom: true,
    ambientOcclusion: true,
    keys: { ...DEFAULT_KEYS },
    pad: { ...DEFAULT_PAD },
  };
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY) || "null");
    if (s?.version === 1) {
      fresh.current = cleanBuild(s.current || {});
      fresh.career = cleanCareer(s.career);
      fresh.keys = cleanKeys(s.keys);
      fresh.pad = cleanPad(s.pad);
      if (["Static", "Dry", "Rain", "Changeable"].includes(s.weather))
        fresh.weather = s.weather;
      if (typeof s.daylightCycle === "boolean")
        fresh.daylightCycle = s.daylightCycle;
      for (const key of [
        "springButtons",
        "lensEffects",
        "bloom",
        "ambientOcclusion",
      ] as const)
        if (typeof s[key] === "boolean") fresh[key] = s[key];
      fresh.builds = Array.isArray(s.builds)
        ? s.builds.slice(0, 12).map(cleanBuild)
        : [];
      fresh.bests = Object.fromEntries(
        Object.entries(s.bests || {}).filter(
          ([, v]) => typeof v === "number" && Number.isFinite(v) && v > 0,
        ),
      ) as Record<string, number>;
      fresh.volume = clamp(Number(s.volume) || 0, 0, 1);
      fresh.quality = ["Auto", "High", "Low", "Performance"].includes(s.quality)
        ? s.quality
        : "Auto";
      fresh.manual = !!s.manual;
      if (SPEED_UNITS.includes(s.speedUnit)) fresh.speedUnit = s.speedUnit;
      if (["Natural", "Cinema", "Neutral"].includes(s.colorGrade))
        fresh.colorGrade = s.colorGrade;
      if (typeof s.speedSense === "number" && Number.isFinite(s.speedSense))
        fresh.speedSense = clamp(s.speedSense, 0, 1);
      if (HANDLING_LEVELS.includes(s.handling)) fresh.handling = s.handling;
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

export function machineName(b: Pick<Build, "bike" | "model">) {
  return b.model === "Endurance" && b.bike !== "Naked"
    ? b.bike === "Superbike"
      ? "VX–1000 E"
      : "VX–600 E"
    : b.bike === "Superbike"
      ? "VX–1000 R"
      : b.bike === "Supersport"
        ? "VX–600 RS"
        : "VX–900 N";
}
