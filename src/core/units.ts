export const SPEED_UNITS = ["km/h", "mph", "m/s", "kn"] as const;
export type SpeedUnit = (typeof SPEED_UNITS)[number];
export function speedValue(metresPerSecond: number, unit: SpeedUnit = "km/h") {
  const speed = Math.max(
    0,
    Number.isFinite(metresPerSecond) ? metresPerSecond : 0,
  );
  return (
    speed *
    { "km/h": 3.6, mph: 2.2369362920544, "m/s": 1, kn: 1.9438444924406 }[unit]
  );
}
export function speedText(speed: number, unit: SpeedUnit) {
  return String(Math.round(speedValue(speed, unit))).padStart(3, "0");
}
