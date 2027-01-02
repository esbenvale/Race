import { clamp } from "../core/math";
import type { Mode } from "../core/config";
export class LapTracker {
  next = 0;
  completed = 0;
  started = false;
  lastT: number;
  lapStart = 0;
  best = Infinity;
  last = Infinity;
  lapTimes: number[] = [];
  finished = false;
  finishTime = Infinity;
  validLap = true;
  invalidReason = "";
  rejectedLaps = 0;
  lastRejection = "";
  invalidate(reason: string) {
    this.validLap = false;
    this.invalidReason = reason;
  }
  constructor(
    initialT: number,
    public laps: number,
  ) {
    this.lastT = initialT;
  }
  update(t: number, lateral: number, width: number, time: number) {
    if (this.finished) return;
    let delta = t - this.lastT;
    if (delta < -0.5) delta += 1;
    if (delta > 0.5) delta -= 1;
    const old = this.lastT;
    this.lastT = t;
    if (Math.abs(lateral) > width / 2 + 3) this.invalidate("Track limits");
    if (delta <= 0 || delta > 0.08) return;
    const crossedStart = old > t && delta > 0;
    if (
      crossedStart &&
      this.started &&
      this.next !== 0 &&
      Math.abs(lateral) < width / 2 + 2
    ) {
      this.rejectedLaps++;
      this.lastRejection =
        this.invalidReason || `Missed checkpoint ${this.next + 1} / 16`;
      this.next = 1;
      this.lapStart = time;
      this.validLap = true;
      this.invalidReason = "";
      return;
    }
    const gate = this.next / 16;
    let toGate = gate - old;
    if (toGate < 0) toGate += 1;
    if (toGate <= delta + 1e-6 && Math.abs(lateral) < width / 2 + 2) {
      if (this.next === 0) {
        if (this.started) {
          if (!this.validLap) {
            this.rejectedLaps++;
            this.lastRejection = this.invalidReason || "Invalid lap";
            this.next = 1;
            this.lapStart = time;
            this.validLap = true;
            this.invalidReason = "";
            return;
          }
          this.completed++;
          this.last = time - this.lapStart;
          this.lapTimes.push(this.last);
          this.best = Math.min(this.best, this.last);
          if (this.completed >= this.laps) {
            this.finished = true;
            this.finishTime = time;
          }
        } else this.started = true;
        this.lapStart = time;
        this.validLap = true;
        this.invalidReason = "";
      }
      this.next = (this.next + 1) % 16;
    }
  }
  progress(t: number) {
    return this.completed + (this.started ? t : t - 1);
  }
  get currentLap() {
    return clamp(this.completed + 1, 1, this.laps);
  }
}
export interface RaceEntry {
  name: string;
  tracker: LapTracker;
  t: number;
  player: boolean;
  style?: string;
  tactic?: string;
}
export function rankEntries(entries: RaceEntry[]) {
  return [...entries].sort((a, b) => {
    if (a.tracker.finished && b.tracker.finished)
      return a.tracker.finishTime - b.tracker.finishTime;
    if (a.tracker.finished) return -1;
    if (b.tracker.finished) return 1;
    return b.tracker.progress(b.t) - a.tracker.progress(a.t);
  });
}
export const MODE_DESCRIPTIONS: Record<Mode, string> = {
  Career:
    "Local career · earn credits, upgrade your starter bike and unlock licenses.",
  "Quick Race": "Three laps. Five riders. One perfect line.",
  Championship:
    "Five consecutive circuits. Points: 25 / 20 / 16 / 13 / 11. Highest total wins.",
  "Time Trial":
    "Three valid laps. No rivals or roadworks. Set a personal best on this device.",
  Practice:
    "Unlimited laps. Learn the circuit; finish from Pause to review your replay.",
  "Free Ride": "No clock. No pressure. Just ride.",
};
