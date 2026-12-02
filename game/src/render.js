// Rendering: the static circuit is painted once onto an offscreen layer
// (asphalt, kerbs, trees, the volcano), then each frame draws that layer
// under skid marks, particles, cars and a HUD that stays off the road.
// Menu and results screens live here too, with their click targets.

import { CARS, FONT, KMH_PER_UNIT, PALETTE, RACE, VIEW } from './config.js';
import { TRACKS, cornerSpeedAhead, pointAt } from './track.js';
import { forwardSpeed, speedOf } from './physics.js';
import { PHASE_GRID, PHASE_RESULTS, formatTime, gapText, playerCar } from './world.js';
import { createRandom } from './random.js';

const W = VIEW.width;
const H = VIEW.height;
const LAYER_MARGIN = 520;

function font(size, weight) {
  return `${weight ?? 700} ${size}px ${FONT}`;
}

function panel(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r ?? 12);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color, align, weight) {
  ctx.font = font(size, weight);
  ctx.fillStyle = color ?? PALETTE.text;
  ctx.textAlign = align ?? 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function pathFromSamples(ctx, track, offset, ox, oy) {
  const samples = track.samples;
  ctx.beginPath();
  for (let i = 0; i <= samples.length; i += 1) {
    const sm = samples[i % samples.length];
    const x = sm.x + sm.nx * offset - ox;
    const y = sm.y + sm.ny * offset - oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function strokeRibbon(ctx, track, offset, width, style, ox, oy, dash) {
  pathFromSamples(ctx, track, offset, ox, oy);
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.setLineDash(dash ?? []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawVolcano(ctx, center, ox, oy, rng) {
  const x = center.x - ox;
  const y = center.y - oy;
  const r = center.r;
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath();
  ctx.ellipse(x + 14, y + 20, r, r * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  const rings = ['#6b5a4a', '#7d6a55', '#8f7a60', '#a08a6c'];
  rings.forEach((color, i) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(x, y - i * 9, r * (1 - i * 0.2), r * 0.8 * (1 - i * 0.2), 0, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = '#ff5a1f';
  ctx.beginPath();
  ctx.ellipse(x, y - 34, r * 0.2, r * 0.13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffb02e';
  ctx.beginPath();
  ctx.ellipse(x, y - 34, r * 0.1, r * 0.06, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,90,31,0.75)';
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const a = rng.range(0.4, 2.6);
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.16, y - 30 + Math.sin(a) * r * 0.1);
    ctx.lineTo(x + Math.cos(a) * r * rng.range(0.5, 0.75), y + Math.sin(a) * r * rng.range(0.4, 0.6));
    ctx.stroke();
  }
}

function drawLagoon(ctx, center, ox, oy) {
  const x = center.x - ox;
  const y = center.y - oy;
  const r = center.r;
  ctx.fillStyle = '#e3d3a1';
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  const grad = ctx.createRadialGradient(x - 40, y - 30, 30, x, y, r);
  grad.addColorStop(0, '#4fd8e8');
  grad.addColorStop(1, '#1593b8');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.88, r * 0.68, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.ellipse(x - 60 + i * 42, y - 26 + i * 18, 46 - i * 6, 10, 0.2, 0.3, 2.4);
    ctx.stroke();
  }
}

function drawTrees(ctx, track, ox, oy, rng) {
  const samples = track.samples;
  let placed = 0;
  for (let tries = 0; tries < 900 && placed < 110; tries += 1) {
    const x = rng.range(track.bounds.minX - 380, track.bounds.maxX + 380);
    const y = rng.range(track.bounds.minY - 380, track.bounds.maxY + 380);
    let clear = true;
    for (let i = 0; i < samples.length; i += 5) {
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      if (dx * dx + dy * dy < (track.halfWidth + 64) ** 2) {
        clear = false;
        break;
      }
    }
    const dc = track.def.decorCenter;
    if (Math.hypot(x - dc.x, y - dc.y) < dc.r + 30) clear = false;
    if (!clear) continue;
    placed += 1;
    const r = rng.range(13, 24);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(x - ox + 5, y - oy + 7, r, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6b2c';
    ctx.beginPath();
    ctx.arc(x - ox, y - oy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3d8a37';
    ctx.beginPath();
    ctx.arc(x - ox - r * 0.3, y - oy - r * 0.3, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawKerbs(ctx, track, ox, oy) {
  const samples = track.samples;
  const n = samples.length;
  for (let i = 0; i < n; i += 1) {
    const sm = samples[i];
    if (Math.abs(sm.curvature) < 0.0021) continue;
    const next = samples[(i + 1) % n];
    for (const side of [-1, 1]) {
      const off = side * (track.halfWidth + 4);
      const x1 = sm.x + sm.nx * off - ox;
      const y1 = sm.y + sm.ny * off - oy;
      const x2 = next.x + next.nx * off - ox;
      const y2 = next.y + next.ny * off - oy;
      ctx.strokeStyle = Math.floor(i / 3) % 2 === 0 ? '#d93a2e' : '#f4f6f8';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }
  }
}

function drawCornerBoards(ctx, track, ox, oy) {
  const samples = track.samples;
  const n = samples.length;
  const boards = [];
  for (let i = 0; i < n; i += 1) {
    const sm = samples[i];
    if (sm.speedLimit > 330) continue;
    let isMin = true;
    for (let k = -26; k <= 26; k += 1) {
      if (samples[(((i + k) % n) + n) % n].speedLimit < sm.speedLimit - 1) {
        isMin = false;
        break;
      }
    }
    if (isMin) boards.push(sm);
  }
  for (const sm of boards) {
    const outside = sm.curvature > 0 ? -1 : 1;
    const off = outside * (track.halfWidth + track.runoff + 22);
    const x = sm.x + sm.nx * off - ox;
    const y = sm.y + sm.ny * off - oy;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(sm.angle);
    ctx.fillStyle = '#14161c';
    ctx.fillRect(-26, -13, 52, 26);
    ctx.strokeStyle = '#f4f6f8';
    ctx.lineWidth = 2;
    ctx.strokeRect(-26, -13, 52, 26);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 4;
    for (const dx of [-12, 4]) {
      ctx.beginPath();
      ctx.moveTo(dx, -7);
      ctx.lineTo(dx + (sm.curvature > 0 ? 9 : -9) * 0 + 9, 0);
      ctx.lineTo(dx, 7);
      ctx.stroke();
    }
    ctx.restore();
    // Tire stacks guarding the outside of the corner.
    for (let t = 0; t < 3; t += 1) {
      const tx = sm.x + sm.nx * (off - outside * 6) + sm.tx * (t - 1) * 30 - ox;
      const ty = sm.y + sm.ny * (off - outside * 6) + sm.ty * (t - 1) * 30 - oy;
      ctx.fillStyle = '#23262e';
      ctx.beginPath();
      ctx.arc(tx, ty, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = t % 2 ? '#f4f6f8' : '#d93a2e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tx, ty, 6, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  return boards.length;
}

function drawStartLine(ctx, track, ox, oy) {
  const at = pointAt(track, 0, 0);
  const sm = track.samples[0];
  ctx.save();
  ctx.translate(at.x - ox, at.y - oy);
  ctx.rotate(at.angle);
  const half = track.halfWidth;
  const rows = 2;
  const cols = 8;
  const cellW = (half * 2) / cols;
  const cellH = 13;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#14161c' : '#f4f6f8';
      ctx.fillRect(-cellH + r * cellH, -half + c * cellW, cellH, cellW);
    }
  }
  ctx.restore();
  // Grid slots behind the line.
  ctx.strokeStyle = 'rgba(244,246,248,0.85)';
  ctx.lineWidth = 3;
  for (let slot = 0; slot < RACE.fieldSize; slot += 1) {
    const row = Math.floor(slot / 2);
    const side = slot % 2 === 0 ? -26 : 26;
    const spot = pointAt(track, track.length - 46 - row * 64, side);
    ctx.save();
    ctx.translate(spot.x - ox, spot.y - oy);
    ctx.rotate(spot.angle);
    ctx.strokeRect(-26, -15, 52, 30);
    ctx.restore();
  }
  // Grandstand beside the start straight, clear of the racing surface.
  const stand = pointAt(track, 320, -(track.halfWidth + track.runoff + 92));
  ctx.save();
  ctx.translate(stand.x - ox, stand.y - oy);
  ctx.rotate(stand.angle);
  ctx.fillStyle = '#8b93a3';
  ctx.fillRect(-110, -26, 220, 52);
  ctx.fillStyle = '#6d7584';
  ctx.fillRect(-110, -26, 220, 12);
  const crowd = createRandom(4242);
  const colors = ['#e63b2e', '#ffd23f', '#2e9be6', '#f4f6f8', '#53d769', '#e84f9a'];
  for (let i = 0; i < 130; i += 1) {
    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(crowd.range(-104, 100), crowd.range(-10, 20), 4, 4);
  }
  ctx.restore();
  void sm;
}

/** Paint the whole circuit once; returns the layer and its world origin. */
export function paintTrackLayer(track) {
  const { bounds } = track;
  const ox = bounds.minX - LAYER_MARGIN;
  const oy = bounds.minY - LAYER_MARGIN;
  const width = Math.ceil(bounds.maxX - bounds.minX + LAYER_MARGIN * 2);
  const height = Math.ceil(bounds.maxY - bounds.minY + LAYER_MARGIN * 2);
  const layer = document.createElement('canvas');
  layer.width = width;
  layer.height = height;
  const ctx = layer.getContext('2d');
  const rng = createRandom(track.def.id === 'ember' ? 777 : 888);

  ctx.fillStyle = track.def.grass;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = track.def.grassDark;
  for (let x = 0; x < width; x += 320) ctx.fillRect(x, 0, 160, height);
  for (let i = 0; i < 260; i += 1) {
    ctx.fillStyle = rng.next() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.04)';
    ctx.beginPath();
    ctx.ellipse(rng.range(0, width), rng.range(0, height), rng.range(24, 90), rng.range(14, 50), rng.range(0, 3), 0, Math.PI * 2);
    ctx.fill();
  }

  if (track.def.decor === 'volcano') drawVolcano(ctx, track.def.decorCenter, ox, oy, rng);
  else drawLagoon(ctx, track.def.decorCenter, ox, oy);

  strokeRibbon(ctx, track, 0, (track.halfWidth + track.runoff) * 2, track.def.runoffColor, ox, oy);
  drawKerbs(ctx, track, ox, oy);
  strokeRibbon(ctx, track, 0, track.halfWidth * 2, track.def.asphalt, ox, oy);
  strokeRibbon(ctx, track, 0, track.halfWidth * 1.7, 'rgba(255,255,255,0.045)', ox, oy);
  // Rubbered-in racing line.
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    const x = sm.x + sm.nx * sm.line - ox;
    const y = sm.y + sm.ny * sm.line - oy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(0,0,0,0.16)';
  ctx.lineWidth = 26;
  ctx.lineJoin = 'round';
  ctx.stroke();
  strokeRibbon(ctx, track, track.halfWidth - 3, 4, 'rgba(244,246,248,0.9)', ox, oy);
  strokeRibbon(ctx, track, -(track.halfWidth - 3), 4, 'rgba(244,246,248,0.9)', ox, oy);
  strokeRibbon(ctx, track, 0, 3, 'rgba(244,246,248,0.45)', ox, oy, [26, 32]);

  drawStartLine(ctx, track, ox, oy);
  drawCornerBoards(ctx, track, ox, oy);
  drawTrees(ctx, track, ox, oy, rng);

  // Braking boards before the tightest corner.
  for (const [back, label] of [[280, '100'], [150, '50']]) {
    const spot = pointAt(track, track.hairpinS - back, track.halfWidth + track.runoff + 14);
    ctx.save();
    ctx.translate(spot.x - ox, spot.y - oy);
    ctx.rotate(spot.angle);
    ctx.fillStyle = '#f4f6f8';
    ctx.fillRect(-17, -12, 34, 24);
    ctx.fillStyle = '#14161c';
    ctx.font = font(15, 800);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }
  return { layer, ox, oy };
}

function drawCarBody(ctx, car, number) {
  const { color, accent, body } = car.paint;
  // Wheels first, front pair turned by the steering.
  ctx.fillStyle = '#15171c';
  const wheel = (x, y, turned) => {
    ctx.save();
    ctx.translate(x, y);
    if (turned) ctx.rotate(car.steerVisual * 0.45);
    ctx.fillRect(-6, -3.5, 12, 7);
    ctx.restore();
  };
  wheel(14, -12, true);
  wheel(14, 12, true);
  wheel(-15, -12, false);
  wheel(-15, 12, false);

  ctx.fillStyle = color;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1.5;
  if (body === 'gt') {
    ctx.beginPath();
    ctx.moveTo(24, 0);
    ctx.quadraticCurveTo(22, -9, 10, -10);
    ctx.lineTo(-8, -11);
    ctx.quadraticCurveTo(-22, -10, -23, -5);
    ctx.lineTo(-23, 5);
    ctx.quadraticCurveTo(-22, 10, -8, 11);
    ctx.lineTo(10, 10);
    ctx.quadraticCurveTo(22, 9, 24, 0);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-24, -12, 5, 24); // rear wing
    ctx.fillStyle = '#1b2432';
    ctx.beginPath();
    ctx.ellipse(1, 0, 9, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(9, -2.5, 14, 5);
  } else if (body === 'muscle') {
    ctx.beginPath();
    ctx.roundRect(-23, -11, 46, 22, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-23, -5, 46, 3);
    ctx.fillRect(-23, 2, 46, 3);
    ctx.fillStyle = '#1b2432';
    ctx.beginPath();
    ctx.roundRect(-13, -8, 15, 16, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(12, -8, 9, 16); // hood scoop shadow
    ctx.fillStyle = accent;
    ctx.fillRect(-24, -12, 4, 24);
  } else {
    ctx.beginPath();
    ctx.roundRect(-22, -11, 44, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.fillRect(-24, -13, 6, 26); // big rally wing
    ctx.fillRect(-4, -11, 4, 22);
    ctx.fillStyle = '#1b2432';
    ctx.beginPath();
    ctx.roundRect(-9, -8, 14, 16, 3);
    ctx.fill();
    ctx.fillStyle = accent;
    ctx.fillRect(2, -3, 7, 6); // roof vent
  }
  // Number roundel.
  ctx.fillStyle = '#f4f6f8';
  ctx.beginPath();
  ctx.arc(-2, 0, 6.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14161c';
  ctx.font = font(9, 800);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), -2, 0.5);
  // Brake lights.
  if (car.braking) {
    ctx.fillStyle = '#ff2e22';
    ctx.shadowColor = '#ff2e22';
    ctx.shadowBlur = 9;
    ctx.fillRect(-24, -9, 3, 5);
    ctx.fillRect(-24, 4, 3, 5);
    ctx.shadowBlur = 0;
  }
}

function drawCars(ctx, world, cam) {
  world.cars.forEach((car, i) => {
    const sx = (car.x - cam.x) * cam.zoom + W / 2;
    const sy = (car.y - cam.y) * cam.zoom + H / 2;
    if (sx < -90 || sx > W + 90 || sy < -90 || sy > H + 90) return;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(4, 6, 24, 11, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    drawCarBody(ctx, car, i + 1);
    ctx.restore();
    // Name tag stays upright above the car.
    const label = car.isPlayer ? 'YOU' : car.name;
    ctx.font = font(11, 800);
    const w = ctx.measureText(label).width + 12;
    ctx.fillStyle = car.isPlayer ? world.track.def.accent : 'rgba(16,19,26,0.72)';
    ctx.beginPath();
    ctx.roundRect(sx - w / 2, sy - 34 * cam.zoom - 10, w, 16, 8);
    ctx.fill();
    text(ctx, label, sx, sy - 34 * cam.zoom - 2, 11, car.isPlayer ? '#14161c' : '#f4f6f8', 'center', 800);
  });
}

function drawParticles(ctx, world, cam) {
  for (const p of world.particles) {
    const sx = (p.x - cam.x) * cam.zoom + W / 2;
    const sy = (p.y - cam.y) * cam.zoom + H / 2;
    if (sx < -60 || sx > W + 60 || sy < -60 || sy > H + 60) continue;
    const fade = 1 - p.life / p.ttl;
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(235,238,242,${0.52 * fade})`;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(203,185,138,${0.45 * fade})`;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * cam.zoom, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      ctx.fillStyle = `rgba(255,210,63,${fade})`;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'flame') {
      ctx.fillStyle = `rgba(255,${140 + Math.floor(80 * fade)},40,${0.85 * fade})`;
      ctx.beginPath();
      ctx.arc(sx, sy, p.size * cam.zoom * fade, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'confetti') {
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(p.spin);
      ctx.fillStyle = p.color;
      ctx.globalAlpha = Math.min(1, fade * 2);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }
}

function drawSkids(ctx, world, cam) {
  ctx.fillStyle = 'rgba(18,19,22,0.5)';
  for (const skid of world.skids) {
    const sx = (skid.x - cam.x) * cam.zoom + W / 2;
    const sy = (skid.y - cam.y) * cam.zoom + H / 2;
    if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(skid.angle);
    ctx.fillRect(-7 * cam.zoom, -1.6 * cam.zoom, 14 * cam.zoom, 3.2 * cam.zoom);
    ctx.restore();
  }
}

function drawGantry(ctx, world, cam) {
  const track = world.track;
  // Just past the chequered line, so the line itself stays visible.
  const at = pointAt(track, 20, 0);
  const sx = (at.x - cam.x) * cam.zoom + W / 2;
  const sy = (at.y - cam.y) * cam.zoom + H / 2;
  if (sx < -500 || sx > W + 500 || sy < -400 || sy > H + 400) return;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.rotate(at.angle);
  const half = track.halfWidth + 20;
  ctx.fillStyle = '#23262e';
  ctx.fillRect(-4, -half - 8, 8, 16);
  ctx.fillRect(-4, half - 8, 8, 16);
  ctx.fillStyle = '#14161c';
  ctx.beginPath();
  ctx.roundRect(-15, -half, 30, half * 2, 6);
  ctx.fill();
  ctx.strokeStyle = track.def.accent;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.font = font(17, 800);
  ctx.fillStyle = '#f4f6f8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${track.def.name} GP`, 0, 1);
  ctx.restore();
  ctx.restore();
}

function drawSpeedLines(ctx, world) {
  const car = playerCar(world);
  const ratio = Math.min(1, speedOf(car) / car.spec.topSpeed);
  if (ratio < 0.72 || world.phase === PHASE_GRID) return;
  const alpha = (ratio - 0.72) * 1.5;
  ctx.strokeStyle = `rgba(255,255,255,${alpha * 0.5})`;
  ctx.lineWidth = 2;
  const rng = createRandom(Math.floor(world.time * 24) + 5);
  for (let i = 0; i < 14; i += 1) {
    const side = i % 2 === 0 ? 0 : W;
    const y = rng.range(40, H - 40);
    const len = rng.range(40, 110) * ratio;
    ctx.beginPath();
    ctx.moveTo(side, y);
    ctx.lineTo(side + (side === 0 ? len : -len), y + rng.range(-8, 8));
    ctx.stroke();
  }
}

function drawMinimap(ctx, world) {
  const track = world.track;
  const box = { x: 18, y: H - 196, w: 238, h: 178 };
  panel(ctx, box.x, box.y, box.w, box.h, 12);
  text(ctx, track.def.name, box.x + 12, box.y + 16, 12, PALETTE.muted, 'left', 800);
  const { bounds } = track;
  const scale = Math.min((box.w - 28) / (bounds.maxX - bounds.minX), (box.h - 46) / (bounds.maxY - bounds.minY));
  const cx = box.x + box.w / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const cy = box.y + box.h / 2 + 12 - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    const x = sm.x * scale + cx;
    const y = sm.y * scale + cy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(244,246,248,0.85)';
  ctx.lineWidth = 3.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  const start = track.samples[0];
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(start.x * scale + cx - 2, start.y * scale + cy - 6, 4, 12);
  for (const car of world.cars) {
    const x = car.x * scale + cx;
    const y = car.y * scale + cy;
    if (car.isPlayer) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(x, y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = track.def.accent;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    } else {
      ctx.fillStyle = car.paint.color;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawSpeedometer(ctx, world) {
  const car = playerCar(world);
  const kmh = Math.max(0, Math.round(forwardSpeed(car) * KMH_PER_UNIT));
  const cx = W - 128;
  const cy = H - 144;
  const r = 84;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 12, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.panel;
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const maxKmh = 340;
  const startA = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, startA, startA + sweep);
  ctx.stroke();
  ctx.strokeStyle = world.track.def.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, r - 8, startA, startA + sweep * Math.min(1, kmh / maxKmh));
  ctx.stroke();
  for (let v = 0; v <= maxKmh; v += 40) {
    const a = startA + sweep * (v / maxKmh);
    const x1 = cx + Math.cos(a) * (r - 20);
    const y1 = cy + Math.sin(a) * (r - 20);
    const x2 = cx + Math.cos(a) * (r - 13);
    const y2 = cy + Math.sin(a) * (r - 13);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    text(ctx, String(v), cx + Math.cos(a) * (r - 32), cy + Math.sin(a) * (r - 32), 11, PALETTE.muted, 'center', 700);
  }
  const needleA = startA + sweep * Math.min(1, kmh / maxKmh);
  ctx.strokeStyle = '#ff5a4e';
  ctx.lineWidth = 3.5;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(needleA) * (r - 24), cy + Math.sin(needleA) * (r - 24));
  ctx.stroke();
  text(ctx, String(kmh), cx, cy + 26, 40, PALETTE.text, 'center', 800);
  text(ctx, 'KM/H', cx, cy + 52, 13, PALETTE.muted, 'center', 800);
  // Turbo meter under the dial.
  const bw = 176;
  const bx = cx - bw / 2;
  const by = cy + r + 18;
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, 13, 6);
  ctx.fill();
  const full = car.turbo > 97;
  ctx.fillStyle = car.boosting ? '#ffd23f' : full && Math.floor(world.time * 5) % 2 === 0 ? '#ffd23f' : world.track.def.accent;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw * (car.turbo / 100), 13, 6);
  ctx.fill();
  text(ctx, car.boosting ? 'TURBO!' : 'TURBO  SHIFT', cx, by + 24, 12, PALETTE.muted, 'center', 800);
}

function drawHud(ctx, world) {
  const car = playerCar(world);
  const accent = world.track.def.accent;
  // Lap and position, top left.
  panel(ctx, 18, 16, 252, 118, 12);
  text(ctx, 'LAP', 34, 38, 15, PALETTE.muted, 'left', 800);
  text(ctx, `${Math.min(car.lap, RACE.laps)} / ${RACE.laps}`, 34, 68, 36, PALETTE.text, 'left', 800);
  text(ctx, 'POS', 150, 38, 15, PALETTE.muted, 'left', 800);
  text(ctx, `${car.position} / ${RACE.fieldSize}`, 150, 68, 36, accent, 'left', 800);
  text(ctx, `TIME  ${formatTime(world.raceTime)}`, 34, 100, 16, PALETTE.text, 'left', 700);
  text(ctx, `BEST  ${formatTime(car.bestLap)}`, 34, 122, 16, PALETTE.muted, 'left', 700);

  // Timing tower, top right.
  const tw = 232;
  const tx = W - tw - 18;
  panel(ctx, tx, 16, tw, 30 + RACE.fieldSize * 24, 12);
  text(ctx, 'STANDINGS', tx + 14, 32, 13, PALETTE.muted, 'left', 800);
  world.order.forEach((entry, i) => {
    const y = 58 + i * 24;
    if (entry.isPlayer) {
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.roundRect(tx + 6, y - 11, tw - 12, 22, 6);
      ctx.fill();
    }
    ctx.fillStyle = entry.paint.color;
    ctx.fillRect(tx + 12, y - 6, 10, 12);
    text(ctx, `${entry.position}  ${entry.name}`, tx + 30, y, 15, entry.isPlayer ? accent : PALETTE.text, 'left', 800);
    text(ctx, gapText(world, entry), tx + tw - 12, y, 14, PALETTE.muted, 'right', 700);
  });

  // Race progress ribbon, top centre.
  const pw = 420;
  const px = W / 2 - pw / 2;
  ctx.fillStyle = 'rgba(16,19,26,0.7)';
  ctx.beginPath();
  ctx.roundRect(px, 16, pw, 16, 8);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(W / 2 - 74, 36, 148, 20, 8);
  ctx.fill();
  const total = world.track.length * RACE.laps;
  for (const entry of world.cars) {
    const frac = Math.max(0, Math.min(1, entry.progress / total));
    const x = px + 8 + frac * (pw - 16);
    ctx.fillStyle = entry.isPlayer ? '#ffffff' : entry.paint.color;
    ctx.beginPath();
    ctx.arc(x, 24, entry.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }
  text(ctx, 'RACE PROGRESS', W / 2, 46, 11, PALETTE.muted, 'center', 800);

  // Centre message.
  if (world.messageTimer > 0 && world.phase !== PHASE_GRID) {
    ctx.font = font(44, 800);
    const w = ctx.measureText(world.message).width + 56;
    panel(ctx, W / 2 - w / 2, 86, w, 62, 14);
    text(ctx, world.message, W / 2, 118, 44, accent, 'center', 800);
  }

  // Countdown lights.
  if (world.phase === PHASE_GRID) {
    panel(ctx, W / 2 - 150, 92, 300, 116, 16);
    text(ctx, 'GET READY', W / 2, 118, 20, PALETTE.muted, 'center', 800);
    for (let i = 0; i < 3; i += 1) {
      const lit = world.lights > i;
      ctx.fillStyle = lit ? '#ff2e22' : 'rgba(255,255,255,0.14)';
      if (lit) {
        ctx.shadowColor = '#ff2e22';
        ctx.shadowBlur = 16;
      }
      ctx.beginPath();
      ctx.arc(W / 2 - 64 + i * 64, 162, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    }
    text(ctx, 'Hold W to rev — green means GO', W / 2, 196, 14, PALETTE.muted, 'center', 700);
  }

  // Driving feedback, bottom centre.
  if (car.wrongWay) {
    if (Math.floor(world.time * 3) % 2 === 0) {
      panel(ctx, W / 2 - 130, H - 92, 260, 46, 12);
      text(ctx, 'WRONG WAY!', W / 2, H - 68, 26, PALETTE.bad, 'center', 800);
    }
  } else if (car.drifting) {
    panel(ctx, W / 2 - 130, H - 92, 260, 46, 12);
    text(ctx, `DRIFT +TURBO  ${car.driftTime.toFixed(1)}s`, W / 2, H - 68, 22, '#ffd23f', 'center', 800);
  } else if (car.offroad && world.phase !== PHASE_GRID) {
    panel(ctx, W / 2 - 110, H - 92, 220, 46, 12);
    text(ctx, 'OFF TRACK', W / 2, H - 68, 22, PALETTE.warn, 'center', 800);
  } else if (world.phase !== PHASE_GRID && !car.finished) {
    const speed = forwardSpeed(car);
    const corner = cornerSpeedAhead(world.track, car.s, 420);
    const brakingDistance = (speed * speed) / (2 * 430) + 110;
    if (speed > corner.limit + 45 && corner.at < brakingDistance) {
      panel(ctx, W / 2 - 90, H - 92, 180, 46, 12);
      text(ctx, 'BRAKE ▼', W / 2, H - 68, 24, PALETTE.warn, 'center', 800);
    }
  }

  drawMinimap(ctx, world);
  drawSpeedometer(ctx, world);
}

export function cameraFor(world) {
  if (world.cameraOverride) return world.cameraOverride;
  const car = playerCar(world);
  if (world.phase === PHASE_GRID) {
    const mid = pointAt(world.track, world.track.length - 100, 0);
    return { x: mid.x, y: mid.y, zoom: 0.56 };
  }
  const speed = speedOf(car);
  const ratio = Math.min(1, speed / car.spec.topSpeed);
  const zoom = 0.98 - ratio * 0.2;
  const look = 0.32;
  let x = car.x + car.vx * look;
  let y = car.y + car.vy * look;
  if (world.shake > 0) {
    x += (Math.sin(world.time * 71) * 7) * world.shake;
    y += (Math.cos(world.time * 83) * 7) * world.shake;
  }
  return { x, y, zoom };
}

/** Track outline path inside a box, for menu cards and results. */
function trackOutline(ctx, track, box) {
  const { bounds } = track;
  const scale = Math.min(box.w / (bounds.maxX - bounds.minX), box.h / (bounds.maxY - bounds.minY));
  const cx = box.x + box.w / 2 - ((bounds.minX + bounds.maxX) / 2) * scale;
  const cy = box.y + box.h / 2 - ((bounds.minY + bounds.maxY) / 2) * scale;
  ctx.beginPath();
  track.samples.forEach((sm, i) => {
    const x = sm.x * scale + cx;
    const y = sm.y * scale + cy;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
  return { scale, cx, cy };
}

export const MENU_LAYOUT = {
  trackCards: [
    { x: 60, y: 150, w: 360, h: 240 },
    { x: 440, y: 150, w: 360, h: 240 },
  ],
  carCards: [
    { x: 60, y: 440, w: 250, h: 210 },
    { x: 330, y: 440, w: 250, h: 210 },
    { x: 600, y: 440, w: 250, h: 210 },
  ],
  startButton: { x: 900, y: 560, w: 320, h: 76 },
};

export function menuHit(x, y) {
  const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  const t = MENU_LAYOUT.trackCards.findIndex(inside);
  if (t >= 0) return { type: 'track', index: t };
  const c = MENU_LAYOUT.carCards.findIndex(inside);
  if (c >= 0) return { type: 'car', index: c };
  if (inside(MENU_LAYOUT.startButton)) return { type: 'start', index: 0 };
  return null;
}

export const RESULTS_LAYOUT = {
  againButton: { x: W / 2 - 330, y: 596, w: 300, h: 58 },
  menuButton: { x: W / 2 + 30, y: 596, w: 300, h: 58 },
};

export function resultsHit(x, y) {
  const inside = (r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  if (inside(RESULTS_LAYOUT.againButton)) return 'again';
  if (inside(RESULTS_LAYOUT.menuButton)) return 'menu';
  return null;
}

function statBar(ctx, x, y, w, label, value, color) {
  text(ctx, label, x, y, 12, PALETTE.muted, 'left', 800);
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.roundRect(x + 62, y - 6, w, 11, 5);
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 62, y - 6, w * value, 11, 5);
  ctx.fill();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const layers = new Map();

  function layerFor(track) {
    if (!layers.has(track.def.id)) layers.set(track.def.id, paintTrackLayer(track));
    return layers.get(track.def.id);
  }

  function drawRace(world, options) {
    const cam = cameraFor(world);
    const { layer, ox, oy } = layerFor(world.track);
    ctx.fillStyle = world.track.def.grassDark;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.scale(cam.zoom, cam.zoom);
    ctx.translate(-cam.x, -cam.y);
    ctx.drawImage(layer, ox, oy);
    ctx.restore();
    drawSkids(ctx, world, cam);
    drawParticles(ctx, world, cam);
    drawCars(ctx, world, cam);
    drawGantry(ctx, world, cam);
    drawSpeedLines(ctx, world);
    drawHud(ctx, world);
    if (options?.paused) {
      ctx.fillStyle = 'rgba(10,12,16,0.62)';
      ctx.fillRect(0, 0, W, H);
      panel(ctx, W / 2 - 260, H / 2 - 170, 520, 340, 18);
      text(ctx, 'PAUSED', W / 2, H / 2 - 118, 46, PALETTE.text, 'center', 800);
      const lines = [
        'W / ↑  accelerate      S / ↓  brake & reverse',
        'A D / ← →  steer        SPACE  handbrake drift',
        'SHIFT  turbo            R  reset to track',
        'Hold mouse  steer to pointer     M  mute',
        '',
        'P or ESC to resume',
      ];
      lines.forEach((line, i) => text(ctx, line, W / 2, H / 2 - 56 + i * 34, 19, PALETTE.muted, 'center', 700));
    }
  }

  function drawMenu(menu, menuTracks) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1a2233');
    grad.addColorStop(0.55, '#232c40');
    grad.addColorStop(1, '#3a2c33');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    // Volcano silhouette on the horizon.
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.moveTo(860, 150);
    ctx.lineTo(1030, 30);
    ctx.lineTo(1200, 150);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.ellipse(1030, 36, 26, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    text(ctx, 'EMBER PEAK GP', 60, 62, 56, '#ff7a29', 'left', 800);
    text(ctx, 'Three laps. Six cars. One live volcano. Pick your circuit and your ride.', 62, 104, 20, PALETTE.muted, 'left', 700);

    MENU_LAYOUT.trackCards.forEach((card, i) => {
      const def = TRACKS[i];
      const selected = menu.trackIndex === i;
      panel(ctx, card.x, card.y, card.w, card.h, 16);
      if (selected) {
        ctx.strokeStyle = def.accent;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(card.x, card.y, card.w, card.h, 16);
        ctx.stroke();
      }
      text(ctx, def.name, card.x + 18, card.y + 28, 21, selected ? def.accent : PALETTE.text, 'left', 800);
      const track = menuTracks[i];
      trackOutline(ctx, track, { x: card.x + 20, y: card.y + 48, w: card.w - 40, h: 128 });
      ctx.strokeStyle = selected ? def.accent : 'rgba(244,246,248,0.75)';
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.stroke();
      text(ctx, def.tagline, card.x + 18, card.y + card.h - 34, 14, PALETTE.muted, 'left', 700);
      text(ctx, `${(track.length / 1000).toFixed(1)} km · ${RACE.laps} laps · ${RACE.fieldSize} cars`, card.x + 18, card.y + card.h - 12, 13, PALETTE.muted, 'left', 700);
    });

    MENU_LAYOUT.carCards.forEach((card, i) => {
      const car = CARS[i];
      const selected = menu.carIndex === i;
      panel(ctx, card.x, card.y, card.w, card.h, 16);
      if (selected) {
        ctx.strokeStyle = car.color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.roundRect(card.x, card.y, card.w, card.h, 16);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(card.x + card.w / 2, card.y + 52);
      ctx.scale(2.1, 2.1);
      drawCarBody(ctx, { paint: { color: car.color, accent: car.accent, body: car.body }, steerVisual: 0, braking: false }, i + 1);
      ctx.restore();
      text(ctx, car.name, card.x + card.w / 2, card.y + 102, 19, selected ? car.color : PALETTE.text, 'center', 800);
      statBar(ctx, card.x + 18, card.y + 128, 130, 'SPEED', car.bars.speed, car.color);
      statBar(ctx, card.x + 18, card.y + 148, 130, 'GRIP', car.bars.grip, car.color);
      statBar(ctx, card.x + 18, card.y + 168, 130, 'ACCEL', car.bars.accel, car.color);
      text(ctx, car.blurb, card.x + card.w / 2, card.y + card.h - 14, 11.5, PALETTE.muted, 'center', 700);
    });

    // Controls card, right side.
    panel(ctx, 900, 150, 320, 240, 16);
    text(ctx, 'HOW TO DRIVE', 920, 178, 18, PALETTE.text, 'left', 800);
    const controls = [
      ['W / ↑', 'Accelerate'],
      ['S / ↓', 'Brake · reverse'],
      ['A D / ← →', 'Steer'],
      ['SPACE', 'Handbrake drift'],
      ['SHIFT', 'Turbo (drift to charge)'],
      ['MOUSE', 'Hold to steer · click menus'],
      ['R', 'Reset to track'],
      ['P · M', 'Pause · mute'],
    ];
    controls.forEach(([key, what], i) => {
      text(ctx, key, 920, 208 + i * 22, 14, '#ffd23f', 'left', 800);
      text(ctx, what, 1032, 208 + i * 22, 14, PALETTE.muted, 'left', 700);
    });
    text(ctx, 'Brake early for the hairpin.', 920, 208 + controls.length * 22 + 8, 14, PALETTE.muted, 'left', 700);
    text(ctx, 'Drift to charge turbo.', 920, 208 + controls.length * 22 + 30, 14, PALETTE.muted, 'left', 700);

    if (menu.best) text(ctx, `Best lap here: ${formatTime(menu.best)}`, 900, 430, 16, PALETTE.muted, 'left', 700);
    text(ctx, '← → pick car · ↑ ↓ pick circuit · ENTER start', 900, 462, 14, PALETTE.muted, 'left', 700);

    const btn = MENU_LAYOUT.startButton;
    ctx.fillStyle = '#ff7a29';
    ctx.beginPath();
    ctx.roundRect(btn.x, btn.y, btn.w, btn.h, 16);
    ctx.fill();
    text(ctx, 'START RACE', btn.x + btn.w / 2, btn.y + btn.h / 2, 30, '#14161c', 'center', 800);
  }

  function drawResults(world) {
    drawRace(world, {});
    ctx.fillStyle = 'rgba(10,12,16,0.55)';
    ctx.fillRect(0, 0, W, H);
    const car = playerCar(world);
    const px = W / 2 - 380;
    panel(ctx, px, 64, 760, 500, 20);
    text(ctx, 'RACE RESULTS', W / 2, 104, 40, PALETTE.text, 'center', 800);
    text(ctx, `${world.track.def.name} · ${RACE.laps} laps`, W / 2, 140, 17, PALETTE.muted, 'center', 700);
    if (car.position === 1) text(ctx, '★ CHAMPION! ★', W / 2, 172, 26, '#ffd23f', 'center', 800);
    else text(ctx, `You finished P${car.position} of ${RACE.fieldSize}`, W / 2, 172, 22, world.track.def.accent, 'center', 800);

    const cols = { pos: px + 36, name: px + 92, carName: px + 250, time: px + 470, best: px + 610 };
    text(ctx, 'POS', cols.pos, 206, 13, PALETTE.muted, 'left', 800);
    text(ctx, 'DRIVER', cols.name, 206, 13, PALETTE.muted, 'left', 800);
    text(ctx, 'CAR', cols.carName, 206, 13, PALETTE.muted, 'left', 800);
    text(ctx, 'TIME', cols.time, 206, 13, PALETTE.muted, 'left', 800);
    text(ctx, 'BEST LAP', cols.best, 206, 13, PALETTE.muted, 'left', 800);
    world.order.forEach((entry, i) => {
      const y = 238 + i * 44;
      if (entry.isPlayer) {
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.beginPath();
        ctx.roundRect(px + 16, y - 19, 728, 38, 8);
        ctx.fill();
      }
      text(ctx, String(entry.position), cols.pos, y, 22, entry.isPlayer ? world.track.def.accent : PALETTE.text, 'left', 800);
      ctx.fillStyle = entry.paint.color;
      ctx.fillRect(cols.name, y - 8, 16, 16);
      text(ctx, entry.name, cols.name + 24, y, 19, PALETTE.text, 'left', 800);
      text(ctx, entry.spec.name, cols.carName, y, 15, PALETTE.muted, 'left', 700);
      text(ctx, entry.finished ? formatTime(entry.finishTime) : gapText(world, entry), cols.time, y, 17, PALETTE.text, 'left', 700);
      text(ctx, formatTime(entry.bestLap), cols.best, y, 17, PALETTE.muted, 'left', 700);
    });
    text(ctx, `Your laps: best ${formatTime(car.bestLap)} · last ${formatTime(car.lastLap)}`, W / 2, 238 + RACE.fieldSize * 44 + 16, 16, PALETTE.muted, 'center', 700);

    const again = RESULTS_LAYOUT.againButton;
    ctx.fillStyle = '#ff7a29';
    ctx.beginPath();
    ctx.roundRect(again.x, again.y, again.w, again.h, 14);
    ctx.fill();
    text(ctx, 'RACE AGAIN', again.x + again.w / 2, again.y + again.h / 2, 22, '#14161c', 'center', 800);
    const menuBtn = RESULTS_LAYOUT.menuButton;
    panel(ctx, menuBtn.x, menuBtn.y, menuBtn.w, menuBtn.h, 14);
    text(ctx, 'CHANGE CAR / TRACK', menuBtn.x + menuBtn.w / 2, menuBtn.y + menuBtn.h / 2, 20, PALETTE.text, 'center', 800);
  }

  return {
    drawRace,
    drawMenu,
    drawResults,
    /** Prebuild a track layer so the first race frame never hitches. */
    warm(track) {
      layerFor(track);
    },
    get phaseResults() {
      return PHASE_RESULTS;
    },
  };
}
