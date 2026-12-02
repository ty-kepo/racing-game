// Car physics: one arcade model for the player and every rival.
// Velocity is split into forward and sideways parts each step. The
// sideways part decays at the car's grip rate; drop that rate with the
// handbrake and the car drifts, smoke and all. Grass and sand bleed
// speed, the barrier at the runoff edge scrapes and bounces.

import { locate, pointAt } from './track.js';

export const CAR_RADIUS = 23;
export const CAR_LENGTH = 48;
export const CAR_WIDTH = 24;

const OFFROAD_TOP = 235; // units/s the grass lets you keep
const REVERSE_TOP = 150;
const TURBO_TOP_BONUS = 1.16;
const TURBO_ACCEL = 240;
const TURBO_DRAIN = 34; // meter points per second while boosting
const DRIFT_CHARGE = 26; // meter points per second of clean drift

/** Fresh car state parked on the grid. */
export function createCar(spec, paint, name, isPlayer) {
  return {
    spec,
    paint,
    name,
    isPlayer,
    x: 0,
    y: 0,
    angle: 0,
    vx: 0,
    vy: 0,
    steerVisual: 0,
    sampleIndex: 0,
    s: 0,
    offset: 0,
    progress: 0,
    lap: 1,
    nextCheckpoint: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    finished: false,
    finishTime: 0,
    position: 0,
    turbo: 40,
    drifting: false,
    driftTime: 0,
    offroad: false,
    boosting: false,
    braking: false,
    scrape: 0,
    wrongWay: false,
    wrongWayTimer: 0,
    progressMark: 0,
    skidCooldown: 0,
  };
}

/** Place a car on the grid: `slot` 0 is pole, rows stagger behind the line. */
export function placeOnGrid(track, car, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? -26 : 26;
  const s = track.length - 46 - row * 64;
  const spot = pointAt(track, s, side);
  car.x = spot.x;
  car.y = spot.y;
  car.angle = spot.angle;
  car.vx = 0;
  car.vy = 0;
  const here = locate(track, car.x, car.y, undefined);
  car.sampleIndex = here.index;
  car.s = here.s;
  car.offset = here.offset;
  car.progress = -46 - row * 64;
  car.progressMark = car.progress;
}

/** Put a car back on the centre line, facing the right way, at rest. */
export function resetToTrack(track, car) {
  const here = locate(track, car.x, car.y, car.sampleIndex);
  const spot = pointAt(track, here.s, 0);
  car.x = spot.x;
  car.y = spot.y;
  car.angle = spot.angle;
  car.vx = 0;
  car.vy = 0;
  car.sampleIndex = here.index;
  car.s = here.s;
  car.offset = 0;
  car.drifting = false;
  car.driftTime = 0;
}

/**
 * Advance one car. `input` is {steer, throttle, brake, handbrake, turbo}
 * with steer in [-1, 1]. Returns an events object the world turns into
 * particles and sound: {drift, scrape, offroad, boost}.
 */
export function stepCar(track, car, input, dt, locked) {
  const spec = car.spec;
  const events = { drift: false, scrape: false, offroad: false, boost: false };
  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  let vf = car.vx * cos + car.vy * sin;
  let vl = -car.vx * sin + car.vy * cos;

  const here = locate(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = here.index;
  car.s = here.s;
  car.offset = here.offset;
  const offroad = Math.abs(here.offset) > track.halfWidth - 6;
  car.offroad = offroad;
  events.offroad = offroad && Math.abs(vf) > 60;

  car.boosting = Boolean(input.turbo) && car.turbo > 1 && vf > 40 && !locked;
  const topSpeed = spec.topSpeed * (car.boosting ? TURBO_TOP_BONUS : 1);
  if (car.boosting) {
    car.turbo = Math.max(0, car.turbo - TURBO_DRAIN * dt);
    events.boost = true;
  }

  if (!locked) {
    if (input.throttle > 0 && !input.handbrake) {
      const falloff = Math.max(0, 1 - vf / topSpeed);
      vf += (spec.accel * (0.35 + 0.65 * falloff) + (car.boosting ? TURBO_ACCEL : 0)) * input.throttle * dt;
    }
    if (input.brake > 0) {
      if (vf > 12) vf -= spec.brake * input.brake * dt;
      else vf = Math.max(-REVERSE_TOP, vf - spec.accel * 0.55 * input.brake * dt);
    }
  }
  car.braking = Boolean(input.brake) && vf > 12;

  // Rolling drag, then the surface takes its cut.
  vf -= vf * 0.32 * dt;
  vl -= vl * 0.4 * dt;
  if (offroad) {
    if (vf > OFFROAD_TOP) vf -= (vf - OFFROAD_TOP) * 2.6 * dt;
    if (vf < -60) vf -= (vf + 60) * 2.6 * dt;
  }
  if (vf > topSpeed) vf -= (vf - topSpeed) * 1.8 * dt;

  // Steering: full lock needs some speed, and eases off near top speed.
  // A floor while the pedals are down lets a car nosed into the barrier
  // pivot itself free instead of sitting wedged.
  const speedRatio = Math.min(1, Math.abs(vf) / spec.topSpeed);
  const pedalFloor = input.throttle > 0 || input.brake > 0 ? 0.3 : 0;
  const steerPower = Math.max(Math.min(1, Math.abs(vf) / 130), pedalFloor) * (1 - 0.3 * speedRatio);
  const handbrake = Boolean(input.handbrake) && !locked;
  car.angle += input.steer * spec.steerRate * steerPower * (handbrake ? 1.4 : 1) * (vf < 0 ? -1 : 1) * dt;
  car.steerVisual += (input.steer - car.steerVisual) * Math.min(1, dt * 14);

  // Grip: the sideways velocity dies at the grip rate. Handbrake or grass
  // lets it live, and a living sideways velocity at speed is a drift.
  // With the handbrake pulled the rear steps out toward the steering,
  // which is what makes a drift start instead of merely allowing one.
  let grip = spec.grip;
  if (handbrake) grip = 1.2;
  if (offroad) grip *= 0.55;
  vl *= Math.exp(-grip * dt);
  if (handbrake) {
    vf -= vf * 0.3 * dt;
    if (vf > 110) vl += input.steer * vf * 1.3 * dt;
    const cap = Math.abs(vf) * 0.92;
    vl = Math.max(-cap, Math.min(cap, vl));
  }

  car.drifting = Math.abs(vl) > 70 && vf > 115;
  if (car.drifting) {
    car.driftTime += dt;
    car.turbo = Math.min(100, car.turbo + DRIFT_CHARGE * dt);
    events.drift = true;
  } else {
    car.driftTime = 0;
  }

  const cos2 = Math.cos(car.angle);
  const sin2 = Math.sin(car.angle);
  car.vx = vf * cos2 - vl * sin2;
  car.vy = vf * sin2 + vl * cos2;
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Barrier: past the runoff the car is pushed back onto the ribbon and
  // loses the outward part of its velocity with a scrape.
  const after = locate(track, car.x, car.y, car.sampleIndex);
  car.sampleIndex = after.index;
  car.s = after.s;
  car.offset = after.offset;
  const limit = track.halfWidth + track.runoff;
  if (Math.abs(after.offset) > limit) {
    const side = Math.sign(after.offset);
    const clamped = pointAt(track, after.s, side * limit);
    car.x = clamped.x;
    car.y = clamped.y;
    const sm = after.sample;
    const outward = car.vx * sm.nx * side + car.vy * sm.ny * side;
    if (outward > 0) {
      car.vx -= sm.nx * side * outward * 1.25;
      car.vy -= sm.ny * side * outward * 1.25;
    }
    car.vx *= 0.86;
    car.vy *= 0.86;
    car.scrape = 1;
    events.scrape = true;
  }
  car.scrape = Math.max(0, car.scrape - dt * 3);
  car.skidCooldown = Math.max(0, car.skidCooldown - dt);
  return events;
}

/** Speed in world units per second, signed by the nose direction. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.angle) + car.vy * Math.sin(car.angle);
}

/** Overall speed magnitude. */
export function speedOf(car) {
  return Math.hypot(car.vx, car.vy);
}

/**
 * Push two cars apart when they overlap. Returns true when they touched,
 * so the world can spark and thud.
 */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const minDist = CAR_RADIUS * 2 - 4;
  if (dist === 0 || dist >= minDist) return false;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (minDist - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.45;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
    a.scrape = 1;
    b.scrape = 1;
  }
  return true;
}
