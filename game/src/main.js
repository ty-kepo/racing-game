// Boot and the one loop. The shell owns the screens — menu, race, pause,
// results — while the world advances in fixed 1/60 s steps underneath.
// ?seed=N fixes the rival deal; ?shot=start|cover|drift|finish stages a
// screenshot scene and sets window.__shotReady once it is painted.

import { BEST_KEY, CARS, STEP, VIEW } from './config.js';
import { createRandom } from './random.js';
import { TRACKS, buildTrack } from './track.js';
import { speedOf } from './physics.js';
import {
  EVENT_FINAL_LAP, EVENT_FINISH, EVENT_GO, EVENT_LAP, EVENT_LIGHT, EVENT_SCRAPE,
  PHASE_RESULTS, createWorld, playerCar, resetPlayer, stepWorld,
} from './world.js';
import {
  ACTION_CONFIRM, ACTION_DOWN, ACTION_LEFT, ACTION_MUTE, ACTION_PAUSE,
  ACTION_RESET, ACTION_RIGHT, ACTION_UP, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { cameraFor, createRenderer, menuHit, resultsHit } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const SCREEN_MENU = 'menu';
const SCREEN_RACE = 'race';
const SCREEN_RESULTS = 'results';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
const audio = createAudio();

function announce(message) {
  status.textContent = message;
}

function readBest(trackId) {
  try {
    const raw = window.localStorage.getItem(`${BEST_KEY}.${trackId}`);
    const value = Number.parseFloat(raw ?? '');
    return Number.isFinite(value) && value > 0 ? value : 0;
  } catch {
    return 0;
  }
}

function saveBest(trackId, value) {
  try {
    window.localStorage.setItem(`${BEST_KEY}.${trackId}`, String(value));
  } catch {
    // Storage can be off; the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const { world, screen } = stageShot(name, seed);
  renderer.warm(world.track);
  let painted = 0;
  function paint() {
    if (screen === 'results') renderer.drawResults(world);
    else renderer.drawRace(world, {});
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const menuTracks = TRACKS.map((def) => buildTrack(def));
  const menu = { carIndex: 0, trackIndex: 0, best: readBest(TRACKS[0].id) };
  let screen = SCREEN_MENU;
  let world = null;
  let paused = false;
  let accumulator = 0;
  let last = performance.now();
  let raceCount = 0;

  window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });
  window.addEventListener('keydown', () => audio.unlock());

  function startRace() {
    raceCount += 1;
    const rng = createRandom(seed + raceCount * 7919);
    world = createWorld(TRACKS[menu.trackIndex], CARS[menu.carIndex].id, rng);
    renderer.warm(world.track);
    screen = SCREEN_RACE;
    paused = false;
    accumulator = 0;
    announce(`Race started on ${TRACKS[menu.trackIndex].name}. Watch the lights.`);
  }

  function toMenu() {
    screen = SCREEN_MENU;
    world = null;
    paused = false;
    menu.best = readBest(TRACKS[menu.trackIndex].id);
    announce('Ember Peak GP menu. Choose a car and a circuit, then start the race.');
  }

  function finishToResults() {
    screen = SCREEN_RESULTS;
    const me = playerCar(world);
    const trackId = world.track.def.id;
    const stored = readBest(trackId);
    if (me.bestLap > 0 && (stored === 0 || me.bestLap < stored)) saveBest(trackId, me.bestLap);
    announce(`Race finished. You placed ${me.position} of 6.`);
  }

  function handleMenuActions(actions) {
    if (actions & ACTION_LEFT) {
      menu.carIndex = (menu.carIndex + CARS.length - 1) % CARS.length;
      audio.click();
    }
    if (actions & ACTION_RIGHT) {
      menu.carIndex = (menu.carIndex + 1) % CARS.length;
      audio.click();
    }
    if (actions & ACTION_UP || actions & ACTION_DOWN) {
      menu.trackIndex = (menu.trackIndex + 1) % TRACKS.length;
      menu.best = readBest(TRACKS[menu.trackIndex].id);
      audio.click();
    }
    if (actions & ACTION_CONFIRM) startRace();
    const click = input.takeClick();
    if (click) {
      const hit = menuHit(click.x, click.y);
      if (hit?.type === 'car') {
        menu.carIndex = hit.index;
        audio.click();
      } else if (hit?.type === 'track') {
        menu.trackIndex = hit.index;
        menu.best = readBest(TRACKS[menu.trackIndex].id);
        audio.click();
      } else if (hit?.type === 'start') {
        startRace();
      }
    }
  }

  function handleRaceActions(actions) {
    if (actions & ACTION_PAUSE) {
      paused = !paused;
      announce(paused ? 'Paused.' : 'Racing.');
    }
    if (actions & ACTION_RESET && !paused) resetPlayer(world);
    if (actions & ACTION_CONFIRM && world.phase === PHASE_RESULTS) {
      // Handled by the results screen below.
    }
  }

  function handleResultsActions(actions) {
    if (actions & ACTION_CONFIRM) startRace();
    if (actions & ACTION_PAUSE) toMenu();
    const click = input.takeClick();
    if (click) {
      const hit = resultsHit(click.x, click.y);
      if (hit === 'again') startRace();
      else if (hit === 'menu') toMenu();
    }
  }

  function playEvents(events) {
    if (events & EVENT_LIGHT) audio.light();
    if (events & EVENT_GO) audio.go();
    if (events & EVENT_FINAL_LAP) audio.finalLap();
    else if (events & EVENT_LAP) audio.lap();
    if (events & EVENT_FINISH) audio.fanfare();
    if (events & EVENT_SCRAPE) audio.scrape();
  }

  function stepRace() {
    const me = playerCar(world);
    const cam = cameraFor(world);
    const sx = (me.x - cam.x) * cam.zoom + VIEW.width / 2;
    const sy = (me.y - cam.y) * cam.zoom + VIEW.height / 2;
    const drive = input.drive(me.angle, sx, sy);
    const events = stepWorld(world, drive, STEP);
    playEvents(events);
    audio.drive(
      Math.min(1, speedOf(me) / me.spec.topSpeed),
      me.drifting,
      me.boosting,
      world.phase !== 'grid',
    );
    if (world.phase === PHASE_RESULTS && screen === SCREEN_RACE) finishToResults();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.setMuted(!audio.muted);

    if (screen === SCREEN_MENU) {
      handleMenuActions(actions);
      renderer.drawMenu(menu, menuTracks);
      return;
    }
    if (screen === SCREEN_RESULTS) {
      handleResultsActions(actions);
      if (screen === SCREEN_RESULTS) {
        // Keep the confetti falling behind the results panel.
        stepWorld(world, { steer: 0, throttle: 0, brake: 0, handbrake: false, turbo: false }, STEP);
        renderer.drawResults(world);
      }
      return;
    }
    handleRaceActions(actions);
    if (!paused) {
      while (accumulator >= STEP) {
        stepRace();
        accumulator -= STEP;
        if (screen !== SCREEN_RACE) break;
      }
    } else {
      accumulator = 0;
    }
    if (screen === SCREEN_RACE) renderer.drawRace(world, { paused });
    else if (screen === SCREEN_RESULTS) renderer.drawResults(world);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE && !paused) {
      paused = true;
      announce('Paused.');
    }
  });

  // A small read-only handle so automated playtests can verify the race.
  window.__game = {
    state() {
      if (!world) return { screen };
      const me = playerCar(world);
      return {
        screen,
        phase: world.phase,
        lap: me.lap,
        position: me.position,
        progress: Math.round(me.progress),
        speed: Math.round(speedOf(me)),
        angle: Math.round(me.angle * 100) / 100,
        offset: Math.round(me.offset),
        s: Math.round(me.s),
        drifting: me.drifting,
        turbo: Math.round(me.turbo),
        raceTime: Math.round(world.raceTime * 10) / 10,
        finished: me.finished,
      };
    },
  };

  announce('Ember Peak GP. Choose a car and a circuit, then start the race.');
  requestAnimationFrame(frame);
}

if (shotName) runShot(shotName);
else runGame();
