import * as T from "three";
import { box, material } from "../vehicle/Model";
import { WorldStream } from "./WorldStream";
import { RouteEvents } from "./RouteEvents";
import { label } from "./CircuitDetails";
/** Original roadwork props: weighted cones, striped molded barriers, solar beacons.
 * Identical render factories on PC/mobile. No route-wide hidden meshes. */
export function createRouteEventModels(
  events: RouteEvents,
  stream: WorldStream,
) {
  const root = new T.Group();
  root.name = "Roadcraft · signposted work zones";
  const orange = stream.retain(material(0xe86b24, 0.05, 0.65)),
    white = stream.retain(material(0xeee9d9, 0.15, 0.38)),
    black = stream.retain(material(0x242b2e, 0.15, 0.72));
  const coneGeo = stream.retain(new T.CylinderGeometry(0.035, 0.22, 0.63, 12)),
    stripeGeo = stream.retain(new T.CylinderGeometry(0.09, 0.13, 0.14, 12));
  for (const zone of events.zones) {
    for (const distance of [160, 80]) {
      const p = events.track.at(zone.t - distance / events.track.length);
      stream.add(
        `work-warning:${zone.t}:${distance}`,
        root,
        p.position.x,
        p.position.z,
        4,
        () => {
          const g = new T.Group();
          g.name = `Roadworks advance warning ${distance}m`;
          g.position
            .copy(p.position)
            .addScaledVector(
              p.normal,
              zone.side * (events.track.info.width / 2 + 1.2),
            );
          g.rotation.y = Math.atan2(p.tangent.x, p.tangent.z);
          g.add(box(0.09, 2.4, 0.09, black, 0, 1.2, 0));
          const panel = label(
            `WORKS ${distance}m · ${zone.name}`,
            3.8,
            0.9,
            "#f1b440",
          );
          panel.position.y = 2.2;
          panel.rotation.y = Math.PI;
          g.add(panel);
          return g;
        },
      );
    }
    for (const o of zone.obstacles) {
      stream.add(`work-prop:${o.id}`, root, o.x, o.z, 2, () => {
        const g = new T.Group();
        g.name = `Roadcraft ${o.kind} ${o.id}`;
        g.position.set(o.x, o.y + 0.04, o.z);
        g.rotation.y = o.yaw;
        g.userData.routeObstacle = o;
        if (o.kind === "cone") {
          const tip = new T.Group();
          tip.name = "Breakaway cone";
          tip.add(box(0.5, 0.065, 0.5, black, 0, 0.035, 0));
          const body = new T.Mesh(coneGeo, orange);
          body.position.y = 0.37;
          const stripe = new T.Mesh(stripeGeo, white);
          stripe.position.y = 0.42;
          tip.add(body, stripe);
          g.add(tip);
        } else {
          g.add(
            box(2.3, 0.8, 1, orange, 0, 0.42, 0),
            box(2.3, 0.14, 1.02, white, 0, 0.77, 0),
          );
          for (let i = 0; i < 5; i++) {
            const stripe = box(
              0.18,
              0.5,
              0.015,
              white,
              -0.9 + i * 0.44,
              0.4,
              -0.508,
            );
            stripe.rotation.z = -0.42;
            g.add(stripe);
          }
          for (const side of [-1, 1])
            g.add(
              box(0.09, 0.48, 0.09, black, side * 0.94, 1.05, 0),
              box(0.18, 0.16, 0.14, white, side * 0.94, 1.31, 0),
            );
        }
        g.traverse((v) => {
          if (v instanceof T.Mesh) v.castShadow = v.receiveShadow = true;
        });
        return g;
      });
    }
  }
  const propChunks = stream.chunks.filter(
    (c) => c.parent === root && c.id.startsWith("work-prop:"),
  );
  root.userData.update = (time: number) => {
    for (const chunk of propChunks) {
      if (!chunk.object || !chunk.id.startsWith("work-prop:")) continue;
      const g = chunk.object,
        o = g.userData.routeObstacle;
      if (o.kind === "cone") {
        const hit = events.hits.get(o.id),
          age = hit === undefined || time < hit ? -1 : time - hit,
          tip = g.children[0];
        tip.rotation.z = age < 0 ? 0 : Math.min(1, age * 5) * 1.38;
        tip.position.x = age < 0 ? 0 : Math.min(1, age * 3) * 0.55;
      }
    }
  };
  return root;
}
