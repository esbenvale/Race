import { SceneryContacts } from "./SceneryContacts";
import { roadEdgeSpan } from "../world/RoadDetail";
import type { RouteEvents } from "../world/RouteEvents";
import { GroundContact } from "./GroundContact";
import type { Heightfield } from "../world/Heightfield";
import RAPIER from "@dimforge/rapier3d-compat";
import type { Track } from "../world/Track";
import type { Motorcycle } from "./Motorcycle";
export class CollisionWorld {
  world!: RAPIER.World;
  ground?: GroundContact;
  sceneryContacts?: SceneryContacts;
  terrainCollider?: RAPIER.Collider;
  riderColliders = new Map<Motorcycle, RAPIER.Collider>();
  bodies = new Map<Motorcycle, RAPIER.RigidBody>();
  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = 1 / 120;
  }
  setup(
    track: Track,
    bikes: Motorcycle[],
    field?: Heightfield,
    scenery?: import("three").Object3D,
    events?: RouteEvents,
  ) {
    this.world.free();
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = 1 / 120;
    this.bodies.clear();
    this.riderColliders.clear();
    this.ground = new GroundContact(track, field);
    this.terrainCollider = undefined;
    if (field) {
      const n = field.resolution,
        heights = new Float32Array(field.heights.length);
      // Rapier's heightfield is column-major (z rows, x columns).
      for (let z = 0; z <= n; z++)
        for (let x = 0; x <= n; x++)
          heights[x * (n + 1) + z] = field.heights[z * (n + 1) + x];
      this.terrainCollider = this.world.createCollider(
        RAPIER.ColliderDesc.heightfield(n, n, heights, {
          x: field.size,
          y: 1,
          z: field.size,
        })
          .setTranslation(
            field.minX + field.size / 2,
            0,
            field.minZ + field.size / 2,
          )
          .setFriction(0.85),
      );
    }
    scenery?.traverse((o) => {
      const box = o.userData.physicsBox;
      if (box)
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(box.half[0], box.half[1], box.half[2])
            .setTranslation(box.center[0], box.center[1], box.center[2])
            .setRotation({
              x: 0,
              y: Math.sin(box.yaw / 2),
              z: 0,
              w: Math.cos(box.yaw / 2),
            }),
        );
    });
    this.sceneryContacts = new SceneryContacts(this.world, scenery);
    this.sceneryContacts.sync();
    // Real solid guardrails and dynamic chassis; vertical road contact is handled by
    // the dedicated suspension model, leaving Rapier to resolve chassis collisions.
    for (let i = 0; i < track.count; i += 6) {
      const p = track.samples[i],
        next = track.samples[(i + 6) % track.count];
      for (const side of [-1, 1]) {
        const beam = roadEdgeSpan(
          p,
          next,
          side * (track.info.width * 0.5 + 3),
          0.8,
        );
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(beam.p.x, beam.p.y, beam.p.z)
            .setRotation(beam.q),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.18, 0.42, beam.length * 0.52)
            .setFriction(0.25)
            .setRestitution(0.15),
          body,
        );
      }
    }
    for (const o of events?.obstacles ?? []) {
      if (o.kind !== "barrier") continue;
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(o.halfWidth, 0.43, o.halfLength)
          .setTranslation(o.x, o.y + 0.46, o.z)
          .setRotation({
            x: 0,
            y: Math.sin(o.yaw / 2),
            z: 0,
            w: Math.cos(o.yaw / 2),
          })
          .setFriction(0.35)
          .setRestitution(0.08),
      );
    }
    for (const bike of bikes) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setCcdEnabled(true)
          .setTranslation(bike.x, bike.y + 0.7, bike.z)
          .setCanSleep(false)
          .setLinearDamping(0)
          .lockRotations(),
      );
      this.world.createCollider(
        RAPIER.ColliderDesc.capsule(0.45, 0.3)
          .setRotation({ x: Math.SQRT1_2, y: 0, z: 0, w: Math.SQRT1_2 })
          .setMass(bike.spec.mass)
          .setFriction(0.2)
          .setRestitution(0.15),
        body,
      );
      for (const [z, width] of [
        [0.74, 0.065],
        [-0.71, 0.092],
      ])
        this.world.createCollider(
          RAPIER.ColliderDesc.cylinder(width, 0.326)
            .setTranslation(0, -0.365, z)
            .setRotation({ x: 0, y: 0, z: Math.SQRT1_2, w: Math.SQRT1_2 })
            .setDensity(0)
            .setFriction(0.4),
          body,
        );
      const riderCollider = this.world.createCollider(
        RAPIER.ColliderDesc.capsule(0.2, 0.15)
          .setTranslation(0, 0.58, -0.12)
          .setDensity(0),
        body,
      );
      this.riderColliders.set(bike, riderCollider);
      this.bodies.set(bike, body);
    }
  }
  step(dt: number) {
    this.world.timestep = dt;
    this.sceneryContacts?.sync();
    for (const [b, body] of this.bodies) {
      this.riderColliders.get(b)?.setEnabled(!b.crashed);
      this.ground?.constrain(b, dt);
      const old = b.previous;
      body.setTranslation({ x: old.x, y: b.y + 0.7, z: old.z }, false);
      body.setLinvel(
        { x: (b.x - old.x) / dt, y: 0, z: (b.z - old.z) / dt },
        true,
      );
      const a = b.heading;
      body.setRotation(
        { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) },
        true,
      );
    }
    this.world.step();
    for (const [b, body] of this.bodies) {
      const p = body.translation(),
        vel = body.linvel();
      b.x = p.x;
      b.z = p.z;
      b.y = this.ground?.height(b.x, b.z) ?? b.y;
      const along = vel.x * Math.sin(b.heading) + vel.z * Math.cos(b.heading);
      if (along < b.speed - 2) {
        const lateral =
          vel.x * Math.cos(b.heading) - vel.z * Math.sin(b.heading);
        b.impactSide = lateral >= 0 ? 1 : -1;
        b.reportImpact(b.speed - along);
        if (b.speed - along > 14 && b.speed > 18) b.crash(b.speed);
        b.speed = Math.max(0, along);
      }
    }
  }
  dispose() {
    this.world?.free();
  }
}
