// The race itself: grid, countdown lights, laps and checkpoints, the
// running order, particles and skid marks. The world advances in fixed
// steps; the renderer only ever reads it.

import { CARS, RACE, RIVALS } from './config.js';
import { buildTrack, sDelta } from './track.js';
import { collideCars, createCar, forwardSpeed, placeOnGrid, resetToTrack, speedOf, stepCar } from './physics.js';
import { aiInput, createDriver } from './ai.js';

export const PHASE_GRID = 'grid';
export const PHASE_RACING = 'racing';
export const PHASE_FINISHED = 'finished'; // player done, rivals still running
export const PHASE_RESULTS = 'results';

const MAX_PARTICLES = 700;
const MAX_SKIDS = 2600;

/** Event flags stepWorld returns so the shell can play sounds. */
export const EVENT_LIGHT = 1;
export const EVENT_GO = 2;
export const EVENT_LAP = 4;
export const EVENT_FINISH = 8;
export const EVENT_SCRAPE = 16;
export const EVENT_FINAL_LAP = 32;

function specFor(body) {
  return CARS.find((c) => c.body === body) ?? CARS[0];
}

/**
 * Build a race on `trackDef` with the player's chosen car. Rival paints
 * and grid slots are dealt from the seeded stream so staged frames repeat.
 */
export function createWorld(trackDef, playerCarId, rng) {
  const track = buildTrack(trackDef);
  const playerSpec = CARS.find((c) => c.id === playerCarId) ?? CARS[0];
  const cars = [];
  const drivers = [];

  const rivals = [...RIVALS];
  for (let i = rivals.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [rivals[i], rivals[j]] = [rivals[j], rivals[i]];
  }

  let rivalIndex = 0;
  for (let slot = 0; slot < RACE.fieldSize; slot += 1) {
    if (slot === RACE.playerSlot) {
      const car = createCar(playerSpec, { color: playerSpec.color, accent: playerSpec.accent, body: playerSpec.body }, 'YOU', true);
      placeOnGrid(track, car, slot);
      cars.push(car);
      drivers.push(createDriver(1, rng));
    } else {
      const rival = rivals[rivalIndex];
      rivalIndex += 1;
      const spec = specFor(rival.body);
      const car = createCar(spec, { color: rival.color, accent: rival.accent, body: rival.body }, rival.name, false);
      placeOnGrid(track, car, slot);
      cars.push(car);
      drivers.push(createDriver(rival.skill, rng));
    }
  }

  const world = {
    track,
    cars,
    drivers,
    playerIndex: RACE.playerSlot,
    phase: PHASE_GRID,
    time: 0,
    raceTime: 0,
    countdown: RACE.countdown,
    lights: 0,
    message: '',
    messageTimer: 0,
    particles: [],
    skids: [],
    shake: 0,
    finishTimer: 0,
    rng,
    autopilot: false,
    driftHairpin: false,
  };
  updateStandings(world);
  return world;
}

export function playerCar(world) {
  return world.cars[world.playerIndex];
}

/** Rank every car: finishers by time, the rest by distance covered. */
export function updateStandings(world) {
  const order = [...world.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  order.forEach((car, i) => {
    car.position = i + 1;
  });
  world.order = order;
  return order;
}

function say(world, text, seconds) {
  world.message = text;
  world.messageTimer = seconds;
}

function spawnParticle(world, p) {
  if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
  world.particles.push(p);
}

function emitDriveParticles(world, car, events, dt) {
  const rearX = car.x - Math.cos(car.angle) * 16;
  const rearY = car.y - Math.sin(car.angle) * 16;
  if (events.drift) {
    for (let i = 0; i < 2; i += 1) {
      spawnParticle(world, {
        kind: 'smoke', x: rearX + world.rng.range(-9, 9), y: rearY + world.rng.range(-9, 9),
        vx: -car.vx * 0.12 + world.rng.range(-16, 16), vy: -car.vy * 0.12 + world.rng.range(-16, 16),
        life: 0, ttl: world.rng.range(0.6, 1.1), size: world.rng.range(10, 17),
      });
    }
  }
  if (events.offroad && world.rng.next() < 0.6) {
    spawnParticle(world, {
      kind: 'dust', x: rearX, y: rearY,
      vx: -car.vx * 0.2 + world.rng.range(-20, 20), vy: -car.vy * 0.2 + world.rng.range(-20, 20),
      life: 0, ttl: world.rng.range(0.4, 0.8), size: world.rng.range(6, 12),
    });
  }
  if (events.scrape) {
    for (let i = 0; i < 5; i += 1) {
      spawnParticle(world, {
        kind: 'spark', x: car.x + world.rng.range(-14, 14), y: car.y + world.rng.range(-14, 14),
        vx: world.rng.range(-160, 160), vy: world.rng.range(-160, 160),
        life: 0, ttl: world.rng.range(0.15, 0.35), size: world.rng.range(1.5, 3),
      });
    }
  }
  if (events.boost && world.rng.next() < 0.8) {
    spawnParticle(world, {
      kind: 'flame', x: rearX, y: rearY,
      vx: -Math.cos(car.angle) * 130, vy: -Math.sin(car.angle) * 130,
      life: 0, ttl: 0.18, size: world.rng.range(6, 10),
    });
  }
  if (car.drifting && car.skidCooldown <= 0) {
    car.skidCooldown = 0.03;
    if (world.skids.length >= MAX_SKIDS) world.skids.shift();
    world.skids.push({ x: rearX, y: rearY, angle: car.angle, alpha: 0.5 });
  }
}

function stepParticles(world, dt) {
  for (const p of world.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'smoke' || p.kind === 'dust') {
      p.size += dt * 16;
      p.vx *= 1 - dt * 1.6;
      p.vy *= 1 - dt * 1.6;
    }
    if (p.kind === 'confetti') {
      p.vy += 130 * dt;
      p.vx *= 1 - dt * 0.8;
      p.spin += dt * p.spinRate;
    }
  }
  world.particles = world.particles.filter((p) => p.life < p.ttl);
}

/** Confetti burst over the player's car, for the finish moment. */
export function celebrateFinish(world) {
  const car = playerCar(world);
  const colors = ['#ffd23f', '#ff7a29', '#53d769', '#2e9be6', '#e84f9a', '#f4f6f8'];
  for (let i = 0; i < 130; i += 1) {
    spawnParticle(world, {
      kind: 'confetti',
      x: car.x + world.rng.range(-260, 260), y: car.y + world.rng.range(-220, 40),
      vx: world.rng.range(-40, 40), vy: world.rng.range(-30, 60),
      life: 0, ttl: world.rng.range(1.6, 3.2), size: world.rng.range(4, 8),
      color: colors[i % colors.length], spin: world.rng.range(0, 6), spinRate: world.rng.range(-7, 7),
    });
  }
}

function trackProgress(world, car, dt) {
  const track = world.track;
  const delta = sDelta(track, car.prevS ?? car.s, car.s);
  car.prevS = car.s;
  car.progress += delta;

  if (car.finished || world.phase === PHASE_GRID) return 0;

  // Checkpoints in order, then the line: a lap only counts whole.
  const cp = track.checkpoints[car.nextCheckpoint];
  if (cp !== undefined && Math.abs(sDelta(track, car.s, cp)) < 60 && delta > 0) {
    car.nextCheckpoint += 1;
  }
  let events = 0;
  const crossedLine = delta > 0 && car.s < 120 && car.progress > 0;
  if (crossedLine && car.nextCheckpoint >= track.checkpoints.length) {
    car.nextCheckpoint = 0;
    const lapTime = world.raceTime - car.lapStart;
    car.lapStart = world.raceTime;
    if (car.lap >= 1 && lapTime > 5) {
      car.lastLap = lapTime;
      if (car.bestLap === 0 || lapTime < car.bestLap) car.bestLap = lapTime;
    }
    car.lap += 1;
    if (car.isPlayer) {
      events |= EVENT_LAP;
      if (car.lap === RACE.laps) {
        say(world, 'FINAL LAP!', 2.4);
        events |= EVENT_FINAL_LAP;
      } else if (car.lap <= RACE.laps) {
        say(world, `LAP ${car.lap} / ${RACE.laps}`, 1.8);
      }
    }
    if (car.lap > RACE.laps) {
      car.finished = true;
      car.finishTime = world.raceTime;
      if (car.isPlayer) {
        events |= EVENT_FINISH;
        world.phase = PHASE_FINISHED;
        world.finishTimer = 0;
        say(world, 'FINISH!', 3);
        celebrateFinish(world);
      }
    }
  }

  // Wrong way: real distance covered backwards over a couple of seconds.
  if (car.isPlayer && world.phase === PHASE_RACING) {
    car.wrongWayTimer += dt;
    if (car.wrongWayTimer > 1.6) {
      car.wrongWay = car.progress < car.progressMark - 130 && speedOf(car) > 60;
      car.progressMark = car.progress;
      car.wrongWayTimer = 0;
    }
  }
  return events;
}

/**
 * Advance the whole race one fixed step. `playerInput` drives the player
 * unless `world.autopilot` is on (the screenshot staging drives instead).
 * Returns EVENT_* flags for sound.
 */
export function stepWorld(world, playerInput, dt) {
  let events = 0;
  world.time += dt;
  world.messageTimer = Math.max(0, world.messageTimer - dt);
  world.shake = Math.max(0, world.shake - dt * 2.2);

  if (world.phase === PHASE_GRID) {
    const before = world.lights;
    world.countdown -= dt;
    world.lights = world.countdown > 2.3 ? 0 : world.countdown > 1.6 ? 1 : world.countdown > 0.9 ? 2 : world.countdown > 0 ? 3 : 4;
    if (world.lights !== before) events |= world.lights === 4 ? EVENT_GO : EVENT_LIGHT;
    if (world.countdown <= 0) {
      world.phase = PHASE_RACING;
      world.raceTime = 0;
      for (const car of world.cars) car.lapStart = 0;
      say(world, 'GO!', 1.2);
    }
  } else if (world.phase === PHASE_RACING || world.phase === PHASE_FINISHED) {
    world.raceTime += dt;
    if (world.phase === PHASE_FINISHED) {
      world.finishTimer += dt;
      const allDone = world.cars.every((c) => c.finished);
      if (allDone || world.finishTimer > RACE.finishGrace) {
        world.phase = PHASE_RESULTS;
        updateStandings(world);
      }
    }
  }

  const locked = world.phase === PHASE_GRID;
  world.cars.forEach((car, i) => {
    let input;
    if (car.isPlayer && !world.autopilot) {
      input = playerInput;
    } else {
      input = aiInput(world.drivers[i], car, world, dt, world.driftHairpin && car.isPlayer);
    }
    if (car.finished) {
      // A finished car coasts down and parks itself off the racing line.
      input = { steer: 0, throttle: 0, brake: forwardSpeed(car) > 30 ? 1 : 0, handbrake: false, turbo: false };
    }
    const ev = stepCar(world.track, car, input, dt, locked);
    emitDriveParticles(world, car, ev, dt);
    if (car.isPlayer && ev.scrape) {
      events |= EVENT_SCRAPE;
      world.shake = Math.min(1, world.shake + 0.45);
    }
    events |= trackProgress(world, car, dt);
  });

  for (let i = 0; i < world.cars.length; i += 1) {
    for (let j = i + 1; j < world.cars.length; j += 1) {
      if (collideCars(world.cars[i], world.cars[j])) {
        if (world.cars[i].isPlayer || world.cars[j].isPlayer) {
          events |= EVENT_SCRAPE;
          world.shake = Math.min(1, world.shake + 0.35);
        }
      }
    }
  }

  updateStandings(world);
  stepParticles(world, dt);
  return events;
}

/** Reset the player's car to the track (the R key). */
export function resetPlayer(world) {
  resetToTrack(world.track, playerCar(world));
}

/** Format seconds as m:ss.cc for the timing tower. */
export function formatTime(seconds) {
  if (!seconds || seconds <= 0) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}

/** Gap from the leader as text: seconds, or laps down. */
export function gapText(world, car) {
  const leader = world.order[0];
  if (car === leader) return 'LEADER';
  if (car.finished && leader.finished) return `+${(car.finishTime - leader.finishTime).toFixed(1)}s`;
  const behind = leader.progress - car.progress;
  if (behind > world.track.length) return `+${Math.floor(behind / world.track.length)} LAP`;
  const leaderSpeed = Math.max(160, speedOf(leader));
  return `+${(behind / leaderSpeed).toFixed(1)}s`;
}
