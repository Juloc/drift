// The page side of the controller (pad.js has the mapping as pure functions): asks the browser for its pads every frame, notices one coming or going
// (a small glass toast), remembers which device was used last (keyboard, touch or pad: the hints at the bottom and in the menu follow it, pad.css),
// moves through every menu with the d-pad or the left stick, and gives the car its numbers and its rumble. #game also carries data-state (the pass's
// state), so the pause panel can show the pad's buttons instead of the keys while a pad is in use.
//
// While driving, a button that does what a key does presses that key (KEYS in pad.js), so pad and keyboard can never do different things; only what a
// key cannot say goes through hooks: the analogue stick and triggers (drive(), called by race.js once per physics step) and the camera stick.
//
// race.js calls pads.join(hooks) once:
//   de          true for German
//   state()     the pass's state ('intro', 'race', 'pause', 'end', 'garage')
//   manual()    true while the gearbox is manual (the shoulder buttons shift only then)
//   car()       the player's car (for the rumble: v, skidding, impact)
//   turn(a, b)  turns the camera round the car by a (sideways) and b (up and down)
//   pause()     pauses a running race (a pad that goes away pauses)
import { drive, Edges, Repeat, heading, family, seats, rumble, KEYS, MANUAL_ONLY, LAYOUT } from '../sim/pad.js';

const $ = (id) => document.getElementById(id);
const game = $('game');
const TEXT = {
  on: ['Controller verbunden', 'Controller connected'],
  off: ['Controller getrennt', 'Controller disconnected'],
  odd: ['Controller nicht erkannt (kein Standard-Layout)', 'Controller not recognised (no standard layout)'],
  player: ['Spieler', 'Player'],
  steer: ['Lenken', 'Steer'],
  gas: ['Gas', 'Throttle'],
  brake: ['Bremse', 'Brake'],
  drift: ['Drift', 'Drift'],
  camera: ['Kamera', 'Camera'],
  car: ['Auto', 'Car'],
  pause: ['Pause', 'Pause']
};

const own = new WeakSet(), // the key events this file makes itself
  known = new Map(), // the pads in use, by their index: { pad, now, pressed, mx, my, family, ... }
  strangers = new Set(), // pads without the standard layout, told once
  watchers = new Set();
let hooks = null,
  de = true,
  order = [], // the indices of the pads, lowest first
  last = -1, // the pad used last
  two = false, // two players: the seats are fixed (seats() in pad.js)
  then = 0,
  toast = null,
  toastTimer = 0,
  padhint = null,
  revving = false,
  shown = null,
  rumbling = true;
try {
  rumbling = localStorage.getItem('sakura.rumble') !== '0';
} catch {}
const t = (key) => TEXT[key][de ? 0 : 1];
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};
/** The sign of a button, stick or trigger: an empty element that pad.css draws ('a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'ls', 'rs', 'r3', 'dpad', 'start', 'pad'). */
const glyph = (name) => el('i', { class: 'pg', 'data-b': name, 'aria-hidden': 'true' });

// ---- which device was used last: #game carries data-input ('keys', 'touch' or 'pad') and data-pad ('ps' or 'xbox'); pad.css shows the fitting hints
let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
game.dataset.input = device;
function use(kind, signs) {
  if (signs && game.dataset.pad !== signs) game.dataset.pad = signs;
  if (kind === device) return;
  device = kind;
  game.dataset.input = kind;
  if (kind !== 'pad') for (const old of document.querySelectorAll('.pad-on')) old.classList.remove('pad-on');
}
// first in line (capture, and set up when this file loads), so the menu's own key handler cannot hide a key from it
window.addEventListener('keydown', (e) => own.has(e) || use('keys'), true);
window.addEventListener('pointerdown', (e) => use(e.pointerType === 'touch' ? 'touch' : 'keys'), true);
document.addEventListener('focusout', (e) => e.target.classList?.remove('pad-on'));
// The keyboard's hint a second time, for a device with a touch screen and a keyboard: there the game writes the touch hint into #hint. It is copied
// here, when this file loads, so race.js translates the copy together with the page.
const hint = $('hint'),
  keyhint = hint.cloneNode(true);
keyhint.id = 'keyhint';
hint.after(keyhint);

function key(code, type = 'keydown') {
  const e = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
  own.add(e);
  document.body.dispatchEvent(e);
}
export const tap = (code) => {
  key(code);
  key(code, 'keyup');
};

function tell(text, k) {
  if (!toast) return;
  const seat = two && k ? seats(order, true).indexOf(k.index) : -1;
  toast.replaceChildren(glyph('pad'), text + (seat >= 0 ? ' · ' + t('player') + ' ' + (seat + 1) : ''));
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3000);
}

const seat = (n) => known.get(seats(order, two, last)[n]) ?? null;

// ---- menus: the main menu, the pause and finish panel, the garage. The focused entry is the chosen one, as with the keyboard.
function context() {
  const shop = $('shop'),
    overlay = $('overlay'),
    menu = $('menu');
  if (shop && !shop.hidden) return { root: shop, first: () => $('done') };
  if (overlay && overlay.style.display === 'grid') return { root: $('panel'), first: () => [$('resume'), $('restart')].find((n) => n?.getClientRects().length) };
  if (menu && !menu.hidden) return { root: menu };
  return null;
}
const entries = (root) =>
  [...root.querySelectorAll('button, a[href], input, select, summary')].filter(
    (n) => !n.disabled && n.getAttribute('aria-disabled') !== 'true' && n.getClientRects().length > 0
  );
function focus(n) {
  if (!n) return;
  for (const old of document.querySelectorAll('.pad-on')) old.classList.remove('pad-on');
  n.focus({ preventScroll: true });
  n.classList.add('pad-on');
  n.scrollIntoView?.({ block: 'nearest' });
}
// left and right on a slider or a list change its value; the game hears it as if it had been moved by hand
function adjust(n, step) {
  if (n.tagName === 'INPUT' && n.type === 'range') step > 0 ? n.stepUp() : n.stepDown();
  else if (n.tagName === 'SELECT') {
    const next = Math.max(0, Math.min(n.options.length - 1, n.selectedIndex + step));
    if (next === n.selectedIndex) return true;
    n.selectedIndex = next;
  } else return false;
  n.dispatchEvent(new Event('input', { bubbles: true }));
  n.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}
function navigate(ctx) {
  if (ctx.root !== shown) {
    shown = ctx.root;
    if (device === 'pad' && !entries(ctx.root).includes(document.activeElement)) focus(ctx.first?.() ?? entries(ctx.root)[0]);
  }
  for (const k of known.values()) {
    if (!(k.mx || k.my || k.pressed.length)) continue;
    if (k.pressed.includes('b') || k.pressed.includes('start')) {
      tap('Escape'); // the same way back as on the keyboard
      return;
    }
    const all = entries(ctx.root),
      at = all.indexOf(document.activeElement);
    if (at < 0) {
      focus(ctx.first?.() ?? all[0]); // the first touch shows where one is
      continue;
    }
    const n = all[at],
      step = k.my || (k.mx && !adjust(n, k.mx) ? k.mx : 0);
    if (step) focus(all[(at + step + all.length) % all.length]);
    if (k.pressed.includes('a')) {
      if (n.tagName === 'SUMMARY') n.parentElement.open = !n.parentElement.open;
      else if (n.tagName !== 'SELECT' && !(n.tagName === 'INPUT' && n.type === 'range')) n.click();
      return; // the click may have changed the screen
    }
  }
  // in the garage the right trigger revs the engine, as the key W does
  if (ctx.root.id === 'shop') rev([...known.values()].some((k) => k.now.gas > 0.3));
}
function rev(on) {
  if (on === revving) return;
  revving = on;
  key('KeyW', on ? 'keydown' : 'keyup');
}

// ---- driving: the first player's pad
function play(dt) {
  const k = seat(0);
  if (!k) return;
  const state = hooks.state();
  for (const name of k.pressed) {
    if (KEYS[name]) {
      if (!MANUAL_ONLY.includes(name) || hooks.manual()) tap(KEYS[name]);
    } else if (state === 'intro' && (name === 'left' || name === 'right')) document.querySelector(`#picker [data-step="${name === 'left' ? -1 : 1}"]`)?.click();
  }
  // at the start line the throttle or the handbrake starts the race, as a drive key does
  if (state === 'intro' && (k.pressed.includes('r2') || k.pressed.includes('a'))) tap('KeyW');
  if (k.now.lookX || k.now.lookY) hooks.turn(k.now.lookX * 2.6 * dt, k.now.lookY * 1.4 * dt);
  // with two players at one screen coop.js gives each seat the rumble of its own car
  if (state === 'race' && !two) buzz(0, hooks.car());
}

function buzz(n, car) {
  const k = seat(n),
    motor = k?.pad?.vibrationActuator;
  if (!k || !rumbling || !motor?.playEffect) return;
  const r = rumble(car, k.hit),
    now = performance.now();
  k.hit = car.impact;
  let effect = null;
  if (r.strong > 0) effect = { duration: 150, weakMagnitude: 0.2, strongMagnitude: r.strong };
  else if (r.weak > 0 && now >= k.quiet) effect = { duration: 110, weakMagnitude: r.weak, strongMagnitude: 0 };
  if (!effect) return;
  k.quiet = now + (r.strong > 0 ? 150 : 80);
  try {
    motor.playEffect('dual-rumble', { startDelay: 0, ...effect })?.catch?.(() => {});
  } catch {}
}

function tick(now) {
  requestAnimationFrame(tick);
  const dt = Math.min(0.1, Math.max(0, (now - then) / 1000));
  then = now;
  let list = [];
  try {
    list = [...(navigator.getGamepads?.() ?? [])].filter((p) => p && p.connected !== false);
  } catch {} // not allowed here (a frame without the permission): no pads
  const live = list.filter((p) => p.mapping === 'standard');
  let moved = false,
    gone = false;
  for (const p of list)
    if (p.mapping !== 'standard' && !strangers.has(p.index)) {
      strangers.add(p.index);
      tell(t('odd'));
    }
  for (const i of [...strangers]) if (!list.some((p) => p.index === i)) strangers.delete(i);
  for (const p of live)
    if (!known.has(p.index)) {
      known.set(p.index, { index: p.index, edges: new Edges(), rx: new Repeat(), ry: new Repeat(), family: family(p.id), hit: 0, quiet: 0 });
      moved = true;
    }
  for (const [i, k] of [...known])
    if (!live.some((p) => p.index === i)) {
      tell(t('off'), k);
      known.delete(i);
      moved = gone = true;
    }
  if (moved) {
    const before = order;
    order = [...known.keys()].sort((a, b) => a - b);
    for (const i of order) if (!before.includes(i)) tell(t('on'), known.get(i));
    if (gone && hooks.state() === 'race') hooks.pause();
    for (const fn of [...watchers]) fn();
  }
  for (const p of live) {
    const k = known.get(p.index),
      to = heading(p);
    k.pad = p;
    k.now = drive(p);
    k.pressed = k.edges.update(p);
    k.mx = k.rx.update(to.x, dt);
    k.my = k.ry.update(to.y, dt);
    if (k.now.used || to.x || to.y) {
      last = p.index;
      use('pad', k.family);
    }
  }
  if (!(pads.modal && pads.modal(dt))) {
    const ctx = context();
    if (!ctx || ctx.root.id !== 'shop') rev(false);
    if (ctx) navigate(ctx);
    else {
      shown = null;
      play(dt);
    }
  }
  for (const fn of [...pads.frames]) fn(dt);
  const state = hooks.state();
  if (game.dataset.state !== state) game.dataset.state = state;
  for (const n of [keyhint, padhint]) if (n.style.opacity !== hint.style.opacity) n.style.opacity = hint.style.opacity; // the game fades its hint at the start
}

export const pads = {
  join(h) {
    hooks = h;
    de = !!h.de;
    padhint = el('div', { id: 'padhint' });
    const part = (name, text) => [glyph(name), ' ' + t(text)];
    const parts = [part('ls', 'steer'), part('r2', 'gas'), part('l2', 'brake'), part('a', 'drift'), part('rs', 'camera'), part('dpad', 'car'), part('start', 'pause')];
    parts.forEach((p, i) => padhint.append(...(i ? [el('span', {}, '•')] : []), ...p));
    keyhint.after(padhint);
    toast = el('div', { id: 'padtoast', class: 'glass', role: 'status', hidden: '' });
    game.append(toast);
    // the pause panel's help for a pad: the driving part of the layout
    const help = el('div', { id: 'padhelp' });
    for (const row of LAYOUT.filter((r) => !/^(Menu|At the start)/.test(r.en))) help.append(el('span', {}, ...row.pad.map(glyph)), el('span', {}, row[de ? 'de' : 'en']));
    $('result')?.after(help);
    requestAnimationFrame(tick);
  },
  /** How many pads are connected. */
  count: () => order.length,
  /** The pad of a player (0 or 1), or null: { now: drive(), pressed: [names], mx, my (menu steps), family }. */
  seat,
  /** Two players (coop.js): the pads keep their seats instead of "the one used last". */
  two(on) {
    two = !!on;
  },
  /** The pad's wishes over the keyboard's in `c` (the car's control): the larger pedal wins, and a stick that is moved steers. */
  drive(c, n = 0) {
    const d = seat(n)?.now;
    if (!d) return c;
    c.gas = Math.max(c.gas, d.gas);
    c.brake = Math.max(c.brake, d.brake);
    c.hand = Math.max(c.hand, d.hand);
    c.clutch = Math.max(c.clutch || 0, d.clutch);
    if (d.steer !== 0) c.steer = d.steer;
    return c;
  },
  buzz,
  /** Reads or sets whether the pads rumble (kept on the device). */
  rumble(on) {
    if (on !== undefined) {
      rumbling = !!on;
      try {
        localStorage.setItem('sakura.rumble', rumbling ? '1' : '0');
      } catch {}
    }
    return rumbling;
  },
  device: () => device,
  /** fn() runs when a pad comes or goes; the answer takes the watcher away again. */
  watch(fn) {
    watchers.add(fn);
    return () => watchers.delete(fn);
  },
  frames: new Set(), // functions run every frame after the pads were read: fn(dt)
  modal: null, // a function that takes the pads for itself while it answers true (the start screen of two players)
  glyph,
  tell: (text) => tell(text),
  tap
};
