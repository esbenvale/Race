export const clamp = (x: number, a: number, b: number) =>
  Math.max(a, Math.min(b, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (a: number, b: number, k: number, dt: number) =>
  lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapAngle = (x: number) => Math.atan2(Math.sin(x), Math.cos(x));
export const formatTime = (t: number) =>
  !Number.isFinite(t)
    ? "—:——.———"
    : `${Math.floor(Math.max(0, t) / 60)}:${(Math.max(0, t) % 60).toFixed(3).padStart(6, "0")}`;
export function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
