import { clamp } from "../core/math";
/** Rider input requests curvature at low speeds and progressively deeper bank
 * at racing speed. It never grants a tighter radius simply because speed rises. */
export function leanAuthority(speed: number, grip: number, assisted = false) {
  const v = Math.abs(speed);
  const speedBank = 0.12 + 0.96 * (1 - Math.exp(-((v / 11) ** 2)));
  const tireBank = assisted ? Math.atan(grip * 0.91) : 1.06;
  return Math.min(speedBank, tireBank, 1.06) * clamp(v / 4, 0, 1);
}
