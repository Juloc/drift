// The controller of the Sakura pass (the browser's Gamepad API, standard layout), as pure functions: a pad object in, numbers and names out. No page
// here, so it is tested in node with made-up pads (pad.test.mjs). The page side (asking the browser every frame, the toast, the menus, the rumble) is
// padui.js; the mapping table for people is LAYOUT below (the "Controls" page of the settings shows it) and docs/PLAN-SAKURA.md.
import { steerOf } from '../sim/gamepad.js';

// the buttons of the standard layout, by their number
export const B = { a: 0, b: 1, x: 2, y: 3, l1: 4, r1: 5, l2: 6, r2: 7, back: 8, start: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 };

export const FEEL = {
  dead: 0.08, // of the left stick's way, rescaled so that its edge is 0: a resting stick does not steer
  curve: 1.4, // a gentle curve: half the stick is about 40 % of the lock, the end is all of it
  pedal: 0.05, // a trigger that rests a little pressed is not a pedal
  look: 0.18, // dead zone of the right stick (the camera), as a circle
  press: 0.5, // from here a button or trigger counts as pressed
  menu: 0.55, // the left stick moves through a menu from here
  first: 0.36, // a direction held in a menu: seconds until it repeats ...
  again: 0.13 // ... and between the repeats
};

const clamp = (v, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
const value = (b) => (b == null ? 0 : typeof b === 'number' ? b : (b.value ?? (b.pressed ? 1 : 0)) || (b.pressed ? 1 : 0));
const held = (pad, name) => value(pad?.buttons?.[B[name]]) > FEEL.press;

/** The left stick as the wanted steering, -1 to 1: the stick's place IS the steering (no ramp as on the keys). */
export const steering = (x) => steerOf(Number.isFinite(x) ? x : 0, { deadzone: FEEL.dead, curve: FEEL.curve }) || 0;

/** A trigger as a pedal, 0 to 1, analogue. */
export const pedal = (v) => (v <= FEEL.pedal ? 0 : clamp((v - FEEL.pedal) / (1 - FEEL.pedal)));

/** The right stick as the camera's turn, each -1 to 1, with a round dead zone. */
export function look(x = 0, y = 0) {
  const far = Math.hypot(x, y);
  if (!(far > FEEL.look)) return [0, 0];
  const k = clamp((far - FEEL.look) / (1 - FEEL.look)) / far;
  return [x * k, y * k];
}

/**
 * What a pad asks of the car right now.
 * @param {{axes?: readonly number[], buttons?: readonly ({value?: number, pressed?: boolean}|number)[]}|null} pad
 * @returns {{steer: number, gas: number, brake: number, hand: number, clutch: number, lookX: number, lookY: number, used: boolean}}
 */
export function drive(pad) {
  if (!pad) return { steer: 0, gas: 0, brake: 0, hand: 0, clutch: 0, lookX: 0, lookY: 0, used: false };
  const steer = steering(pad.axes?.[0]),
    gas = pedal(value(pad.buttons?.[B.r2])),
    brake = pedal(value(pad.buttons?.[B.l2])),
    hand = held(pad, 'a') ? 1 : 0,
    clutch = held(pad, 'b') ? 1 : 0,
    [lookX, lookY] = look(pad.axes?.[2], pad.axes?.[3]);
  const used = steer !== 0 || gas > 0 || brake > 0 || lookX !== 0 || lookY !== 0 || (pad.buttons ?? []).some((b) => value(b) > FEEL.press);
  return { steer, gas, brake, hand, clutch, lookX, lookY, used };
}

/** Which buttons went down since the last call: their names, once per press. */
export class Edges {
  constructor() {
    this.down = new Set();
  }
  update(pad) {
    const fired = [];
    if (!pad) {
      this.down.clear();
      return fired;
    }
    for (const name of Object.keys(B)) {
      if (!held(pad, name)) this.down.delete(name);
      else if (!this.down.has(name)) {
        this.down.add(name);
        fired.push(name);
      }
    }
    return fired;
  }
}

/** Where a pad points in a menu: x and y, each -1, 0 or 1. The d-pad first, else the left stick (its stronger axis only). */
export function heading(pad) {
  if (!pad) return { x: 0, y: 0 };
  const x = (held(pad, 'right') ? 1 : 0) - (held(pad, 'left') ? 1 : 0),
    y = (held(pad, 'down') ? 1 : 0) - (held(pad, 'up') ? 1 : 0);
  if (x || y) return { x, y };
  const sx = pad.axes?.[0] ?? 0,
    sy = pad.axes?.[1] ?? 0;
  if (Math.max(Math.abs(sx), Math.abs(sy)) < FEEL.menu) return { x: 0, y: 0 };
  return Math.abs(sx) > Math.abs(sy) ? { x: Math.sign(sx), y: 0 } : { x: 0, y: Math.sign(sy) };
}

/** A direction held in a menu: one step at once, then, after a pause, step after step. update() answers -1, 0 or 1: the step to take now. */
export class Repeat {
  constructor(first = FEEL.first, again = FEEL.again) {
    Object.assign(this, { first, again, dir: 0, wait: 0 });
  }
  update(dir, dt) {
    if (dir !== this.dir) {
      this.dir = dir;
      this.wait = this.first;
      return dir;
    }
    if (!dir) return 0;
    this.wait -= dt;
    if (this.wait > 0) return 0;
    this.wait += this.again;
    if (this.wait <= 0) this.wait = this.again; // a long frame is one step, not a burst
    return dir;
  }
}

/** Which signs the buttons carry: 'ps' (cross, circle, square, triangle) or 'xbox' (A, B, X, Y; also every unknown pad). */
export function family(id = '') {
  return /054c|dualsense|dualshock|playstation|ps[345]|wireless controller/i.test(id) ? 'ps' : 'xbox';
}

/**
 * Who uses which pad. `indices` are the connected pads, `last` the one used last.
 * One player: the pad used last (else the first). Two players: with two pads the first two in order; with one pad the first player has the keyboard
 * and the second the pad. The answer has the pad of player 1 and of player 2 (null: none).
 */
export function seats(indices, two = false, last = -1) {
  const pads = [...indices].sort((a, b) => a - b);
  if (!two) return [pads.includes(last) ? last : (pads[0] ?? null), null];
  return pads.length >= 2 ? [pads[0], pads[1]] : [null, pads[0] ?? null];
}

/**
 * The rumble a car gives: gentle on the light motor while the rear slides, one short push on the heavy motor at a hit.
 * car: { v, skidding (how fast the rear slides, m/s), impact (seconds left of a hit) }, before: car.impact at the last call.
 * @returns {{weak: number, strong: number}} both 0 to 1; strong > 0 only in the moment of a hit
 */
export function rumble(car, before = 0) {
  if (!car) return { weak: 0, strong: 0 };
  const slide = clamp(((car.skidding ?? 0) - 2.5) / 12) * clamp((car.v ?? 0) / 8),
    hit = (car.impact ?? 0) > before + 0.2;
  return { weak: slide > 0 ? 0.05 + 0.25 * slide : 0, strong: hit ? clamp(0.3 + (car.v ?? 0) * 0.012, 0, 0.65) : 0 };
}

// What the buttons do while driving that the keyboard does with a key: the pad presses that key, so both do exactly the same.
// The shoulder buttons shift only while the gearbox is manual (the triangle switches it).
export const KEYS = { start: 'Escape', y: 'KeyG', x: 'KeyF', r3: 'KeyC', r1: 'KeyE', l1: 'KeyQ' };
export const MANUAL_ONLY = ['r1', 'l1'];

// The layout for people: the signs (names of glyphs, see pad.css), what they do in German and English, and the keyboard's key for the same.
export const LAYOUT = [
  { pad: ['ls'], de: 'Lenken', en: 'Steer', keys: ['A / D', 'A / D'] },
  { pad: ['r2'], de: 'Gas', en: 'Throttle', keys: ['W', 'W'] },
  { pad: ['l2'], de: 'Bremse, im Stand rückwärts', en: 'Brake, reverse when stopped', keys: ['S', 'S'] },
  { pad: ['a'], de: 'Handbremse', en: 'Handbrake', keys: ['Leertaste', 'Space'] },
  { pad: ['b'], de: 'Kupplung', en: 'Clutch', keys: ['Umschalt', 'Shift'] },
  { pad: ['y'], de: 'Automatik oder manuell', en: 'Automatic or manual', keys: ['G', 'G'] },
  { pad: ['l1', 'r1'], de: 'Gang runter, hoch (manuell)', en: 'Gear down, up (manual)', keys: ['Q / E', 'Q / E'] },
  { pad: ['rs'], de: 'Kamera drehen', en: 'Turn the camera', keys: ['Maus ziehen', 'Drag the mouse'] },
  { pad: ['r3'], de: 'Kamera zurück', en: 'Reset the camera', keys: ['C', 'C'] },
  { pad: ['x'], de: 'Zurück auf die Straße', en: 'Back onto the road', keys: ['F', 'F'] },
  { pad: ['start'], de: 'Pause', en: 'Pause', keys: ['P / Esc', 'P / Esc'] },
  { pad: ['dpad'], de: 'Am Start: Auto wählen', en: 'At the start: choose the car', keys: ['1 – 0', '1 – 0'] },
  { pad: ['dpad', 'ls'], de: 'Menü: wählen', en: 'Menus: choose', keys: ['↑ ↓', '↑ ↓'] },
  { pad: ['a'], de: 'Menü: bestätigen', en: 'Menus: confirm', keys: ['Enter', 'Enter'] },
  { pad: ['b'], de: 'Menü: zurück', en: 'Menus: back', keys: ['Esc', 'Esc'] }
];
