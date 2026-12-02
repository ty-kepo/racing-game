// Screenshot staging behind ?shot=start|cover|drift|finish. Each scene
// drives the real race rules forward with the AI at the player's wheel
// until the moment worth photographing arrives, so every frame is a
// genuine render of the game mid-race, reproducible from the seed.
// Cover and drift stage in two passes: the first pass finds the best
// step, the second replays the same deterministic race to that step.

import { STEP } from './config.js';
import { createRandom } from './random.js';
import { TRACKS, sDelta } from './track.js';
import { forwardSpeed } from './physics.js';
import { PHASE_RESULTS, celebrateFinish, createWorld, playerCar, stepWorld } from './world.js';

const IDLE = { steer: 0, throttle: 0, brake: 0, handbrake: false, turbo: false };
const MAX_STEPS = 42000; // 700 simulated seconds: far past any race

function nearestRivalGap(world) {
  const me = playerCar(world);
  let best = Infinity;
  for (const car of world.cars) {
    if (car.isPlayer) continue;
    best = Math.min(best, Math.abs(car.progress - me.progress));
  }
  return best;
}

function smokeCount(world) {
  return world.particles.filter((p) => p.kind === 'smoke').length;
}

function freshWorld(seed, driftHairpin) {
  const world = createWorld(TRACKS[0], 'kestrel', createRandom(seed));
  world.autopilot = true;
  world.driftHairpin = driftHairpin;
  return world;
}

/** Replay a fresh race to an exact step (the sim is deterministic). */
function replayTo(seed, driftHairpin, targetStep) {
  const world = freshWorld(seed, driftHairpin);
  for (let step = 0; step < targetStep; step += 1) stepWorld(world, IDLE, STEP);
  return world;
}

/**
 * Stage a named scene and return { world, screen } where screen is
 * 'race' or 'results'. Unknown names stage the start grid.
 */
export function stageShot(name, seed) {
  if (name === 'cover' || name === 'drift') {
    const drift = name === 'drift';
    const probe = freshWorld(seed, drift);
    const me = playerCar(probe);
    const len = probe.track.length;
    let bestStep = -1;
    let bestScore = -Infinity;
    for (let step = 0; step < MAX_STEPS; step += 1) {
      stepWorld(probe, IDLE, STEP);
      if (drift) {
        if (me.lap > 2) break;
        const near = Math.abs(sDelta(probe.track, me.s, probe.track.hairpinS)) < 300;
        if (near && me.drifting && forwardSpeed(me) > 125 && nearestRivalGap(probe) > 90 && smokeCount(probe) >= 3) {
          const score = me.driftTime * 120 + forwardSpeed(me) * 0.35 + smokeCount(probe) * 8 + me.lap * 25;
          if (score > bestScore) {
            bestScore = score;
            bestStep = step;
          }
        }
      } else {
        const toLine = len - me.s;
        const speed = forwardSpeed(me);
        const gap = nearestRivalGap(probe);
        // The money frame: the finish itself — flat out across the
        // chequered line under the gantry, FINISH banner up, confetti
        // falling, a rival close behind.
        if (me.finished && probe.raceTime - me.finishTime < 1.4 && speed > 170) {
          // Half a second past the line: clear of the gantry, confetti
          // still falling, rivals crossing behind.
          const score = 3000 + speed * 0.5 - Math.abs(probe.raceTime - me.finishTime - 0.55) * 900 - gap * 0.3;
          if (score > bestScore) {
            bestScore = score;
            bestStep = step;
          }
          if (probe.raceTime - me.finishTime > 1.5) break;
        } else if (me.lap === 3 && toLine > 50 && toLine < 260 && speed > 300 && gap < 420) {
          const score = 1000 + speed - gap * 0.5 - Math.abs(toLine - 130) * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestStep = step;
          }
        } else if (me.lap === 2 && toLine > 110 && toLine < 380 && speed > 320 && gap < 360) {
          const score = speed - gap * 0.5 - Math.abs(toLine - 215) * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestStep = step;
          }
        }
      }
    }
    if (bestStep < 0) bestStep = 60 * 30; // fallback: half a minute in
    // The probe scores the state after its step ran; replay one further.
    return { world: replayTo(seed, drift, bestStep + 1), screen: 'race' };
  }

  const world = freshWorld(seed, false);
  let screen = 'race';
  for (let step = 0; step < MAX_STEPS; step += 1) {
    stepWorld(world, IDLE, STEP);
    if (name === 'finish') {
      if (world.phase === PHASE_RESULTS) {
        // Fresh confetti so the results frame still sparkles.
        celebrateFinish(world);
        for (let k = 0; k < 20; k += 1) stepWorld(world, IDLE, STEP);
        screen = 'results';
        break;
      }
    } else if (world.lights >= 2) {
      break;
    }
  }
  return { world, screen };
}
