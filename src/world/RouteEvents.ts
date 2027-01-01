import { Track } from "./Track";
import type { Motorcycle } from "../physics/Motorcycle";
export interface RouteObstacle {
  id: string;
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  offset: number;
  halfWidth: number;
  halfLength: number;
  kind: "barrier" | "cone";
}
export interface WorkZone {
  t: number;
  side: number;
  name: string;
  obstacles: RouteObstacle[];
}
/** Deterministic, sparse, fully signposted partial closures. Never random traps.
 * Descriptors are cheap; render factories are streamed independently. */
export class RouteEvents {
  zones: WorkZone[] = [];
  hits = new Map<string, number>();
  readonly obstacles: RouteObstacle[] = [];
  constructor(
    readonly track: Track,
    enabled = true,
  ) {
    if (!enabled) return;
    for (const [index, fraction] of [0.28, 0.69].entries()) {
      // Prefer a straight with a gentle 100m approach, away from grid/finish.
      let best = -Infinity,
        t = fraction;
      for (let d = 0; d < track.length * 0.18; d += 12) {
        const candidate = fraction + d / track.length;
        if (candidate > 0.89) break;
        const curve = Math.max(
          ...[-100, -60, 0, 30].map((m) =>
            Math.abs(track.at(candidate + m / track.length).curvature),
          ),
        );
        const score = -curve - d * 0.000002;
        if (score > best) {
          best = score;
          t = candidate;
        }
      }
      const side = index % 2 ? -1 : 1,
        zone: WorkZone = {
          t,
          side,
          name: side > 0 ? "KEEP LEFT" : "KEEP RIGHT",
          obstacles: [],
        };
      const add = (
        kind: RouteObstacle["kind"],
        distance: number,
        offset: number,
        halfWidth: number,
        halfLength: number,
      ) => {
        const p = track.at(t + distance / track.length);
        zone.obstacles.push({
          id: `zone-${index}-${zone.obstacles.length}`,
          t: p.t,
          x: p.position.x + p.normal.x * offset,
          y: p.position.y + Math.sin(p.bank) * offset,
          z: p.position.z + p.normal.z * offset,
          yaw: Math.atan2(p.tangent.x, p.tangent.z),
          offset,
          halfWidth,
          halfLength,
          kind,
        });
      };
      // Only outer 2.6m is closed; a central corridor >= 6m remains even on narrow roads.
      for (const d of [0, 7, 14])
        add("barrier", d, side * (track.info.width / 2 - 1.25), 1.15, 0.5);
      for (const [i, d] of [-18, -12, -6, 3, 10, 20].entries())
        add(
          "cone",
          d,
          side * (track.info.width / 2 - 2.7 + Math.min(i, 3) * 0.08),
          0.23,
          0.23,
        );
      this.zones.push(zone);
      this.obstacles.push(...zone.obstacles);
    }
  }
  warning(t: number) {
    const ahead = this.zones
      .map((z) => ({
        zone: z,
        d:
          ((t - z.t + 1) % 1) * this.track.length < 32
            ? 0
            : ((z.t - t + 1) % 1) * this.track.length,
      }))
      .filter((v) => v.d < 180)
      .sort((a, b) => a.d - b.d)[0];
    return ahead
      ? `ROADWORKS · ${ahead.zone.name} · ${Math.round(ahead.d / 10) * 10} m`
      : "";
  }
  /** Swept local-space contact so even high-speed cone hits cannot tunnel.
   * Cones break away once, with modest drag; solid barriers use Rapier CCD. */
  contact(bikes: Motorcycle[], time: number) {
    for (const o of this.obstacles) {
      if (o.kind !== "cone" || this.hits.has(o.id)) continue;
      for (const b of bikes) {
        if (b.crashed || b.speed < 1) continue;
        const local = (x: number, z: number) => ({
          x: (x - o.x) * Math.cos(o.yaw) - (z - o.z) * Math.sin(o.yaw),
          z: (x - o.x) * Math.sin(o.yaw) + (z - o.z) * Math.cos(o.yaw),
        });
        const a = local(b.previous.x, b.previous.z),
          p = local(b.x, b.z);
        let lo = 0,
          hi = 1;
        for (const axis of ["x", "z"] as const) {
          const half = (axis === "x" ? o.halfWidth : o.halfLength) + 0.36,
            delta = p[axis] - a[axis];
          if (Math.abs(delta) < 1e-8) {
            if (Math.abs(a[axis]) > half) {
              lo = 2;
              break;
            }
          } else {
            const v1 = (-half - a[axis]) / delta,
              v2 = (half - a[axis]) / delta;
            lo = Math.max(lo, Math.min(v1, v2));
            hi = Math.min(hi, Math.max(v1, v2));
          }
        }
        if (lo <= hi) {
          this.hits.set(o.id, time);
          b.reportImpact(2);
          b.speed *= 0.97;
          break;
        }
      }
    }
  }
}
