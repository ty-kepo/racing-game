// Keyboard and mouse. Held keys steer and drive; one-shot presses (start,
// pause, reset, mute) queue as flags the shell takes once. Holding the
// mouse button during a race steers the car toward the pointer, so the
// game plays with either hand on either device.

import { VIEW } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESET = 4;
export const ACTION_MUTE = 8;
export const ACTION_LEFT = 16;
export const ACTION_RIGHT = 32;
export const ACTION_UP = 64;
export const ACTION_DOWN = 128;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const HANDBRAKE = new Set(['Space']);
const TURBO = new Set(['ShiftLeft', 'ShiftRight', 'KeyX']);
const CONFIRM = new Set(['Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESET = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(canvas) {
  const held = { left: false, right: false, up: false, down: false, handbrake: false, turbo: false };
  let actions = 0;
  const pointer = { x: VIEW.width / 2, y: VIEW.height / 2, down: false, clicked: false };

  function toLogical(event) {
    const rect = canvas.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * VIEW.width;
    pointer.y = ((event.clientY - rect.top) / rect.height) * VIEW.height;
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) { held.left = true; if (!event.repeat) actions |= ACTION_LEFT; }
    else if (RIGHT.has(event.code)) { held.right = true; if (!event.repeat) actions |= ACTION_RIGHT; }
    else if (UP.has(event.code)) { held.up = true; if (!event.repeat) actions |= ACTION_UP; }
    else if (DOWN.has(event.code)) { held.down = true; if (!event.repeat) actions |= ACTION_DOWN; }
    else if (HANDBRAKE.has(event.code)) held.handbrake = true;
    else if (TURBO.has(event.code)) held.turbo = true;
    else if (CONFIRM.has(event.code)) { if (!event.repeat) actions |= ACTION_CONFIRM; }
    else if (PAUSE.has(event.code)) { if (!event.repeat) actions |= ACTION_PAUSE; }
    else if (RESET.has(event.code)) { if (!event.repeat) actions |= ACTION_RESET; }
    else if (MUTE.has(event.code)) { if (!event.repeat) actions |= ACTION_MUTE; }
    else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
    else if (HANDBRAKE.has(event.code)) held.handbrake = false;
    else if (TURBO.has(event.code)) held.turbo = false;
  });
  window.addEventListener('blur', () => {
    held.left = held.right = held.up = held.down = held.handbrake = held.turbo = false;
    pointer.down = false;
  });
  canvas.addEventListener('pointermove', toLogical);
  canvas.addEventListener('pointerdown', (event) => {
    toLogical(event);
    pointer.down = true;
    pointer.clicked = true;
  });
  window.addEventListener('pointerup', () => {
    pointer.down = false;
  });

  return {
    pointer,
    /** Driving input for one step. `carAngle` lets the mouse steer by aim. */
    drive(carAngle, carScreenX, carScreenY) {
      let steer = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      if (pointer.down && steer === 0) {
        const want = Math.atan2(pointer.y - carScreenY, pointer.x - carScreenX);
        let diff = (want - carAngle) % (Math.PI * 2);
        if (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < -Math.PI) diff += Math.PI * 2;
        steer = Math.max(-1, Math.min(1, diff * 2.2));
      }
      return {
        steer,
        throttle: held.up ? 1 : 0,
        brake: held.down ? 1 : 0,
        handbrake: held.handbrake,
        turbo: held.turbo,
      };
    },
    /** One-shot presses since the last call. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** True once per click, with the logical pointer position. */
    takeClick() {
      if (!pointer.clicked) return null;
      pointer.clicked = false;
      return { x: pointer.x, y: pointer.y };
    },
    /** Any driving key held (used to rev on the grid). */
    anyDrive() {
      return held.up || held.down || held.handbrake;
    },
  };
}
