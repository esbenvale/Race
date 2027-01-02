export const DEFAULT_KEYS = {
  throttle: "KeyW",
  brake: "KeyS",
  left: "KeyA",
  right: "KeyD",
  up: "KeyE",
  down: "KeyQ",
  camera: "KeyC",
  recover: "KeyR",
  pause: "KeyP",
  tuck: "ShiftLeft",
};
export type KeyAction = keyof typeof DEFAULT_KEYS;
export const DEFAULT_PAD = {
  throttle: 7,
  brake: 6,
  camera: 3,
  pause: 9,
  up: 5,
  down: 4,
  steerAxis: 0,
};
export const KEY_OPTIONS = [
  ...Array.from(
    { length: 26 },
    (_, i) => `Key${String.fromCharCode(65 + i)}`,
  ).filter((k) => k !== "KeyM"),
  "ShiftLeft",
  "ShiftRight",
  ...Array.from({ length: 10 }, (_, i) => `Digit${i}`),
];
export function cleanKeys(raw: unknown): typeof DEFAULT_KEYS {
  const result = { ...DEFAULT_KEYS },
    r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return result;
  const proposed = Object.fromEntries(
    Object.entries(result).map(([k, v]) => [
      k,
      typeof r[k] === "string" && KEY_OPTIONS.includes(r[k] as string)
        ? r[k]
        : v,
    ]),
  );
  if (new Set(Object.values(proposed)).size !== Object.keys(result).length)
    return result;
  return proposed as typeof DEFAULT_KEYS;
}
export function cleanPad(raw: unknown): typeof DEFAULT_PAD {
  const result = { ...DEFAULT_PAD },
    r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return result;
  for (const k of Object.keys(result) as (keyof typeof DEFAULT_PAD)[]) {
    const v = r[k];
    if (
      typeof v === "number" &&
      Number.isInteger(v) &&
      v >= 0 &&
      v <= (k === "steerAxis" ? 3 : 15)
    )
      result[k] = v;
  }
  const buttons = Object.entries(result)
    .filter(([k]) => k !== "steerAxis")
    .map(([, v]) => v);
  return new Set(buttons).size === buttons.length ? result : { ...DEFAULT_PAD };
}
