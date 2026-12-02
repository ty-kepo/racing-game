// The two circuits. Each is a closed Catmull-Rom loop through hand-placed
// control points, sampled into a ribbon of centre-line points. Every sample
// knows its tangent, its curvature, the speed that curvature allows and
// where the racing line runs, so physics, AI and the renderer all read the
// same geometry.

/**
 * Ember Peak Ring: a long start straight, a fast sweeper, flowing esses,
 * one tight hairpin that rewards early braking, and a chicane onto the
 * straight. A live volcano fills the infield.
 */
const EMBER_PEAK = {
  id: 'ember',
  name: 'EMBER PEAK RING',
  tagline: 'Fast sweepers, one mean hairpin.',
  halfWidth: 64,
  runoff: 30,
  accent: '#ff7a29',
  grass: '#4d8f3a',
  grassDark: '#437c32',
  runoffColor: '#cbb98a',
  asphalt: '#3a3f47',
  decor: 'volcano',
  decorCenter: { x: 1520, y: 1060, r: 270 },
  points: [
    [1050, 1642], [1500, 1650], [1950, 1600], [2380, 1450], [2560, 1080],
    [2420, 720], [2050, 560], [1680, 680], [1380, 520], [1020, 560],
    [850, 440], [650, 365], [495, 475], [525, 645], [700, 880],
    [690, 1130], [760, 1280], [820, 1520],
  ],
};

/**
 * Lagoon Serpent: tighter and slower, a wavy top edge that keeps the
 * steering busy, with a lagoon in the infield and sand on the runoffs.
 */
const LAGOON = {
  id: 'lagoon',
  name: 'LAGOON SERPENT',
  tagline: 'Tight and technical. Grip wins.',
  halfWidth: 56,
  runoff: 26,
  accent: '#2fd4c4',
  grass: '#3f8f5f',
  grassDark: '#357a50',
  runoffColor: '#e3d3a1',
  asphalt: '#363c44',
  decor: 'lagoon',
  decorCenter: { x: 1300, y: 950, r: 300 },
  points: [
    [520, 1380], [1020, 1430], [1420, 1300], [1820, 1400], [2150, 1200],
    [2200, 820], [1960, 560], [1600, 640], [1240, 470], [880, 590],
    [560, 430], [380, 700], [400, 1060],
  ],
};

export const TRACKS = [EMBER_PEAK, LAGOON];

const SAMPLE_STEP = 9; // world units between centre-line samples
const LAT_ACCEL = 300; // lateral grip budget the speed limits are built from

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Wrap an arc-length position into [0, length). */
export function wrapS(track, s) {
  const len = track.length;
  return ((s % len) + len) % len;
}

/** Shortest signed distance from `from` to `to` along the loop. */
export function sDelta(track, from, to) {
  const len = track.length;
  let d = (to - from) % len;
  if (d > len / 2) d -= len;
  if (d < -len / 2) d += len;
  return d;
}

/** Sample index for an arc-length position. */
export function sampleAt(track, s) {
  const n = track.samples.length;
  const i = Math.floor(wrapS(track, s) / track.length * n) % n;
  return track.samples[i];
}

/** World point at arc length `s`, shifted `offset` to the left of travel. */
export function pointAt(track, s, offset) {
  const sm = sampleAt(track, s);
  return { x: sm.x + sm.nx * offset, y: sm.y + sm.ny * offset, angle: sm.angle };
}

/**
 * Find where a world point sits on the ribbon: nearest sample index,
 * arc length `s` and signed lateral `offset` (positive = left of travel).
 * `hint` is the last known index; the search window keeps it cheap and
 * stops a car teleporting to a parallel straight.
 */
export function locate(track, x, y, hint) {
  const samples = track.samples;
  const n = samples.length;
  let best = hint ?? 0;
  let bestDist = Infinity;
  const window = hint === undefined ? n : 90;
  for (let k = -window; k <= window; k += 1) {
    const i = (((hint ?? 0) + k) % n + n) % n;
    const dx = x - samples[i].x;
    const dy = y - samples[i].y;
    const d = dx * dx + dy * dy;
    if (d < bestDist) {
      bestDist = d;
      best = i;
    }
    if (hint === undefined && k >= n) break;
  }
  const sm = samples[best];
  const dx = x - sm.x;
  const dy = y - sm.y;
  const along = dx * sm.tx + dy * sm.ty;
  const offset = dx * sm.nx + dy * sm.ny;
  return { index: best, s: wrapS(track, sm.s + along), offset, sample: sm };
}

/** The slowest corner speed within `ahead` units in front of `s`. */
export function cornerSpeedAhead(track, s, ahead) {
  let limit = Infinity;
  let at = 0;
  const steps = Math.max(4, Math.floor(ahead / 24));
  for (let k = 0; k <= steps; k += 1) {
    const d = (k / steps) * ahead;
    const v = sampleAt(track, s + d).speedLimit;
    if (v < limit) {
      limit = v;
      at = d;
    }
  }
  return { limit, at };
}

function smooth(values, radius) {
  const n = values.length;
  const out = new Array(n);
  for (let i = 0; i < n; i += 1) {
    let sum = 0;
    for (let k = -radius; k <= radius; k += 1) sum += values[(((i + k) % n) + n) % n];
    out[i] = sum / (2 * radius + 1);
  }
  return out;
}

/** Build the sampled ribbon for a track definition. */
export function buildTrack(def) {
  const pts = def.points;
  const count = pts.length;
  const raw = [];
  for (let i = 0; i < count; i += 1) {
    const p0 = pts[(i - 1 + count) % count];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % count];
    const p3 = pts[(i + 2) % count];
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const steps = Math.max(8, Math.round(segLen / SAMPLE_STEP));
    for (let k = 0; k < steps; k += 1) raw.push(catmull(p0, p1, p2, p3, k / steps));
  }

  const n = raw.length;
  const samples = raw.map(([x, y]) => ({ x, y, s: 0, tx: 1, ty: 0, nx: 0, ny: 1, angle: 0, curvature: 0, speedLimit: 9999, line: 0 }));
  let length = 0;
  for (let i = 0; i < n; i += 1) {
    const a = samples[i];
    const b = samples[(i + 1) % n];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < n; i += 1) {
    const prev = samples[(i - 1 + n) % n];
    const next = samples[(i + 1) % n];
    const sm = samples[i];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    sm.tx = dx / m;
    sm.ty = dy / m;
    sm.nx = -sm.ty;
    sm.ny = sm.tx;
    sm.angle = Math.atan2(sm.ty, sm.tx);
  }
  const curvatures = samples.map((sm, i) => {
    const next = samples[(i + 1) % n];
    const cross = sm.tx * next.ty - sm.ty * next.tx;
    const dot = sm.tx * next.tx + sm.ty * next.ty;
    const turn = Math.atan2(cross, dot);
    const seg = Math.hypot(next.x - sm.x, next.y - sm.y) || SAMPLE_STEP;
    return turn / seg;
  });
  const smoothCurv = smooth(curvatures, 6);
  samples.forEach((sm, i) => {
    sm.curvature = smoothCurv[i];
    const c = Math.abs(sm.curvature);
    sm.speedLimit = c < 0.0004 ? 9999 : Math.sqrt(LAT_ACCEL / c);
  });
  // Racing line: lean to the inside of the corner ahead, then smooth the
  // whole loop so the line flows instead of zig-zagging.
  const maxLine = def.halfWidth - 16;
  const rawLine = samples.map((sm, i) => {
    let ahead = 0;
    for (let k = 4; k <= 22; k += 3) ahead += samples[(i + k) % n].curvature;
    return Math.max(-maxLine, Math.min(maxLine, -ahead * 2600));
  });
  const line = smooth(smooth(rawLine, 14), 14);
  samples.forEach((sm, i) => {
    sm.line = Math.max(-maxLine, Math.min(maxLine, line[i]));
  });

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const sm of samples) {
    minX = Math.min(minX, sm.x);
    minY = Math.min(minY, sm.y);
    maxX = Math.max(maxX, sm.x);
    maxY = Math.max(maxY, sm.y);
  }

  // The tightest corner: where the drift screenshot and chevron boards live.
  let hairpin = samples[0];
  for (const sm of samples) if (sm.speedLimit < hairpin.speedLimit) hairpin = sm;

  return {
    def,
    samples,
    length,
    halfWidth: def.halfWidth,
    runoff: def.runoff,
    bounds: { minX, minY, maxX, maxY },
    hairpinS: hairpin.s,
    hairpinSpeed: hairpin.speedLimit,
    checkpoints: [length / 3, (2 * length) / 3],
  };
}
