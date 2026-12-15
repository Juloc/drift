// Two players at one screen: the local multiplayer mode. Two cars in the same world with the pass's own physics and real
// contact, two pictures side by side (stacked when the window is taller than wide), each with its own chase camera and its own HUD.
//
// How it is built, so that nothing of the pass is written a second time:
// - The second player's car is one more entry of the pass's `enemies`, marked `human`: dynamics.js then gives it the player's physics instead of a
//   bot's, and race.js asks its `drive()` for the controls instead of the bot pilot. Smoke, tyre marks, contact, sound and the map's dots come along.
// - The course has this mode's own start, laps and lap title (a `site`, as the practice ground is one): both cars stand at the line,
//   each player picks a car and says "ready", a count, then the race (three laps or one sprint, the first player over the line wins) or a free drive without an end.
// - One renderer draws two viewports. Each picture is drawn by the pass's own camera, HUD and map code (hooks.view): for the second picture the
//   two cars trade places for the length of that call (hooks.seat in race.js, trade() in split.js), and the HUD's ids are looked up in the second
//   player's copy of the HUD (within() in world.js). The copy is the HUD's own markup, cloned.
// - Player 1 has the keyboard or the first pad, player 2 the next pad (seats() in pad.js).
//
// race.js calls duo.join(hooks) once (the block at its end names the hooks). The parts without a page are split.js (tested in node).
import { register, leave, current } from '../sim/modes.js';
import { pads } from '../ui/padui.js';
import { vehicle, names } from '../view/car/fleet.js';
import { rivalStyle } from '../sim/rivals.js';
import { cars, saved } from '../sim/cars.js';
import { scoreStep, newScore, chainEnded } from '../sim/score.js';
import { $, renderer, scene, camera, mod, clamp } from '../view/world.js';
import { share, missing, bigEnough, hudScale, lapStep, behind, placeOf, trade } from '../sim/split.js';
import { loadCourse, openCourse } from './course.js';
import { within } from '../view/world.js';
import { feature, on as step } from './registry.js';

const LAPS = 3,
  COUNT = 0.8; // seconds per number of the count before the start
const TEXT = {
  title: ['Lokaler Multiplayer', 'Local multiplayer'],
  card: ['Splitscreen · 3 Strecken · mit oder ohne Bots', 'Split screen · 3 tracks · optional bots'],
  pad: ['Controller für Spieler 2 anschließen', 'Connect a controller for player 2'],
  screen: ['Das Fenster ist dafür zu klein', 'The window is too small for this'],
  race: ['Rennen · 3 Runden', 'Race · 3 laps'],
  free: ['Freie Fahrt', 'Free drive'],
  rivals: ['Gegner', 'Rivals'],
  on: ['An', 'On'],
  off: ['Aus', 'Off'],
  player: ['Spieler', 'Player'],
  keyboard: ['Tastatur', 'Keyboard'],
  controller: ['Controller', 'Controller'],
  noPad: ['kein Controller', 'no controller'],
  ready: ['Bereit', 'Ready'],
  go: ['Los!', 'Go!'],
  wins: ['gewinnt!', 'wins!'],
  lap: ['Runde', 'Lap'],
  points: [' Drift-Punkte', ' drift points'],
  back: [' m zurück', ' m behind'],
  manual: ['Manuell', 'Manual'],
  car: ['Auto', 'Car'],
  mode: ['Modus', 'Mode'],
  leave: ['zurück', 'back'],
  failed: ['Modell konnte nicht geladen werden', 'Could not load model']
};

let course, h = null, // race.js's hooks
  on = false,
  told, // what was missing when the card was last written
  rule = 'race',
  rivals = false,
  phase = 'pick', // 'pick' (cars and "ready"), 'count', 'go' (driving), 'done'
  ready = [false, false],
  count = 0,
  shout = 0, // seconds the "Go!" stays
  fresh = false, // the start was set up anew: the pass's start smoke goes before the next picture
  viewing = 0, // the picture being drawn
  views = [],
  parked = [], // the bots, while they are not on the road
  one = { lap: 1, lapTime: 0 }, // the first player's laps
  model2 = saved('s13'),
  tickets = 0,
  wait = 0, // seconds the second player's message stays
  painted = '',
  dom = null;
try {
  model2 = saved(localStorage.getItem('sakura.car2'), model2);
} catch {}
// the second player's car, and what its picture needs (see hooks.seat in race.js)
const two = { i: 9, human: true, car: null, own: { assist: true, automatic: true } },
  q = { r: two, own: two.own, root: null, n: null };
two.drive = () => {
  const c = two.control;
  c.gas = c.brake = c.hand = c.clutch = c.steer = 0;
  return pads.drive(c, 1);
};
two.onHit = (msg) => {
  Object.assign(q.n, chainEnded(q.n));
  say2(h.words(msg), 0.9);
};

const t = (key) => TEXT[key][h.de ? 0 : 1],
  both = (key) => ({ de: TEXT[key][0], en: TEXT[key][1] }),
  game = $('game');
const el = (tag, props = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) n.setAttribute(k, v);
  n.append(...kids);
  return n;
};

// ---- the card in the main menu: it says what is missing
function announce() {
  const lack = missing(innerWidth, innerHeight, pads.count());
  if (lack === told) return;
  told = lack;
  register('duo', { title: both('title'), text: both(lack || 'card'), start, stop, available: () => !missing(innerWidth, innerHeight, pads.count()), order: 32 });
}

// ---- the second HUD and the start screen, built once
function build() {
  if (dom) return;
  const hud1 = $('hud'),
    hud2 = hud1.cloneNode(true);
  for (const id of ['technical', 'slow', 'garage', 'hint', 'keyhint', 'padhint']) hud2.querySelector('#' + id)?.remove();
  hud2.classList.remove('tech');
  const seat = el('div', { class: 'seat', hidden: '' }, $('shade').cloneNode(), $('light').cloneNode(), hud2);
  hud1.after(seat);
  const who = [],
    big = [];
  for (const [i, root] of [hud1, hud2].entries()) {
    who[i] = el('button', { class: 'duo-who glass', type: 'button' });
    who[i].onclick = () => setReady(i, !ready[i]);
    big[i] = el('div', { class: 'duo-big' });
    root.append(who[i], big[i]);
  }
  for (const b of hud2.querySelectorAll('#picker [data-step]')) b.onclick = () => pick(1, +b.dataset.step);
  const seg = (pairs, set) => {
    const box = el('div', { class: 'duo-seg' });
    for (const [value, text] of pairs) {
      const b = el('button', { type: 'button', 'data-value': value }, text);
      b.onclick = () => set(value);
      box.append(b);
    }
    return box;
  };
  const rules = seg([['race', t('race')], ['free', t('free')]], setRule),
    bots = seg([['0', t('off')], ['1', t('on')]], (v) => setRivals(v === '1')),
    g = pads.glyph,
    byKeys = el('p', { class: 'duo-keys' }, t('keyboard') + ': A / D ' + t('car') + ' · W / S ' + t('mode') + ' · G ' + t('rivals') + ' · Enter ' + t('ready') + ' · Esc ' + t('leave')),
    setup = el('section', { id: 'duo-setup', class: 'glass', hidden: '', 'aria-label': t('title') },
      el('h2', {}, t('title')),
      rules,
      el('div', { class: 'duo-row' }, el('span', {}, t('rivals')), bots),
      byKeys,
      el('p', { class: 'duo-keys' }, g('dpad'), ' ‹ › ' + t('car') + ' · ▲ ▼ ' + t('mode') + ' · ', g('y'), ' ' + t('rivals') + ' · ', g('a'), ' ' + t('ready') + ' · ', g('b'), ' ' + t('leave')));
  seat.after(setup);
  q.root = seat;
  dom = { hud1, hud2, seat, setup, who, big, rules, bots, byKeys, ctx: hud2.querySelector('#map').getContext('2d'), model: hud2.querySelector('#model'), picker: hud2.querySelector('#picker'), message: hud2.querySelector('#message') };
}

// ---- who is on the road: the two players, and the bots when they are wanted
function grid() {
  const bots = [...h.enemies.filter((r) => r !== two), ...parked].sort((a, b) => a.i - b.i);
  const wanted = !on || rivals; // outside this mode the bots are always on the road
  h.enemies.length = 0;
  parked = wanted ? [] : bots;
  for (const bot of bots) {
    if (on) bot.style = rivalStyle(bot.i);
    else delete bot.style;
  }
  if (wanted) h.enemies.push(...bots);
  for (const r of parked) r.car.root.visible = false;
  if (on) h.enemies.push(two);
}

// Keep the title getter live for each half of the screen.
function localSite() {
  const laps = course.finish ? 1 : LAPS;
  return {
    ...course.base,
    // Put the players side by side, with the bots ahead of both cameras.
    reset(back) {
      const d = h.driver;
      if (back) return h.recoverCar(d, clamp(d.x, -2, 2), Math.min(d.v, 9));
      const bots = h.enemies.filter(r => r !== two);
      const row = Math.ceil(bots.length / 2) * 2;
      const put = (car, index) => {
        const { s, side } = course.slot(index);
        h.place(car, s, side, 0);
        if (car !== d && car !== two) car.lane = side * 0.75;
      };
      put(d, row + 1);
      put(two, row);
      bots.forEach(put);
      one = { lap: 1, lapTime: 0 };
      q.n = { followHeading: two.heading, orbit: 0, elevation: 0, zoom: 1, pace: 0, selected: model2, ...newScore(), lap: 1, lapTime: 0, rank: bots.length + 2, ctx: dom.ctx };
      phase = 'pick';
      ready = [false, false];
      fresh = true;
      say2('');
      for (const b of dom.big) b.textContent = '';
    },
    // one physics step, after the pass has moved every car and counted the first player's score: the second player's score, and laps and places of both
    step(dt) {
      const d = h.driver,
        n = q.n,
        track = course,
        all = [d, ...h.enemies];
      Object.assign(n, scoreStep(n, two, dt));
      const a = lapStep(one, d.s, dt, track),
        b = lapStep(n, two.s, dt, track);
      if (a.crossed) h.note(t('lap') + ' ' + one.lap + ' · ' + h.time(a.crossed), 3.25);
      if (b.crossed) say2(t('lap') + ' ' + n.lap + ' · ' + h.time(b.crossed), 3.25);
      one = { lap: a.lap, lapTime: a.lapTime };
      n.lap = b.lap;
      n.lapTime = b.lapTime;
      n.rank = placeOf(two.s, all.filter((r) => r !== two).map((r) => r.s));
      h.count({ lap: one.lap, lapTime: one.lapTime, rank: placeOf(d.s, h.enemies.map((r) => r.s)) });
      if (rule === 'race' && phase === 'go' && (a.lap > laps || b.lap > laps)) finish(a.lap > laps ? 0 : 1);
    },
    // the lap box of the picture being drawn
    get title() {
      if (course.finish) return rule === 'race' ? 'Sprint' : t('free');
      const lap = viewing ? q.n.lap : one.lap;
      return t('lap') + ' ' + (rule === 'race' ? Math.min(lap, LAPS) + ' / ' + LAPS : lap);
    }
  };
}

function finish(won) {
  const d = h.driver,
    line = (i, text) => t('player') + ' ' + (i + 1) + ' · ' + text + ' · ' + h.number(i ? q.n.score : h.points()) + t('points'),
    gap = Math.round(won ? behind(two.s, d.s) : behind(d.s, two.s));
  phase = 'done';
  h.stop(t('player') + ' ' + (won + 1) + ' ' + t('wins'), [won, 1 - won].map((i) => line(i, i === won ? h.time(h.clock()) : gap + t('back'))).join('\n'));
}

// ---- the mode
function start(config = {}) {
  const ticket = ++tickets;
  Promise.all([vehicle(model2, true, 'two'), loadCourse(config.track)])
    .then(([car, place]) => {
      if (ticket !== tickets || current() !== 'duo') return;
      two.car = car;
      build();
      course = openCourse(h, config, place);
      dom.rules.firstElementChild.textContent = course.finish ? 'Sprint' : t('race');
      on = duo.active = true;
      two.own.assist = h.session.assist;
      two.own.automatic = true;
      grid();
      pads.two(true);
      game.classList.add('duo');
      dom.seat.hidden = false;
      h.travel(localSite());
    })
    .catch((err) => {
      if (ticket !== tickets) return;
      console.error(err);
      h.note(t('failed'));
      leave();
    });
}
function stop() {
  tickets++;
  if (!on) return;
  on = duo.active = false;
  grid();
  two.car.root.visible = false;
  pads.two(false);
  game.classList.remove('duo', 'duo-stack');
  dom.seat.hidden = dom.setup.hidden = true;
  delete dom.hud1.dataset.scale;
  painted = '';
  renderer.setScissorTest(false);
  window.dispatchEvent(new Event('resize')); // the pass lays out its one picture and its HUD again
  course.dispose();
  course = null;
  h.travel(null);
}

// ---- the start screen: each picks a car and says "ready"
function pick(i, step) {
  if (phase !== 'pick') return;
  if (i === 0) return document.querySelector(`#picker [data-step="${step < 0 ? -1 : 1}"]`)?.click(); // the pass's own car choice; it sets the start up anew
  const id = mod(model2 + step, names.length),
    ticket = ++tickets;
  vehicle(id, true, 'two')
    .then((car) => {
      if (ticket !== tickets || !on) return;
      two.car.root.visible = false;
      two.car = car;
      model2 = id;
      try {
        localStorage.setItem('sakura.car2', cars[id].key);
      } catch {}
      h.reset();
    })
    .catch(() => say2(t('failed'), 2));
}
function setRule(next) {
  if (phase !== 'pick' || next === rule) return;
  rule = next;
  h.repaint(); // the lap boxes say "1 / 3" or "1"
}
function setRivals(next) {
  if (phase !== 'pick' || next === rivals) return;
  rivals = next;
  grid();
  h.reset();
}
function setReady(i, yes) {
  if (phase !== 'pick' && phase !== 'count') return;
  if (yes && i === 1 && !pads.seat(1)) return; // nobody to drive the second car
  ready[i] = yes;
  phase = ready[0] && ready[1] ? 'count' : 'pick';
  count = 3 * COUNT;
}
function say2(text, seconds = 1.5) {
  if (!dom) return;
  dom.message.textContent = text;
  wait = text ? seconds : 0;
}
function paint() {
  const state = h.state(),
    waiting = state === 'intro' && (phase === 'pick' || phase === 'count'),
    seats = [pads.seat(0), pads.seat(1)],
    show = $('picker').style.display,
    sign = [state, phase, ready, rule, rivals, model2, seats.map((k) => k?.index), show].join();
  if (sign === painted) return;
  painted = sign;
  dom.setup.hidden = !(state === 'intro' && phase === 'pick');
  dom.byKeys.hidden = !!seats[0]; // the keys' line only while player 1 has no pad
  dom.picker.style.display = show;
  dom.model.textContent = names[model2];
  for (const i of [0, 1]) {
    const who = dom.who[i],
      device = seats[i] ? t('controller') : i ? t('noPad') : t('keyboard');
    who.hidden = !waiting;
    who.classList.toggle('ok', ready[i]);
    who.replaceChildren(t('player') + ' ' + (i + 1) + ' · ' + device, el('strong', {}, ...(ready[i] ? [t('ready') + ' ✓'] : seats[i] ? [pads.glyph('a'), ' ' + t('ready') + '?'] : i ? [] : ['Enter: ' + t('ready') + '?'])));
  }
  for (const b of dom.rules.children) b.setAttribute('aria-pressed', String(b.dataset.value === rule));
  for (const b of dom.bots.children) b.setAttribute('aria-pressed', String((b.dataset.value === '1') === rivals));
}

// The keyboard at the start screen (player 1 without a pad). First in line, so no drive key starts the race before both are ready.
function keys(e) {
  if (!on || e.ctrlKey || e.altKey || e.metaKey) return;
  const k = e.code;
  if (k === 'KeyO') return e.stopImmediatePropagation(); // no garage with two players
  if ((phase !== 'pick' && phase !== 'count') || h.state() !== 'intro' || k === 'Escape' || k === 'KeyM') return;
  e.stopImmediatePropagation();
  if (['Enter', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  if (k === 'Enter' || k === 'Space') setReady(0, !ready[0]);
  else if (k === 'KeyA' || k === 'ArrowLeft') pick(0, -1);
  else if (k === 'KeyD' || k === 'ArrowRight') pick(0, 1);
  else if (['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown'].includes(k)) setRule(rule === 'race' ? 'free' : 'race');
  else if (k === 'KeyG') setRivals(!rivals);
}
// The pads at the start screen: each chooses its own car; while this answers true, padui.js does nothing else with them.
function modal() {
  if (!on || (phase !== 'pick' && phase !== 'count') || h.state() !== 'intro') return false;
  for (const i of [0, 1]) {
    const k = pads.seat(i);
    if (!k) continue;
    if (k.mx) pick(i, k.mx);
    if (k.my) setRule(rule === 'race' ? 'free' : 'race');
    if (k.pressed.includes('y')) setRivals(!rivals);
    if (k.pressed.includes('a') || k.pressed.includes('start')) setReady(i, true);
    if (k.pressed.includes('b')) {
      if (ready[i]) setReady(i, false);
      else {
        leave();
        break;
      }
    }
  }
  return true;
}

// ---- every frame: the count, the second player's buttons and messages
function tick(dt) {
  if (!on) return;
  const state = h.state(),
    n = q.n;
  if (phase === 'count' && state === 'intro') {
    count -= dt;
    for (const b of dom.big) b.textContent = count > 0 ? Math.ceil(count / COUNT) : t('go');
    if (count <= 0) {
      phase = 'go';
      shout = 0.9;
      h.go();
    }
  } else if (phase === 'pick' || (shout > 0 && (shout -= dt) <= 0)) for (const b of dom.big) if (b.textContent) b.textContent = '';
  if (wait > 0 && state !== 'pause' && (wait -= dt) <= 0) dom.message.textContent = '';
  // each controller rumbles for its own car only: the first seat for the first car (if a controller drives it), the second for this one
  if (state === 'race' && pads.seat(0)) pads.buzz(0, h.driver);
  const k = pads.seat(1);
  if (k && state === 'race') {
    for (const name of k.pressed) {
      if (name === 'start') pads.tap('Escape');
      else if (name === 'y') {
        two.own.automatic = !two.own.automatic;
        say2(two.own.automatic ? h.words('Automatik') : t('manual'));
      } else if ((name === 'r1' || name === 'l1') && !two.own.automatic) h.changeGear(two, name === 'r1' ? 1 : -1);
      else if (name === 'x') {
        h.recoverCar(two, clamp(two.x, -2, 2), Math.min(two.v, 9));
        Object.assign(n, chainEnded(n), { followHeading: two.heading, orbit: 0, elevation: 0, zoom: 1 });
        say2(h.words('Wieder auf der Strecke'));
      } else if (name === 'r3') Object.assign(n, { orbit: 0, elevation: 0, zoom: 1 });
    }
    if (k.now.lookX || k.now.lookY) {
      n.orbit += k.now.lookX * 2.6 * dt;
      n.elevation = clamp(n.elevation + k.now.lookY * 1.4 * dt, -0.099, 1.29);
    }
    pads.buzz(1, two);
  }
  paint();
}

// ---- the two pictures
function arrange() {
  const { stacked, views: next } = share(innerWidth, innerHeight);
  views = next;
  game.classList.toggle('duo-stack', stacked);
  for (const [i, root] of [dom.hud1, dom.hud2].entries()) {
    const [, , w, hh] = views[i],
      k = hudScale(w, hh),
      size = [w / k + 'px', hh / k + 'px', 'scale(' + k + ')'];
    if (root.style.width === size[0] && root.style.height === size[1] && root.dataset.scale === size[2]) continue; // the pass's own resize writes the first HUD's size again
    root.style.width = size[0];
    root.style.height = size[1];
    root.style.transform = root.dataset.scale = size[2];
  }
}
function draw(dt) {
  if (fresh) h.clear();
  fresh = false;
  arrange();
  h.cars();
  // the second car's cabin follows its body, as the first one's does (updateMechanics in race.js)
  const car = two.car;
  car.cabin.visible = !!cars[car.model].packed;
  car.cabin.rotation.copy(car.hull.rotation);
  car.cabin.position.copy(car.hull.position);
  renderer.setScissorTest(true);
  views.forEach(([x, y, w, hh], i) => {
    const bottom = innerHeight - y - hh,
      picture = () => {
        h.view(dt, i ? 0 : dt);
        renderer.render(scene, camera);
      };
    camera.aspect = w / hh;
    renderer.setViewport(x, bottom, w, hh);
    renderer.setScissor(x, bottom, w, hh);
    viewing = i;
    if (i) h.seat(q, picture);
    else picture();
  });
  viewing = 0;
  renderer.setScissorTest(false);
}

export const duo = {
  active: false,
  join(hooks) {
    h = hooks;
    // a phone never shows the mode: two pictures cost about twice the drawing
    if (!bigEnough(Math.max(screen.width, innerWidth), Math.max(screen.height, innerHeight))) return;
    announce();
    pads.watch(announce);
    window.addEventListener('resize', announce);
    window.addEventListener('keydown', keys, true);
    pads.frames.add(tick);
    pads.modal = modal;
  },
  draw,
  /** Is this car near the second player (the pass shows the cars near the first one)? */
  sees: (r) => on && (r === two || r.pos.distanceToSquared(two.pos) < 105 ** 2 || r.pos.distanceToSquared(h.driver.pos) < 105 ** 2)
};

// The second car is one of `enemies` marked as a person. The course has its own start and laps. Each picture is drawn by the
// camera, HUD and map code of the main file (app.js), which the game hands out.
feature('coop', {
  join(game) {
    duo.join({
      de: game.de,
      session: game.session,
      driver: game.driver,
      enemies: game.enemies,
      place: game.place,
      recoverCar: game.recover,
      changeGear: game.changeGear,
      travel: game.travel,
      reset: game.reset,
      note: game.note,
      line: game.line,
      state: game.state,
      go: game.start,
      clock: game.clock,
      points: game.points,
      time: game.time,
      number: game.number,
      words: game.words,
      count: game.count,
      clear: game.calm,
      repaint: game.repaint,
      cars() {
        game.showCars();
        game.online.show(game.driver.pos, true);
      },
      // one picture's camera, smoke, petals and HUD; `age` is the time the smoke grows older by (only once per frame, not once per picture)
      view(dt, age) {
        game.shot(dt);
        game.smokeStep(age);
        game.effects();
        game.hud();
      },
      // The second picture: for the length of fn() the second player's car and numbers stand where the first one's are, so everything of the main
      // file draws them unchanged. q: { r: the car, n: its numbers, own: its gearbox, root: its copy of the HUD }.
      seat(q, fn) {
        const mine = game.take(),
          gearbox = game.session.automatic;
        game.give(q.n);
        game.session.automatic = q.own.automatic;
        trade(game.driver, q.r);
        game.syncPlayer();
        within(q.root);
        try {
          fn();
        } finally {
          within(null);
          trade(game.driver, q.r);
          game.session.automatic = gearbox;
          Object.assign(q.n, game.take());
          game.give(mine);
          game.syncPlayer();
        }
      },
      // the end of a race between the two: the finish panel with coop's words
      stop: game.finish
    });
    step('two', () => duo.active);
    step('picture', (dt) => duo.draw(dt));
    step('sees', (r) => duo.sees(r));
  }
});
