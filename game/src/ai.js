// Rival drivers. Each one aims at a point on the racing line a little way
// ahead, brakes for the slowest corner inside its braking distance, and
// steps aside when a slower car blocks the line. A gentle rubber band
// keeps the field together for the whole race without ever feeling fake:
// it only nudges corner speed and top speed by a few percent.

import { cornerSpeedAhead, pointAt, sampleAt } from './track.js';
import { forwardSpeed } from './physics.js';

const BRAKE_DECEL = 430; // the decel the braking-distance maths assumes
const LOOKAHEAD_MIN = 90;
const LOOKAHEAD_MAX = 330;

function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** A driver personality: skill scales corner speed, nerve sets the band. */
export function createDriver(skill, rng) {
  return {
    skill,
    wobblePhase: rng.range(0, Math.PI * 2),
    wobbleRate: rng.range(0.5, 0.9),
    passSide: 0,
    passTimer: 0,
  };
}

/**
 * Produce one step of driving input for `car`. `world` supplies the track,
 * the other cars and the player's progress for the rubber band.
 * `driftHairpin` lets the screenshot autopilot show off a handbrake turn.
 */
export function aiInput(driver, car, world, dt, driftHairpin) {
  const track = world.track;
  const speed = forwardSpeed(car);
  const player = world.cars[world.playerIndex];

  // Rubber band: a few percent either way, based on the gap to the player.
  let band = 1;
  if (!car.isPlayer) {
    const gap = player.progress - car.progress;
    if (gap > 520) band = 1.055;
    else if (gap < -520) band = 0.965;
  }
  const cornerSkill = driver.skill * band;

  // Where to aim: the racing line, further ahead the faster we go.
  const lookahead = Math.min(LOOKAHEAD_MAX, Math.max(LOOKAHEAD_MIN, Math.abs(speed) * 0.55));
  let targetOffset = sampleAt(track, car.s + lookahead).line;

  // Traffic: if a car sits ahead on our line, pick a side and pass.
  driver.passTimer -= dt;
  let blocked = null;
  for (const other of world.cars) {
    if (other === car || other.finished) continue;
    const ahead = other.progress - car.progress;
    if (ahead > 6 && ahead < 150 && Math.abs(other.offset - car.offset) < 34) {
      blocked = other;
      break;
    }
  }
  if (blocked) {
    if (driver.passTimer <= 0) {
      driver.passSide = blocked.offset > 0 ? -1 : 1;
      driver.passTimer = 1.4;
    }
    targetOffset = driver.passSide * (track.halfWidth - 20);
  } else if (driver.passTimer <= 0) {
    driver.passSide = 0;
  }

  // A whisper of human wobble so no two laps trace the same line.
  targetOffset += Math.sin(world.time * driver.wobbleRate + driver.wobblePhase) * 4;

  const target = pointAt(track, car.s + lookahead, targetOffset);
  const want = Math.atan2(target.y - car.y, target.x - car.x);
  const diff = angleDiff(car.angle, want);
  const steer = Math.max(-1, Math.min(1, diff * 2.6));

  // Speed: the slowest corner we must brake for, inside braking distance.
  const brakingDistance = (speed * speed) / (2 * BRAKE_DECEL) + 130;
  const corner = cornerSpeedAhead(track, car.s, Math.max(160, brakingDistance));
  const cornerLimit = corner.limit * cornerSkill;
  const topSpeed = car.spec.topSpeed * (car.isPlayer ? 1 : band);
  const targetSpeed = Math.min(topSpeed, cornerLimit);
  const needBrake = speed > targetSpeed + 6 && corner.at < brakingDistance;

  const input = {
    steer,
    throttle: needBrake ? 0 : 1,
    brake: needBrake ? 1 : 0,
    handbrake: false,
    turbo: false,
  };

  // Lift a little when the wheel is wound on hard at speed: corners
  // reward the driver who settled the car before turning in.
  if (Math.abs(diff) > 0.5 && speed > cornerLimit * 0.92) {
    input.throttle = 0;
    input.brake = speed > cornerLimit + 30 ? 1 : 0;
  }

  // Boost down the straights when the meter is full and the road is clear.
  if (!blocked && corner.limit > 520 && car.turbo > 55 && Math.abs(diff) < 0.12) {
    input.turbo = true;
  }

  // Screenshot autopilot: flick the handbrake into the tightest corner so
  // the staged frame shows a real drift, smoke and all. The window opens
  // well before the apex and holds past it, steering hard throughout.
  if (driftHairpin) {
    const len = track.length;
    let toHairpin = (track.hairpinS - car.s) % len;
    if (toHairpin > len / 2) toHairpin -= len;
    if (toHairpin < -len / 2) toHairpin += len;
    if (toHairpin < 460 && toHairpin > -140 && speed > 125 && Math.abs(car.offset) < 62) {
      input.handbrake = true;
      input.brake = 0;
      input.throttle = 0.85;
      // Hold one steering direction through the corner: the turn's own
      // direction, so the slide builds instead of cancelling itself.
      // Past the apex (or near a barrier) the normal line takes over
      // again so the car unwinds instead of wedging itself.
      const turnSign = Math.sign(sampleAt(track, track.hairpinS).curvature) || 1;
      input.steer = turnSign * 0.85;
    }
  }
  return input;
}
