import type { Build, BikeClass } from "./config";
export interface CareerState {
  credits: number;
  stars: number;
  completed: string[];
  eventStars: Record<string, number>;
  upgrades: { engine: number; ecu: number; pipe: number; brakes: number };
}
export const CAREER_EVENTS = [
  {
    id: "rookie",
    name: "First Light",
    track: "vallelunga",
    stars: 0,
    laps: 1,
    reward: 1200,
    description: "Finish one valid lap with your starter Naked.",
  },
  {
    id: "coast",
    name: "Coastal License",
    track: "coastal",
    stars: 2,
    laps: 1,
    reward: 1600,
    description:
      "Complete a clean coastal race. Supersport license at 3 stars.",
  },
  {
    id: "technical",
    name: "Precision Cup",
    track: "technical",
    stars: 4,
    laps: 2,
    reward: 2200,
    description: "Two laps. Finish third or better to earn three stars.",
  },
  {
    id: "alpine",
    name: "Mountain License",
    track: "alpine",
    stars: 6,
    laps: 2,
    reward: 2800,
    description: "Master the hairpins. Superbike license at 8 stars.",
  },
  {
    id: "forest",
    name: "Endurance Trial",
    track: "blackwood",
    stars: 8,
    laps: 2,
    reward: 3500,
    description: "A longer test of tire management and concentration.",
  },
  {
    id: "finale",
    name: "Vale GT Final",
    track: "metro",
    stars: 10,
    laps: 3,
    reward: 5000,
    description: "The city finale. Take a podium to complete the career.",
  },
] as const;
export function freshCareer(): CareerState {
  return {
    credits: 2000,
    stars: 0,
    completed: [],
    eventStars: {},
    upgrades: { engine: 0, ecu: 0, pipe: 0, brakes: 0 },
  };
}
export function cleanCareer(raw: unknown): CareerState {
  const c = freshCareer();
  if (!raw || typeof raw !== "object") return c;
  const r = raw as Record<string, any>;
  if (Number.isFinite(r.credits))
    c.credits = Math.round(Math.max(0, Math.min(1000000, r.credits)));

  if (Array.isArray(r.completed))
    c.completed = [
      ...new Set(
        r.completed.filter((id: unknown) =>
          CAREER_EVENTS.some((e) => e.id === id),
        ),
      ),
    ].slice(0, 6) as string[];
  for (const e of CAREER_EVENTS) {
    const v = r.eventStars?.[e.id];
    if (c.completed.includes(e.id))
      c.eventStars[e.id] =
        typeof v === "number" && Number.isInteger(v)
          ? Math.max(2, Math.min(3, v))
          : 2;
  }
  c.stars = Object.values(c.eventStars).reduce((sum, v) => sum + v, 0);
  for (const key of Object.keys(
    c.upgrades,
  ) as (keyof CareerState["upgrades"])[])
    if (Number.isFinite(r.upgrades?.[key]))
      c.upgrades[key] = Math.floor(Math.max(0, Math.min(3, r.upgrades[key])));
  return c;
}
export function licensedBikes(c: CareerState): BikeClass[] {
  return c.stars >= 8
    ? ["Naked", "Supersport", "Superbike"]
    : c.stars >= 3
      ? ["Naked", "Supersport"]
      : ["Naked"];
}
export function careerBuild(b: Build, c: CareerState): Build {
  const bike = licensedBikes(c).includes(b.bike) ? b.bike : "Naked";
  return {
    ...b,
    bike,
    model: bike === "Naked" ? "Factory" : b.model,
    ...c.upgrades,
  };
}
export function purchaseUpgrade(
  c: CareerState,
  key: string,
): { state: CareerState; message: string } {
  if (!Object.hasOwn(c.upgrades, key))
    return { state: c, message: "Unknown upgrade" };
  const k = key as keyof CareerState["upgrades"],
    level = c.upgrades[k],
    cost = (level + 1) * 1000;
  if (level >= 3) return { state: c, message: "Maximum stage owned" };
  if (c.credits < cost) return { state: c, message: "Not enough credits" };
  return {
    state: {
      ...c,
      credits: c.credits - cost,
      upgrades: { ...c.upgrades, [k]: level + 1 },
    },
    message: `${key.toUpperCase()} stage ${level + 1} purchased`,
  };
}
export function completeCareer(
  c: CareerState,
  id: string,
  result: { finished: boolean; valid: boolean; position: number },
): { state: CareerState; message: string } {
  const e = CAREER_EVENTS.find((e) => e.id === id);
  if (
    !e ||
    c.stars < e.stars ||
    !result.finished ||
    !result.valid ||
    !Number.isInteger(result.position) ||
    result.position < 1 ||
    result.position > 5
  )
    return { state: c, message: "No career reward · finish a valid race" };
  if (id === "finale" && result.position > 3)
    return { state: c, message: "The finale requires a podium" };
  const stars = result.position <= 3 ? 3 : 2,
    old = c.eventStars[id] ?? 0,
    gain = Math.max(0, stars - old),
    credits = c.completed.includes(id) ? 0 : e.reward;
  if (!gain && !credits)
    return {
      state: c,
      message: "Event already rewarded · improve to a podium for another star",
    };
  return {
    state: {
      ...c,
      credits: c.credits + credits,
      stars: Math.min(18, c.stars + gain),
      completed: [...new Set([...c.completed, id])],
      eventStars: { ...c.eventStars, [id]: Math.max(stars, old) },
    },
    message: `+${credits.toLocaleString()} CR · +${gain} STARS`,
  };
}
