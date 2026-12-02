// Ember Peak GP — every tuning number, car card and colour in one place.
// The playfield is a fixed 1280x720 logical view; the world itself is far
// larger and the camera rides with the player's car.

export const VIEW = { width: 1280, height: 720 };

/** Fixed simulation step: 60 updates a second whatever the display does. */
export const STEP = 1 / 60;

export const RACE = {
  laps: 3,
  fieldSize: 6,
  /** Grid slot of the player (0 = pole position). */
  playerSlot: 3,
  /** Seconds of countdown before the green light. */
  countdown: 3.0,
  /** After the player finishes, rivals get this long to cross the line. */
  finishGrace: 25,
};

/** Display conversion: world units per second -> the km/h on the dial. */
export const KMH_PER_UNIT = 0.52;

/**
 * The three cars the player can pick. They play differently on purpose:
 * the GT is balanced, the Banteng is fastest but loose at the rear, and
 * the Cendera rally car grips and launches hardest but tops out early.
 * `body` names the silhouette the renderer draws.
 */
export const CARS = [
  {
    id: 'kestrel',
    name: 'KESTREL GT',
    body: 'gt',
    color: '#e63b2e',
    accent: '#ffd23f',
    topSpeed: 642,
    accel: 305,
    grip: 7.6,
    steerRate: 2.55,
    brake: 540,
    blurb: 'Balanced. Brakes late, forgives.',
    bars: { speed: 0.78, grip: 0.72, accel: 0.7 },
  },
  {
    id: 'banteng',
    name: 'BANTENG R',
    body: 'muscle',
    color: '#f07d1a',
    accent: '#23262e',
    topSpeed: 688,
    accel: 330,
    grip: 5.7,
    steerRate: 2.35,
    brake: 500,
    blurb: 'Fastest straight-line. Tail-happy.',
    bars: { speed: 0.95, grip: 0.5, accel: 0.8 },
  },
  {
    id: 'cendera',
    name: 'CENDERA RALLY',
    body: 'rally',
    color: '#12b5a5',
    accent: '#f4f6f8',
    topSpeed: 602,
    accel: 365,
    grip: 9.2,
    steerRate: 2.75,
    brake: 580,
    blurb: 'Huge grip. Launches from hairpins.',
    bars: { speed: 0.62, grip: 0.95, accel: 0.92 },
  },
];

/** Rival drivers: name, car paint and how brave they are on the brakes. */
export const RIVALS = [
  { name: 'MIRA', color: '#7c4dff', accent: '#e8e2ff', body: 'gt', skill: 0.99 },
  { name: 'DARIO', color: '#2e9be6', accent: '#ffffff', body: 'muscle', skill: 0.96 },
  { name: 'KITO', color: '#f2c94c', accent: '#23262e', body: 'rally', skill: 0.94 },
  { name: 'SANA', color: '#43c465', accent: '#10331c', body: 'gt', skill: 0.92 },
  { name: 'VEX', color: '#e84f9a', accent: '#2b0f1e', body: 'rally', skill: 0.9 },
];

export const PALETTE = {
  ink: '#14161c',
  panel: 'rgba(16, 19, 26, 0.82)',
  panelEdge: 'rgba(255, 255, 255, 0.16)',
  text: '#f4f6f8',
  muted: '#a7b0bf',
  good: '#53d769',
  warn: '#ffb02e',
  bad: '#ff5a4e',
};

export const FONT = '"Segoe UI", system-ui, -apple-system, Arial, sans-serif';

export const BEST_KEY = 'ember-peak-gp.best';
