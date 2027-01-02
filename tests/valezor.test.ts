import { describe, it, expect, vi } from "vitest";
import {
  freshCareer,
  cleanCareer,
  completeCareer,
  purchaseUpgrade,
  careerBuild,
  CAREER_EVENTS,
  licensedBikes,
} from "../src/core/Career";
import {
  DEFAULT_BUILD,
  cleanBuild,
  getSpec,
  loadSave,
  persist,
  machineName,
} from "../src/core/config";
import {
  DEFAULT_KEYS,
  DEFAULT_PAD,
  cleanKeys,
  cleanPad,
} from "../src/core/Bindings";
import { SessionWeather } from "../src/systems/SessionWeather";
import { cameraPan, TachWarning } from "../src/systems/SpatialAudio";
import { Motorcycle, NO_INPUT } from "../src/physics/Motorcycle";
import { Track, TRACKS } from "../src/world/Track";
import { Replay } from "../src/systems/Replay";
import { AssetStatus } from "../src/systems/AssetStatus";
import { Rider } from "../src/vehicle/Model";
const valid = { finished: true, valid: true, position: 1 };
describe("VALEZOR private career", () => {
  it("starts affordable on a Naked and prevents garage stages bypassing ownership", () => {
    const c = freshCareer(),
      b = careerBuild({ ...DEFAULT_BUILD, model: "Endurance", engine: 3 }, c);
    expect(b.bike).toBe("Naked");
    expect(b.model).toBe("Factory");
    expect(b.engine).toBe(0);
    expect(c.credits).toBe(2000);
    const bought = purchaseUpgrade(c, "engine");
    expect(bought.state.credits).toBe(1000);
    expect(bought.state.upgrades.engine).toBe(1);
    expect(c.upgrades.engine).toBe(0);
    expect(careerBuild(DEFAULT_BUILD, bought.state).engine).toBe(1);
  });
  it("pays once, permits a better star result, and has a reachable 18-star finale", () => {
    let c = freshCareer();
    c = completeCareer(c, "rookie", { ...valid, position: 5 }).state;
    expect(c.stars).toBe(2);
    const credits = c.credits;
    c = completeCareer(c, "rookie", valid).state;
    expect(c.stars).toBe(3);
    expect(c.credits).toBe(credits);
    expect(completeCareer(c, "rookie", valid).state).toBe(c);
    for (const e of CAREER_EVENTS.slice(1))
      c = completeCareer(c, e.id, valid).state;
    expect(c.stars).toBe(18);
    expect(c.completed.length).toBe(6);
    expect(licensedBikes(c)).toEqual(["Naked", "Supersport", "Superbike"]);
    expect(cleanCareer(c)).toEqual(c);
  });
  it("rejects unfinished, invalid, locked, impossible position and non-podium finale rewards", () => {
    const c = freshCareer();
    for (const result of [
      { ...valid, valid: false },
      { ...valid, finished: false },
      { ...valid, position: NaN },
      { ...valid, position: 0 },
      { ...valid, position: 6 },
      { ...valid, position: 1.5 },
    ])
      expect(completeCareer(c, "rookie", result).state).toBe(c);
    expect(completeCareer(c, "coast", valid).state).toBe(c);
    const unlocked = { ...c, stars: 12 };
    expect(
      completeCareer(unlocked, "finale", { ...valid, position: 4 }).state,
    ).toBe(unlocked);
  });
  it("validates corrupt saves and caps purchases without subtracting from insufficient funds", () => {
    const c = cleanCareer({
      credits: -90,
      stars: Infinity,
      completed: ["rookie", "rookie", "oops"],
      eventStars: { rookie: 99 },
      upgrades: { engine: 99, ecu: NaN, pipe: -4 },
    });
    expect(c.credits).toBe(0);
    expect(c.stars).toBe(3);
    expect(c.completed).toEqual(["rookie"]);
    expect(c.upgrades).toEqual({ engine: 3, ecu: 0, pipe: 0, brakes: 0 });
    expect(purchaseUpgrade(c, "engine").state).toBe(c);
    expect(purchaseUpgrade(c, "ecu").state).toBe(c);
    expect(purchaseUpgrade(c, "__proto__").state).toBe(c);
    expect(cleanCareer(null)).toEqual(freshCareer());
  });
  it("persists career, remapping and conditions without deleting old garage builds", () => {
    let value: string | null = null;
    vi.stubGlobal("localStorage", {
      getItem: () => value,
      setItem: (_key: string, v: string) => {
        value = v;
      },
    });
    try {
      const save = loadSave();
      save.career = completeCareer(save.career, "rookie", valid).state;
      save.keys.throttle = "KeyT";
      save.weather = "Rain";
      save.daylightCycle = true;
      save.springButtons = false;
      save.builds = [{ ...DEFAULT_BUILD, paint: "#123456" }];
      expect(persist(save)).toBe(true);
      const restored = loadSave();
      expect(restored.career).toEqual(save.career);
      expect(restored.keys.throttle).toBe("KeyT");
      expect(restored.weather).toBe("Rain");
      expect(restored.daylightCycle).toBe(true);
      expect(restored.springButtons).toBe(false);
      expect(restored.builds[0].paint).toBe("#123456");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
describe("deterministic session conditions", () => {
  it("changes rain, light and bounded local water deterministically", () => {
    const a = new SessionWeather("Changeable", true),
      b = new SessionWeather("Changeable", true);
    let maxRain = 0,
      minLight = 1;
    for (let i = 0; i < 6000; i++) {
      for (const w of [a, b]) w.step(0.05, [{ t: 0.2, offset: 0 }]);
      maxRain = Math.max(maxRain, a.rain);
      minLight = Math.min(minLight, a.daylight);
    }
    expect(a.water).toEqual(b.water);
    expect(maxRain).toBeGreaterThan(0.9);
    expect(minLight).toBeLessThan(0.7);
    expect([...a.water].every((w) => w >= 0 && w <= 1)).toBe(true);
    expect(a.wetness(0.2, 0, 14)).toBeLessThan(a.wetness(0.2, 6, 14));
  });
  it("keeps Static tire grip dry while Rain reduces it, especially with slicks", () => {
    expect(new SessionWeather("Static").wetness(0.5, 0, 14)).toBe(0);
    const road = { ...new Track(TRACKS[0]).at(0), bank: 0, distance: 0 };
    const result = (tire: "Road" | "Slick", wet: number) => {
      const b = new Motorcycle({ ...DEFAULT_BUILD, tire });
      b.surfaceWetness = wet;
      b.speed = 30;
      b.step(1 / 120, { ...NO_INPUT, brake: 1 }, road, 14);
      return b.availableGrip;
    };
    expect(result("Road", 0.8)).toBeLessThan(result("Road", 0));
    expect(result("Slick", 0.8) / result("Slick", 0)).toBeLessThan(
      result("Road", 0.8) / result("Road", 0),
    );
  });
  it("records local water and atmosphere for backward replay seeks without stepping the live clock", () => {
    const weather = new SessionWeather("Rain", true),
      b = new Motorcycle({ ...DEFAULT_BUILD }),
      replay = new Replay(1);
    replay.dynamicWeather = true;
    for (let i = 0; i < 240; i++) {
      weather.step(1 / 120, [{ t: 0, offset: 0 }]);
      b.surfaceWetness = weather.wetness(0, 0, 14);
      replay.record(1 / 120, [b], weather, weather.water);
    }
    const time = weather.time;
    replay.apply(0.5, [b]);
    const first = { ...replay.playbackConditions },
      water = replay.playbackWater.slice();
    replay.apply(1.5, [b]);
    replay.apply(0.5, [b]);
    expect(replay.playbackConditions).toEqual(first);
    expect(replay.playbackWater).toEqual(water);
    expect(first.rain).toBeCloseTo(0.8);
    expect(weather.time).toBe(time);
    expect(b.surfaceWetness).toBeGreaterThan(0.5);
    expect(replay.stride).toBe(33);
  });
  it("ignores invalid time steps and bounds route wrapping", () => {
    const w = new SessionWeather("Rain");
    w.step(NaN);
    w.step(-1);
    expect(w.time).toBe(0);
    expect(w.wetness(1, 0, 14)).toBe(w.wetness(0, 0, 14));
    expect(w.wetness(-0.5, 0, 14)).toBe(w.wetness(0.5, 0, 14));
  });
});
describe("controls, presentation and local audio", () => {
  it("validates unique key/controller bindings and retains safety shortcuts", () => {
    expect(cleanKeys({ ...DEFAULT_KEYS, throttle: "KeyM" })).toEqual(
      DEFAULT_KEYS,
    );
    expect(cleanKeys({ ...DEFAULT_KEYS, throttle: "Space" })).toEqual(
      DEFAULT_KEYS,
    );
    expect(cleanKeys({ ...DEFAULT_KEYS, throttle: "KeyS" })).toEqual(
      DEFAULT_KEYS,
    );
    expect(cleanKeys({ ...DEFAULT_KEYS, throttle: "KeyT" }).throttle).toBe(
      "KeyT",
    );
    expect(cleanPad({ ...DEFAULT_PAD, throttle: 6 })).toEqual(DEFAULT_PAD);
    expect(cleanPad({ ...DEFAULT_PAD, throttle: 12 }).throttle).toBe(12);
    expect(cleanPad({ steerAxis: 99 }).steerAxis).toBe(0);
  });
  it("moves a source from right to left when the actual camera turns around", () => {
    expect(
      cameraPan({ x: -8, z: 0 }, { x: 0, z: 0, heading: 0 }),
    ).toBeGreaterThan(0);
    expect(
      cameraPan({ x: -8, z: 0 }, { x: 0, z: 0, heading: Math.PI }),
    ).toBeLessThan(0);
    expect(
      cameraPan({ x: 200, z: 0 }, { x: 0, z: 0, heading: 0 }),
    ).toBeGreaterThanOrEqual(-1);
  });
  it("tach warning has hysteresis, fires once, and is silent for auto gears/crashes", () => {
    const t = new TachWarning();
    expect(t.update(9500, 10000, true, false)).toBe(true);
    expect(t.update(9600, 10000, true, false)).toBe(false);
    expect(t.update(8200, 10000, true, false)).toBe(false);
    expect(t.update(9600, 10000, true, false)).toBe(true);
    expect(t.update(9600, 10000, false, false)).toBe(false);
    expect(t.update(9600, 10000, true, true)).toBe(false);
  });
  it("uses measured asset progress, reports fallback and does not invent completion", () => {
    const a = new AssetStatus();
    a.start("a", 0, 3);
    expect(a.pending).toBe(3);
    a.fail("a");
    a.fail("a");
    a.progress("a", 1, 3);
    expect(a.failures).toBe(1);
    expect(a.label).toContain("1 / 3");
    a.progress("c", 3, 3);
    expect(a.label).toContain("FALLBACK ACTIVE");
  });
  it("adds two distinct endurance specifications without modifying the Naked", () => {
    for (const bike of ["Superbike", "Supersport"] as const) {
      const base = { ...DEFAULT_BUILD, bike },
        e = { ...base, model: "Endurance" as const };
      expect(getSpec(e).mass - getSpec(base).mass).toBe(8);
      expect(getSpec(e).power).toBeLessThan(getSpec(base).power);
      expect(getSpec(e).torque).toBeGreaterThan(getSpec(base).torque);
      expect(machineName(e)).not.toBe(machineName(base));
    }
    const n = cleanBuild({
      ...DEFAULT_BUILD,
      bike: "Naked",
      model: "Endurance",
    });
    expect(n.model).toBe("Factory");
    expect(getSpec(n)).toEqual(getSpec({ ...n, model: "Factory" }));
  });
  it("retains riding styles in old-save migration and changes the actual IK bones", () => {
    expect(cleanBuild({}).ridingStyle).toBe("Classic");
    // @ts-expect-error corrupt persisted enum crosses the runtime validation boundary
    expect(cleanBuild({ ridingStyle: "invalid" }).ridingStyle).toBe("Classic");
    // The Rider constructor needs Canvas; exercise its real pose/IK using a minimal bone sink.
    const poses = [] as number[][];
    for (const ridingStyle of ["Classic", "Hang-off", "Attack"] as const) {
      const r = Object.create(Rider.prototype) as any;
      r.build = { ...DEFAULT_BUILD, ridingStyle };
      r.poseShift = 0;
      r.poseLean = 0.7;
      r.poseBrake = 0;
      r.poseSpeed = 40;
      r.phase = 0;
      r.orientBone = () => {};
      const points: number[] = [];
      r.bone = (_n: number, a: any, b: any) => {
        points.push(a.x, a.y, a.z, ...(b ? [b.x, b.y, b.z] : []));
      };
      r.pose(0.7, 0.05, 0, 40, 0, 0, 1 / 60, 0, 0.1);
      poses.push(points);
    }
    expect(poses[0]).not.toEqual(poses[1]);
    expect(poses[0]).not.toEqual(poses[2]);
    expect(poses.every((p) => p.every(Number.isFinite))).toBe(true);
  });
});
