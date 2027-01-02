import {
  BrushPatch,
  patchGrip,
  damperCoefficient,
  assistIntervention,
} from "./TireModel";
import type { HandlingLevel } from "../core/config";
import { leanAuthority } from "./Cornering";
import { clamp, damp, wrapAngle } from "../core/math";
import { getSpec, type Build, type BikeSpec } from "../core/config";
import type { RoadPoint } from "../world/Track";
export interface Controls {
  throttle: number;
  brake: number;
  /** Rider-relative: negative = left, positive = right (+Z-forward model). */
  steer: number;
  shift: number;
  tuck: boolean;
  assisted?: boolean;
  assistLevel?: HandlingLevel;
}
export const NO_INPUT: Controls = {
  throttle: 0,
  brake: 0,
  steer: 0,
  shift: 0,
  tuck: false,
};
export class Motorcycle {
  x = 0;
  z = 0;
  y = 0;
  heading = 0;
  speed = 0;
  sideSpeed = 0;
  oversteer = 0;
  counterSteer = 0;
  frontLoad = 0;
  rearLoad = 0;
  lean = 0;
  leanVelocity = 0;
  steering = 0;
  pitch = 0;
  pitchVelocity = 0;
  rpm = 1500;
  gear = 1;
  shiftTime = 0;
  wheelSpin = 0;
  frontCompression = 0.04;
  rearCompression = 0.04;
  frontCompressionVelocity = 0;
  rearCompressionVelocity = 0;
  readonly frontPatch = new BrushPatch();
  readonly rearPatch = new BrushPatch();
  frontWear = 0;
  rearWear = 0;
  brakeTemperature = 25;
  exhaustTemperature = 25;
  frameDeflection = 0;
  availableGrip = 1;
  surfaceWetness = 0;
  tcIntervention = 0;
  absIntervention = 0;
  damage = 0;
  impactSide = 1;
  impactSequence = 0;
  impactStrength = 0;
  crashSequence = 0;
  crashSpeed = 0;
  impactCooldown = 0;
  reportImpact(strength: number) {
    if (this.impactCooldown > 0 || strength < 1.5) return;
    this.damage = clamp(this.damage + (strength * strength) / 5500, 0, 1);
    this.impactSequence++;
    this.impactStrength = clamp(strength, 0, 80);
    this.impactCooldown = 0.18;
  }
  crash(speed = this.speed) {
    if (this.crashed) return;
    // A collision has already supplied its contact side during the cooldown.
    // For an unassisted lowside, damage belongs to the side touching the road.
    if (this.impactCooldown <= 0) this.impactSide = this.lean >= 0 ? -1 : 1;
    this.crashed = true;
    this.crashTime = 0;
    this.crashSpeed = Math.max(speed, 2);
    this.crashSequence++;
    this.reportImpact(this.crashSpeed);
  }
  slip = 0;
  crashed = false;
  crashTime = 0;
  distance = 0;
  acceleration = 0;
  spec: BikeSpec;
  previous = { x: 0, y: 0, z: 0, heading: 0, lean: 0, pitch: 0 };
  throttleInput = 0;
  brakeInput = 0;
  airTime = 0;
  slideTime = 0;
  recoveryTime = 0;
  recoveryLean = 0;
  constructor(public build: Build) {
    this.spec = getSpec(build);
    this.availableGrip = this.spec.grip;
  }
  reset(
    x: number,
    y: number,
    z: number,
    heading: number,
    preserveDamage = false,
  ) {
    if (!preserveDamage) {
      this.damage = 0;
      this.impactSide = 1;
      this.frontWear = this.rearWear = 0;
      this.brakeTemperature = this.exhaustTemperature = 25;
    }
    this.frameDeflection = this.tcIntervention = this.absIntervention = 0;
    this.frontPatch.evaluate(0, 0, 0, 0, 0);
    this.rearPatch.evaluate(0, 0, 0, 0, 0);
    this.availableGrip = this.spec.grip;
    this.frontLoad = this.spec.mass * 9.81 * 0.49;
    this.rearLoad = this.spec.mass * 9.81 * 0.51;
    this.x = x;
    this.y = y;
    this.z = z;
    this.heading = heading;
    this.speed = 0;
    this.frontCompression = this.rearCompression = 0.04;
    this.frontCompressionVelocity = this.rearCompressionVelocity = 0;
    this.impactCooldown = 0;
    this.impactStrength = 0;
    this.crashSpeed = 0;
    this.recoveryTime = 0;
    this.recoveryLean = 0;
    this.sideSpeed = this.oversteer = this.counterSteer = 0;
    this.lean = 0;
    this.leanVelocity = 0;
    this.pitch = 0;
    this.pitchVelocity = 0;
    this.rpm = this.spec.idle;
    this.gear = 1;
    this.shiftTime = 0;
    this.crashed = false;
    this.crashTime = 0;
    this.slip = 0;
    this.throttleInput = this.brakeInput = 0;
    this.slideTime = 0;
    this.snapshot();
  }
  snapshot() {
    Object.assign(this.previous, {
      x: this.x,
      y: this.y,
      z: this.z,
      heading: this.heading,
      lean: this.lean,
      pitch: this.pitch,
    });
  }
  shift(dir: number) {
    if (this.shiftTime <= 0) {
      const next = clamp(this.gear + dir, 1, 6);
      if (next !== this.gear) {
        this.gear = next;
        this.shiftTime = 0.18;
        return true;
      }
    }
    return false;
  }
  step(
    dt: number,
    input: Controls,
    road: RoadPoint,
    roadWidth: number,
    manual = false,
  ) {
    this.throttleInput = input.brake > 0.05 ? 0 : clamp(input.throttle, 0, 1);
    this.brakeInput = clamp(input.brake, 0, 1);
    this.snapshot();
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    if (this.recoveryTime > 0) {
      this.recoveryTime = Math.max(0, this.recoveryTime - dt);
      this.speed = 0;
      return;
    }
    const s = this.spec;
    const g = 9.81;
    const level =
      input.assistLevel ?? (input.assisted ? "Assisted" : "Simulation");
    const intervention = assistIntervention(
      level,
      this.build.tractionControl,
      this.build.abs,
    );
    const assisted = level === "Arcade" || level === "Assisted";

    if (this.crashed) {
      this.throttleInput = this.brakeInput = 0;
      this.crashTime += dt;
      this.rpm = damp(this.rpm, this.spec.idle, 5, dt);
      this.wheelSpin += (this.speed / 0.315) * dt;
      this.speed = damp(this.speed, 0, 1.8, dt);
      this.lean = damp(this.lean, this.lean >= 0 ? 1.45 : -1.45, 7, dt);
      this.x += Math.sin(this.heading) * this.speed * dt;
      this.z += Math.cos(this.heading) * this.speed * dt;
      return;
    }
    this.shiftTime = Math.max(0, this.shiftTime - dt);
    if (input.shift) this.shift(input.shift);
    // Brake priority: holding the touch throttle must never overpower braking
    // in first gear. Apply the same rule to keyboard and trigger inputs.
    const brake = clamp(input.brake, 0, 1),
      throttle = brake > 0.05 ? 0 : clamp(input.throttle, 0, 1),
      v = Math.abs(this.speed);
    const ratio = s.ratios[this.gear - 1] * s.finalDrive,
      wheelRPM = ((v / 0.315) * 60) / (2 * Math.PI);
    const targetRPM = Math.max(
      s.idle,
      wheelRPM * ratio,
      throttle * (v < 3 ? 5500 : s.idle),
    );
    this.rpm = damp(this.rpm, Math.min(targetRPM, s.redline + 300), 18, dt);
    if (!manual && this.shiftTime === 0) {
      if (this.rpm > s.redline * 0.91 && this.gear < 6) this.shift(1);
      else if (this.rpm < s.redline * 0.38 && this.gear > 1) this.shift(-1);
    }
    const offroad = Math.abs(road.distance) > roadWidth / 2;
    const wetGrip =
      1 -
      this.surfaceWetness *
        (this.build.tire === "Slick"
          ? 0.48
          : this.build.tire === "Road"
            ? 0.2
            : 0.32);
    const surface = (offroad ? 0.48 : 1) * wetGrip;
    const frontMu = patchGrip(
        s.grip * surface,
        this.frontLoad || s.mass * g * 0.49,
        s.mass * g * 0.49,
        this.build.frontPressure,
        2.2,
        this.frontWear,
        this.frontCompressionVelocity,
        this.frontCompression,
      ),
      rearMu = patchGrip(
        s.grip * surface,
        this.rearLoad || s.mass * g * 0.51,
        s.mass * g * 0.51,
        this.build.rearPressure,
        2.4,
        this.rearWear,
        this.rearCompressionVelocity,
        this.rearCompression,
      );
    const grip =
      Math.min(frontMu, rearMu) * (1 - 0.13 * Math.max(0, this.pitch));
    this.availableGrip = grip;
    // Relaxation-length tire model: steering requests roll, countersteer initiates it;
    // yaw is generated by lateral contact-patch force, not model rotation.
    const maxLean = leanAuthority(v, grip, assisted) * intervention.bank;
    const desiredLean = clamp(input.steer, -1, 1) * maxLean;
    const rollFrequency =
      (Math.abs(desiredLean) < Math.abs(this.lean) ||
      desiredLean * this.lean < 0
        ? 11
        : 8.7) / Math.sqrt(1 + v * 0.012);
    const rollAccel =
      (desiredLean - this.lean) * rollFrequency ** 2 -
      this.leanVelocity * rollFrequency * 1.95;
    this.leanVelocity += rollAccel * dt;
    this.lean += this.leanVelocity * dt;
    const geometricSteer = Math.atan(
      (s.wheelbase * g * Math.tan(-this.lean)) / Math.max(12, v * v),
    );
    const counter = this.leanVelocity * 0.065 * clamp(v / 8, 0, 1);
    this.counterSteer = counter;
    // Elastic steering-head compliance follows previous tire load; no yaw or
    // lateral force is created by flex. A stiffer frame reduces this lag.
    this.frameDeflection = damp(
      this.frameDeflection,
      clamp(this.rearPatch.fy / (s.mass * g), -1, 1) *
        0.018 *
        (this.build.frameFlex / 50),
      14,
      dt,
    );
    this.steering = damp(
      this.steering,
      (v < 4 ? -input.steer * 0.38 : geometricSteer + counter) -
        this.frameDeflection,
      16,
      dt,
    );
    const lateralDemand = g * Math.tan(-this.lean) + Math.sin(-road.bank) * g;
    const curveTorque =
      s.torque *
      (0.64 + 0.36 * Math.sin(clamp(this.rpm / s.redline, 0, 1) * Math.PI));
    let drive =
      ((curveTorque * ratio * 0.93) / 0.315) *
      throttle *
      (this.shiftTime > 0 ? 0.08 : 1) *
      (this.rpm > s.redline ? 0 : 1);
    const maxPower = (s.power * 1000) / Math.max(v, 8);
    drive = Math.min(drive, maxPower);
    const drag = 0.5 * 1.225 * s.drag * (input.tuck ? 0.82 : 1) * v * v;
    const rolling = offroad ? 0.9 + v * 0.08 : 0.12;
    const engineBrake =
      throttle < 0.05 ? 0.25 + (this.rpm / s.redline) * 0.8 : 0;
    let longDemand =
      drive / s.mass - brake * s.brake - engineBrake - rolling - drag / s.mass;
    const frictionLimit = grip * g;
    {
      // Electronics reduce demand only; neither preset can increase tire mu.
      const longitudinalBudget = Math.sqrt(
        Math.max(
          0.6,
          (frictionLimit * 0.96) ** 2 -
            Math.min((frictionLimit * 0.95) ** 2, lateralDemand ** 2),
        ),
      );
      const authority =
        longDemand >= 0 ? intervention.traction : intervention.braking;
      const limited = clamp(
        longDemand,
        -longitudinalBudget,
        longitudinalBudget,
      );
      const correction = (longDemand - limited) * authority;
      this.tcIntervention = longDemand >= 0 ? Math.abs(correction) : 0;
      this.absIntervention = longDemand < 0 ? Math.abs(correction) : 0;
      longDemand -= correction;
    }
    const utilization = Math.hypot(
      lateralDemand / frictionLimit,
      longDemand / frictionLimit,
    );
    const availableLat =
      frictionLimit *
      Math.sqrt(
        Math.max(0.08, 1 - Math.min(0.95, (longDemand / frictionLimit) ** 2)),
      );
    // Axle force distribution follows normal load and a combined brush law.
    // This remains steady-state single-track equilibrium, not free wheel bodies.
    const support = s.mass * g * Math.max(0.7, Math.cos(road.bank));
    const transfer = clamp(
      (clamp(longDemand, -frictionLimit, frictionLimit) * s.mass * 0.58) /
        s.wheelbase,
      -support * 0.46,
      support * 0.46,
    );
    this.frontLoad = Math.max(1, support * 0.49 - transfer);
    this.rearLoad = Math.max(1, support - this.frontLoad);
    const lateral = clamp(lateralDemand, -availableLat, availableLat);
    const frontShare = this.frontLoad / support;
    this.frontPatch.solveDemand(
      longDemand * s.mass * (longDemand < 0 ? frontShare : 0),
      lateral * s.mass * frontShare,
      -this.lean,
      this.frontLoad,
      frontMu,
    );
    this.rearPatch.solveDemand(
      longDemand * s.mass * (longDemand < 0 ? 1 - frontShare : 1),
      lateral * s.mass * (1 - frontShare),
      -this.lean,
      this.rearLoad,
      rearMu,
    );
    const tireAcceleration = (this.frontPatch.fx + this.rearPatch.fx) / s.mass;
    const tireLateral = (this.frontPatch.fy + this.rearPatch.fy) / s.mass;
    this.slip = damp(
      this.slip,
      Math.max(0, utilization - 1) + (offroad ? 0.2 : 0),
      7,
      dt,
    );
    this.acceleration = clamp(tireAcceleration, -frictionLimit, frictionLimit);
    this.speed = clamp(this.speed + this.acceleration * dt, 0, 105);
    // Rear saturation produces bounded power/braking oversteer only outside
    // the grip budget. Ordinary cornering has ZERO artificial lateral drift.
    const rearSaturation =
      Math.max(0, utilization - 1) * (brake > 0.1 ? 0.35 : throttle);
    this.oversteer = damp(
      this.oversteer,
      assisted ? 0 : clamp(rearSaturation, 0, 0.5),
      8,
      dt,
    );
    const yawRate =
      v > 4 ? tireLateral / v : -(Math.tan(this.steering) * v) / s.wheelbase;
    this.heading = wrapAngle(
      this.heading +
        yawRate *
          (1 + this.oversteer * 0.25) *
          (1 - Math.abs(this.frameDeflection) * 2) *
          dt,
    );
    const slipTarget = assisted ? 0 : (tireLateral - lateralDemand) * 0.12;
    this.sideSpeed = damp(
      this.sideSpeed,
      clamp(slipTarget, -2.2, 2.2),
      assisted ? 18 : 8,
      dt,
    );
    this.x +=
      (Math.sin(this.heading) * this.speed +
        Math.cos(this.heading) * this.sideSpeed) *
      dt;
    this.z +=
      (Math.cos(this.heading) * this.speed -
        Math.sin(this.heading) * this.sideSpeed) *
      dt;
    this.distance += this.speed * dt;
    this.wheelSpin += (this.speed / 0.315) * dt;
    // Wear accumulates from distance and estimated slip work, not elapsed menu
    // time. Heat uses bounded lumped thermal capacities, with air-speed cooling.
    const frontWork =
      Math.abs(this.frontPatch.fx * this.frontPatch.slipRatio * v) +
      Math.abs(this.frontPatch.fy * Math.tan(this.frontPatch.slipAngle) * v);
    const rearWork =
      Math.abs(this.rearPatch.fx * this.rearPatch.slipRatio * v) +
      Math.abs(this.rearPatch.fy * Math.tan(this.rearPatch.slipAngle) * v);
    this.frontWear = clamp(
      this.frontWear + dt * (v / 900000 + frontWork / 1.8e8),
      0,
      1,
    );
    this.rearWear = clamp(
      this.rearWear + dt * (v / 750000 + rearWork / 1.5e8),
      0,
      1,
    );
    const brakePower = brake * Math.max(0, -this.acceleration) * s.mass * v;
    this.brakeTemperature = clamp(
      this.brakeTemperature +
        dt *
          (brakePower / 850 -
            (this.brakeTemperature - 25) * (0.015 + v * 0.0009)),
      25,
      900,
    );
    const exhaustTarget = 100 + 720 * throttle * (this.rpm / s.redline);
    this.exhaustTemperature = damp(
      this.exhaustTemperature,
      exhaustTarget,
      exhaustTarget > this.exhaustTemperature ? 0.16 : 0.045,
      dt,
    );
    // Axle spring/damper dynamics retain velocity. Small spatial road inputs
    // excite travel; off-road roughness is stronger, without changing steering.
    const bump = (x: number, z: number) =>
      Math.sin(x * 1.7 + z * 1.2) *
      Math.sin(z * 2.3 - x * 0.8) *
      (offroad ? 0.012 : 0.0012) *
      clamp(v / 5, 0, 1);
    const fx = this.x + Math.sin(this.heading) * 0.73,
      fz = this.z + Math.cos(this.heading) * 0.73;
    const rx = this.x - Math.sin(this.heading) * 0.7,
      rz = this.z - Math.cos(this.heading) * 0.7;
    const integrate = (
      compression: number,
      velocity: number,
      load: number,
      input: number,
      preload: number,
      compressionDamping: number,
      reboundDamping: number,
    ) => {
      const mass = s.mass * 0.5,
        target = clamp(
          load / s.spring + input - (preload - 8) * 0.0008,
          0,
          0.13,
        );
      velocity +=
        (((target - compression) * s.spring -
          velocity *
            damperCoefficient(
              s.damping,
              velocity,
              compressionDamping,
              reboundDamping,
            )) /
          mass) *
        dt;
      const next = clamp(compression + velocity * dt, 0, 0.13);
      if ((next === 0 && velocity < 0) || (next === 0.13 && velocity > 0))
        velocity = 0;
      return [next, velocity];
    };
    [this.frontCompression, this.frontCompressionVelocity] = integrate(
      this.frontCompression,
      this.frontCompressionVelocity,
      this.frontLoad,
      bump(fx, fz),
      this.build.frontPreload,
      this.build.frontCompressionDamping,
      this.build.frontReboundDamping,
    );
    [this.rearCompression, this.rearCompressionVelocity] = integrate(
      this.rearCompression,
      this.rearCompressionVelocity,
      this.rearLoad,
      bump(rx, rz),
      this.build.rearPreload,
      this.build.rearCompressionDamping,
      this.build.rearReboundDamping,
    );
    const wheelie =
      (Math.max(0, transfer - s.mass * g * 0.49) / (s.mass * g)) * 0.7;
    const stoppie =
      (Math.min(0, transfer + s.mass * g * 0.51) / (s.mass * g)) * 0.5;
    const roadPitch = Math.atan2(
      road.tangent.y,
      Math.hypot(road.tangent.x, road.tangent.z),
    );
    const pitchTarget =
      roadPitch +
      (this.rearCompression - this.frontCompression) * 0.7 +
      wheelie +
      stoppie;
    this.pitchVelocity +=
      ((pitchTarget - this.pitch) * 65 - this.pitchVelocity * 12) * dt;
    this.pitch += this.pitchVelocity * dt;
    this.slideTime =
      Math.abs(lateralDemand) > availableLat * 1.3 && v > 14
        ? this.slideTime + dt
        : Math.max(0, this.slideTime - dt * 2);
    if (
      (this.slideTime > 0.65 && Math.abs(this.lean) > 0.45) ||
      (Math.abs(this.lean) > 1.23 && v > 10)
    ) {
      this.crash();
    }
  }
}
