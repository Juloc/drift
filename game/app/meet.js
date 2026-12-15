// The meeting place as the mode "Freie Fahrt" (free drive) of the game: the start lobby. `start` takes the
// car from the pass's start picture to a free bay of the car park beside the pass, where the others of this
// world stand and drive too (remote.js draws them); driving out through the gate puts the car onto the pass
// in free drive: the same world, no laps and no rivals. Leaving the mode brings the race's pass back.
// The place is a `site` like the practice ground (race.js): the same car, physics, camera, smoke, score and
// HUD on another ground. Its numbers and rules are meet-plan.js (from meet.json), its picture meet-place.js.
import { $, scene, frame, curvature, stream, clamp, min, PI } from '../view/world.js';
import { data } from '../data/resources.js';
import { flatGround } from '../sim/drills.js';
import { resolveContact } from '../sim/contact.js';
import { register, list, start as startMode } from '../sim/modes.js';
import { plan, freeBay, leaving, atBoard, inside, placing, solids, parkedBody, collide } from '../sim/meet-plan.js';
import { buildPlace } from '../view/meet-place.js';
import { grounds, headFlare, dropFlare, blink } from '../view/remote.js';
import * as sound from '../view/sound/exhaust.js';
import { feature } from './registry.js';

// The place file. Without it (a broken copy of the game) the mode stays "coming" and the pass runs as before.
const file = await data('data/meet.json').catch(() => null);

let host = null,
  active = false,
  P = null,
  w = null,
  view = null,
  place = null,
  pass = null,
  site = null,
  bay = null,
  parked = [],
  solid = [],
  fixed = [],
  calm = false,
  hold = false,
  board = null,
  flare = null,
  flashing = 0,
  lastSign = {};
const t = (de, en) => (host.de ? de : en);

// race.js hands over what the mode needs: the car, `place` to set a car down, the list of other cars, the
// language, `note` for a short message, `travel` to change the place, the keys held, `start` (the first
// key press), the link to the others (remote.js), `show` to draw a standing car, `recover` (back to track)
// and `calm` (no start smoke).
export function attach(game) {
  host = game;
  if (!file) return;
  P = plan(file);
  w = placing(file);
  view = buildPlace(P, {
    toPass: t('Zum Pass', 'To the pass'),
    from: t('Von hier aus', 'From here'),
    rows: [
      ['Pass', t('durchs Tor', 'through the gate')],
      [t('Übungsplatz', 'Practice'), t('Driften üben', 'learn to drift')],
      [t('Rennen', 'Race'), t('3 Runden', '3 laps')]
    ],
    garage: 'GARAGE',
    name: t('Treffpunkt · Aussicht', 'Meeting place · viewpoint')
  });
  fixed = solids(P);
  // A remote car on the place stands level on it (remote.js), not on the nearest piece of the road.
  grounds.push((x, z) => {
    const at = w.local(x, z);
    return inside(P, at.x, at.s, 1.5) ? { y: file.level } : null;
  });
  place = {
    open: true,
    ground: flatGround(file.ground, { x: file.origin.x, y: file.level, z: file.origin.z }, file.yaw),
    title: t('Treffpunkt', 'Meeting place'),
    back: t('Zurück in der Parkbucht', 'Back in the bay'),
    park: [P.order[0].s, P.order[0].x],
    // The camera stands behind the car in its bay, whichever way the bay looks.
    frame: (s) => view.frame(s, host.driver.x || 0, host.driver.heading),
    curvature: () => 0,
    stream() {
      view.stream();
      lights();
      offer();
    },
    reset() {
      arrive();
      // A lobby is live at once: the others drive and stand here before one's own first key press (race.js draws them only once the car is started).
      queueMicrotask(() => active && site === place && host.start());
    },
    step() {
      const d = host.driver;
      // Parked: the handbrake stays on until the first touch of throttle or brake (key, touch button or controller),
      // or the car would creep out of its bay at idle while its driver still looks around.
      if (hold) {
        if (d.control.gas > 0.1 || d.control.brake > 0.1) {
          hold = false;
          host.keys.delete('Space');
        } else host.keys.add('Space');
      }
      if (collide(d, solid, resolveContact) > 2 && d.impact <= 0) {
        d.impact = 0.55;
        host.note(t('Kontakt · Combo verloren', 'Impact · combo lost'), 0.9);
      }
      if (leaving(P, d.x, d.s)) toPass(true);
    },
    map
  };
  // The pass in free drive: the pass's own road and picture, nobody to race and no laps.
  pass = {
    frame,
    curvature,
    park: [23, 1.35],
    title: t('Freie Fahrt', 'Free drive'),
    stream(s) {
      stream(s);
      if (calm) host.calm();
      calm = false;
      lights();
    },
    // R puts the car on the start line, standing; F is the pass's own "back to track".
    reset(keep) {
      const d = host.driver;
      if (keep) host.recover(d, clamp(d.x, -2, 2), min(d.v, 9));
      else host.place(d, 23, 1.57, 0);
      calm = true;
    },
    step() {}
  };
  panel();
  controls();
  host.online.onSign(({ kind, x, z }) => {
    if (kind !== 'horn') return;
    const far = Math.hypot(x - host.driver.pos.x, z - host.driver.pos.z);
    if (far < 90) sound.horn?.(clamp(1 - far / 90) ** 1.5);
  });
}
export const meeting = () => active;

// ---- Arriving and leaving

// Where the others stand, in the place's measure: the parked cars and the people of this world.
function others() {
  const list = P.bays.filter((b) => b.bot).map((b) => ({ x: b.x, s: b.s }));
  for (const p of host.online.link.remotes()) list.push(w.local(p.x, p.z));
  return list;
}
// The car goes into a free bay: the next one in arrival order the first time, its own again after that
// unless somebody else stands in it now.
function arrive() {
  const d = host.driver,
    around = others();
  if (!bay || around.some((c) => Math.hypot(c.x - bay.x, c.s - bay.s) < 2.4)) bay = freeBay(P, around);
  host.place(d, bay.s, bay.x, 0, bay.turn);
  hold = true;
  place.park = [bay.s, bay.x];
  // The parked cars of the car table: standing, lights on, solid.
  const bots = P.bays.filter((b) => b.bot);
  solid = [...fixed];
  parked.forEach((r, i) => {
    const b = bots[i];
    r.car.root.visible = !!b;
    if (!b) return;
    host.place(r, b.s, b.x, 0, b.turn);
    host.show(r.car, r);
    solid.push(parkedBody(r));
  });
}
// Out of the place and onto the pass, in free drive. `rolling`: the car came through the gate, so it goes
// on driving with the keys that are held.
function toPass(rolling = false) {
  const held = rolling ? [...host.keys] : [];
  site = pass;
  board.hidden = true;
  view.far();
  host.travel(pass);
  if (rolling) {
    for (const k of held) host.keys.add(k);
    host.start();
  }
  host.note(t('Freie Fahrt auf dem Pass · Esc: Pause und Hauptmenü', 'Free drive on the pass · Esc: pause and main menu'), 4);
}

function start() {
  if (!host || !view || active) return;
  active = true;
  bay = null;
  // The rivals of the race become the parked cars of the place.
  parked = host.enemies.splice(0);
  site = place;
  $('game').classList.add('free');
  host.travel(place);
  host.note(t('Treffpunkt · durchs Tor geht es auf den Pass', 'Meeting place · the gate leads onto the pass'), 5);
}
function stop() {
  if (!active) return;
  active = false;
  site = null;
  for (const r of parked) r.car.root.visible = false;
  host.enemies.push(...parked);
  parked = [];
  solid = [];
  board.hidden = true;
  if (flare) flare.visible = false;
  view.far();
  $('game').classList.remove('free');
  host.travel(null);
}

// ---- The board at the gate: what one can start from here, as shortcuts into the menu's modes.
function panel() {
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };
  board = el('div', '', 'glass');
  board.id = 'meetBoard';
  board.hidden = true;
  board.append(el('h2', t('Von hier aus', 'From here')));
  for (const [id, title, run] of [
    ['pass', 'Pass', () => toPass()],
    ['practice', t('Übungsplatz', 'Practice ground'), () => startMode('practice')],
    ['race', t('Rennen', 'Race'), () => startMode('race')]
  ]) {
    const b = el('button', title);
    b.type = 'button';
    b.dataset.go = id;
    b.onclick = () => {
      b.blur();
      run();
    };
    board.append(b);
  }
  $('hud').append(board);
}
// Shown while the car is near the board and slow enough to read it.
function offer() {
  const d = host.driver,
    show = active && site === place && atBoard(P, d.x, d.s) && d.v < 9;
  if (show && board.hidden) {
    const modes = list();
    for (const b of board.querySelectorAll('[data-go]')) {
      const mode = modes.find((m) => m.id === b.dataset.go);
      b.disabled = b.dataset.go !== 'pass' && !mode?.available;
    }
  }
  board.hidden = !show;
}

// ---- The signs of the lobby: the horn (B) and the headlight flash (L), a touch button each. The others of
// this room hear and see them through the server's `sign` message (remote.js); alone they are just local.
function signal(kind) {
  if (!active) return;
  const now = performance.now();
  if (now - (lastSign[kind] || 0) < 450) return;
  lastSign[kind] = now;
  if (kind === 'horn') sound.horn?.(1);
  else flashing = now + 650;
  host.online.sign(kind);
}
function controls() {
  window.addEventListener('keydown', (e) => {
    const busy = $('game').classList;
    if (!active || e.repeat || e.ctrlKey || e.altKey || e.metaKey || busy.contains('in-menu') || busy.contains('in-shop')) return;
    if (e.code === 'KeyB') signal('horn');
    else if (e.code === 'KeyL') signal('flash');
  });
  // On a touch screen: two small buttons beside the pause button.
  const signs = document.createElement('div');
  signs.id = 'meetSigns';
  for (const [kind, text] of [
    ['horn', t('Hupe', 'Horn')],
    ['flash', t('Licht', 'Flash')]
  ]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.onpointerdown = (e) => {
      e.preventDefault();
      signal(kind);
    };
    signs.append(b);
  }
  $('touch').append(signs);
}
// The own car's headlights while it flashes: the same pair of glows the others' cars show.
function lights() {
  const d = host.driver,
    now = performance.now();
  if (flashing <= now && !flare?.visible) return;
  if (!flare || flare.userData.model !== d.model) {
    if (flare) {
      scene.remove(flare);
      dropFlare(flare);
    }
    flare = headFlare(d.model);
    flare.userData.model = d.model;
    scene.add(flare);
  }
  flare.visible = blink(flashing, now);
  flare.position.copy(d.pos);
  flare.rotation.set(0, -d.heading, 0);
}

// ---- The map: the place from above, the way the cars of the viewpoint row look (the sun at the top).
function map(c) {
  const k = 198 / (P.south - file.ground.from),
    px = (x) => 132.5 + x * k,
    py = (s) => 216 - (s - file.ground.from) * k,
    box = (x0, s0, x1, s1) => [px(min(x0, x1)), py(Math.max(s0, s1)), Math.abs(x1 - x0) * k, Math.abs(s1 - s0) * k],
    d = host.driver;
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 265, 232);
  c.lineCap = c.lineJoin = 'round';
  c.setLineDash([]);
  c.fillStyle = '#fff5f51c';
  c.strokeStyle = '#fff5f5aa';
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(...box(-P.half, P.north, P.half, P.south), 5);
  c.fill();
  c.stroke();
  // the gate and its lane: the way to the pass
  c.fillStyle = '#ff6d9066';
  c.fillRect(...box(P.gate.from, file.ground.from, P.gate.to, P.north));
  c.fillStyle = '#ff6d90';
  c.beginPath();
  const gx = px((P.gate.from + P.gate.to) / 2),
    gy = py(P.north) + 4;
  c.moveTo(gx - 6, gy);
  c.lineTo(gx + 6, gy);
  c.lineTo(gx, gy + 9);
  c.fill();
  // the building, the island, the drift square with its post
  c.fillStyle = '#fff5f544';
  const b = file.building;
  c.fillRect(...box(b.x - b.deep / 2, b.garage[0], b.x + b.deep / 2, b.stand[1]));
  c.beginPath();
  c.arc(px(file.island.x), py(file.island.s), file.island.r * k, 0, PI * 2);
  c.fill();
  c.strokeStyle = '#ff6d90';
  c.lineWidth = 1.2;
  c.setLineDash([3, 3]);
  const q = file.square;
  c.strokeRect(...box(q.x - q.size / 2, q.s - q.size / 2, q.x + q.size / 2, q.s + q.size / 2));
  c.setLineDash([]);
  c.beginPath();
  c.arc(px(q.x), py(q.s), q.rings[0] * k, 0, PI * 2);
  c.stroke();
  // the bays, then who stands and drives here
  c.fillStyle = '#fff5f566';
  for (const bay2 of P.bays) c.fillRect(px(bay2.x) - 1.6, py(bay2.s) - 1.6, 3.2, 3.2);
  const dot = (x, s, colour) => {
    c.fillStyle = colour;
    c.beginPath();
    c.arc(px(x), py(s), 3.4, 0, PI * 2);
    c.fill();
  };
  for (const bot of P.bays) if (bot.bot) dot(bot.x, bot.s, '#ffae87');
  for (const p of host.online.link.remotes()) {
    const at = w.local(p.x, p.z);
    if (inside(P, at.x, at.s, 2)) dot(at.x, at.s, '#fff');
  }
  c.save();
  c.translate(px(d.x), py(d.s));
  c.rotate(d.heading - file.yaw);
  c.scale(0.42, 0.42);
  c.fillStyle = '#fff';
  c.strokeStyle = '#ff4282';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, -21);
  c.lineTo(17, 15);
  c.lineTo(0, 9);
  c.lineTo(-17, 15);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}

// The main menu lists the meeting place as "Freie Fahrt" (modes.js); it takes the card that waited for it.
if (file)
  register('free', {
    title: { de: 'Freie Fahrt', en: 'Free drive' },
    text: { de: 'Treffpunkt am Pass: alle, die online sind, fahren zusammen', en: 'The meeting place by the pass: everybody online drives together' },
    start,
    stop
  });

feature('meet', { attach });
