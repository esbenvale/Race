import RAPIER from "@dimforge/rapier3d-compat";
import type { Track } from "../world/Track";
import type { Motorcycle } from "./Motorcycle";
export class CollisionWorld {
  world!: RAPIER.World;
  bodies = new Map<Motorcycle, RAPIER.RigidBody>();
  async init() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = 1 / 120;
  }
  setup(track: Track, bikes: Motorcycle[]) {
    this.world.free();
    this.world = new RAPIER.World({ x: 0, y: 0, z: 0 });
    this.world.timestep = 1 / 120;
    this.bodies.clear();
    // Real solid guardrails and dynamic chassis; vertical road contact is handled by
    // the dedicated suspension model, leaving Rapier to resolve chassis collisions.
    for (let i = 0; i < track.count; i += 6) {
      const p = track.samples[i],
        next = track.samples[(i + 6) % track.count];
      const length = p.position.distanceTo(next.position);
      const yaw = Math.atan2(p.tangent.x, p.tangent.z);
      for (const side of [-1, 1]) {
        const offset = track.info.width * 0.5 + 3;
        const body = this.world.createRigidBody(
          RAPIER.RigidBodyDesc.fixed()
            .setTranslation(
              p.position.x + p.normal.x * offset,
              p.position.y + 1,
              p.position.z + p.normal.z * offset,
            )
            .setRotation({
              x: 0,
              y: Math.sin(yaw / 2),
              z: 0,
              w: Math.cos(yaw / 2),
            }),
        );
        this.world.createCollider(
          RAPIER.ColliderDesc.cuboid(0.22, 2, length * 0.6)
            .setFriction(0.25)
            .setRestitution(0.15),
          body,
        );
      }
    }
    for (const bike of bikes) {
      const body = this.world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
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
      this.bodies.set(bike, body);
    }
  }
  step(dt: number) {
    this.world.timestep = dt;
    for (const [b, body] of this.bodies) {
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
      const along = vel.x * Math.sin(b.heading) + vel.z * Math.cos(b.heading);
      if (along < b.speed - 2) {
        if (b.speed - along > 14 && b.speed > 18) {
          b.crashed = true;
          b.crashTime = 0;
        }
        b.speed = Math.max(0, along);
      }
    }
  }
  dispose() {
    this.world?.free();
  }
}
