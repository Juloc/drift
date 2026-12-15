// Built places in the game: a place file of game/data/places/ (drawn in the map builder, game/ui/maps/) is loaded, made into
// a world (build.mjs, scene.js) in its mood (mood.js) and driven on, as the practice ground is: a `site` of
// race.js with its own ground for the physics. Free drive without other cars; the gates count the laps.
//
//   index.html?place=maple-descent      // straight into a place
//   index.html?place=own                // the place drawn on this device (ui/maps/own.js checks it again)
//   the mode "Strecken / Tracks" in the main menu lists the example places
//   &view=top                            // for a look from above (a picture of the whole place, not for playing)
import { $, V, camera, renderer, clearRoad } from '../view/world.js';
import { register, start as startMode, current, leave } from '../sim/modes.js';
import { data } from '../data/resources.js';
import { at } from '../sim/maps/geometry.mjs';
import { build, ground, moved } from '../sim/place/build.mjs';
import { raise } from '../view/place/scene.js';
import { setMood, lampRow, thin } from '../view/place/mood.js';
import { handOn, OWN, readOwn } from '../ui/maps/own.js';
import { say } from '../ui/maps/words.js';
import { feature } from './registry.js';

/** The places the menu lists: the file's name in game/data/places/ and what the list calls it. */
export const PLACES = [
  { id: 'maple-descent', de: 'Ahorn-Abfahrt', en: 'Maple descent', text: { de: 'Pass · Nacht, Herbst, Nebel', en: 'Pass · night, autumn, mist' } },
  { id: 'harbour-ring', de: 'Hafenring', en: 'Harbour ring', text: { de: 'Rundkurs · Morgen, Winter', en: 'Circuit · morning, winter' } },
  { id: 'car-park-eight', de: 'Parkplatz-Acht', en: 'Car park eight', text: { de: 'Platz · Nacht, Regen', en: 'Ground · night, rain' } }
];

const FAR = 3000; // metres: where a built place is set down, out of sight of the pass and the meeting place
const query = new URLSearchParams(location.search),
  top = query.get('view') === 'top',
  stats = !!query.get('stats'); // the last picture's draw calls and triangles, written where a test can read them
let host = null,
  active = false,
  wanted = null, // the place asked for last; a slower answer for an older one is dropped
  now = null, // { id, place, W, L, G, view, site }
  parked = [],
  panel = null,
  run = null; // the laps: { next, lap, since, last, done }
const t = (de, en) => (host.de ? de : en);

/** race.js hands over what a mode needs (as to practice.js). */
export function attach(game) {
  host = game;
}

const seconds = (time) => time.toFixed(1).replace('.', host.de ? ',' : '.') + ' s';

export function siteOf(id, place, W, view) {
  const L = W.layout,
    G = ground(L),
    line = L.line,
    slot = place.grid?.[0] || { s: place.startS || 0, side: 0, x: line.pts[0].x, z: line.pts[0].z, h: 0 },
    gates = place.gates || [],
    name = PLACES.find((p) => p.id === id);
  // Where the car stands at the start: on a road by the way along it, on a ground by its place in the world.
  const park = L.flat ? (() => {
    const p = G.to(slot.x, slot.z);
    return [p.s, p.x, Math.atan2(Math.sin(Math.PI - slot.h - G.yaw), Math.cos(Math.PI - slot.h - G.yaw))];
  })() : [slot.s, slot.side, 0];
  // The line the camera, the sun and the petals follow: the road, or on a ground the car's own place.
  function frame(s) {
    if (L.flat) {
      const f = new V(G.path[0].fx, 0, G.path[0].fz),
        r = new V(-f.z, 0, f.x),
        w = G.from(s, host.driver.x || 0),
        p = new V(w.x, G.path[0].y, w.z);
      return { p, f, r, yaw: G.yaw, slope: 0, at: (x = 0, h = 0, z = 0) => p.clone().addScaledVector(r, x).addScaledVector(f, z).add(new V(0, h, 0)) };
    }
    const a = at(line, s),
      flat = Math.sqrt(Math.max(0, 1 - a.slope * a.slope)),
      p = new V(a.x, a.y, a.z),
      f = new V(a.fx * flat, a.slope, a.fz * flat),
      r = new V(-a.fz, 0, a.fx);
    return { p, f, r, yaw: Math.atan2(a.fx, -a.fz), slope: Math.asin(a.slope), at: (x = 0, h = 0, z = 0) => p.clone().addScaledVector(r, x).addScaledVector(f, z).add(new V(0, h, 0)) };
  }
  let before = null; // where the car was a step ago, for the gates
  const site = {
    open: true, // no rivals' lane and none of the pass's walls for the camera
    apart: true, // a world of its own: nobody else is shown and nothing is sent
    ground: G,
    get title() {
      if (place.closed && gates.length && run && run.lap > 0) return t('Runde ', 'Lap ') + Math.min(run.lap, place.laps) + ' / ' + place.laps;
      return name ? t(name.de, name.en) : place.name;
    },
    back: L.flat ? t('Zurück am Start', 'Back at the start') : t('Wieder auf der Strecke', 'Back on the track'),
    park: park.slice(0, 2),
    frame,
    curvature: (s) => (L.flat ? 0 : at(line, s).k),
    stream() {
      clearRoad(); // nothing of the pass, whatever showed it again since the place was opened
      view.stream();
      // the camera stays above the land (the hillside of a pass)
      const floor = view.height(camera.position.x, camera.position.z) + 0.7;
      if (!L.flat && camera.position.y < floor) camera.position.y = floor;
      if (top) lookDown(W);
      if (stats) document.documentElement.dataset.draw = renderer.info.render.calls + ' calls, ' + renderer.info.render.triangles + ' triangles';
    },
    // The whole place again, or (`keep`: "back to the track") the car set back on the road where it is; on a
    // ground it goes back to its slot, and the laps counted so far stay.
    reset(keep = false) {
      if (keep && run && !L.flat) {
        const d = host.driver;
        host.recover(d, Math.max(-1.5, Math.min(1.5, d.x)), Math.min(d.v, 9));
        before = null;
        return;
      }
      host.place(host.driver, park[0], park[1], 0, park[2]);
      before = null;
      if (!keep || !run) run = { next: 0, lap: 0, since: 0, clock: 0, done: false };
      else run.next = run.lap ? run.next : 0;
    },
    step(dt) {
      const d = host.driver;
      run.clock += dt;
      if (before && gates.length && !run.done) {
        const g = gates[run.next],
          side = (x, z) => (x - g.a[0]) * g.d[0] + (z - g.a[1]) * g.d[1],
          was = side(before[0], before[1]),
          is = side(d.pos.x, d.pos.z);
        if (was < 0 && is >= 0) {
          const bx = g.b[0] - g.a[0],
            bz = g.b[1] - g.a[1],
            along = ((d.pos.x - g.a[0]) * bx + (d.pos.z - g.a[1]) * bz) / (bx * bx + bz * bz);
          if (along >= 0 && along <= 1) passed();
        }
      }
      before = [d.pos.x, d.pos.z];
    },
    map
  };
  // The car went through the gate it was due at.
  function passed() {
    const lastGate = run.next === gates.length - 1;
    if (run.next === 0) {
      if (run.lap > 0 && place.closed) {
        host.note(t('Runde ', 'Lap ') + seconds(run.clock - run.since), 3.5);
        if (run.lap >= place.laps) {
          run.done = true;
          host.note(t(`Geschafft · ${place.laps} Runden · letzte ${seconds(run.clock - run.since)}`, `Done · ${place.laps} laps · last one ${seconds(run.clock - run.since)}`), 5);
        }
      }
      run.lap++;
      run.since = run.clock;
    } else if (!place.closed && lastGate) {
      run.done = true;
      host.note(t('Im Ziel · ', 'Finished · ') + seconds(run.clock - run.since), 5);
    }
    run.next = (run.next + 1) % gates.length;
  }
  // The map: the whole line from above and the car.
  const centre = place.centre || line.pts.filter((_, i) => i % 4 === 0).map((p) => [p.x, p.z]),
    xs = centre.map((p) => p[0]),
    zs = centre.map((p) => p[1]),
    cx = (Math.min(...xs) + Math.max(...xs)) / 2,
    cz = (Math.min(...zs) + Math.max(...zs)) / 2,
    k = Math.min(215 / (Math.max(...xs) - Math.min(...xs) + 1), 185 / (Math.max(...zs) - Math.min(...zs) + 1)),
    px = (x) => 132.5 + (x - cx) * k,
    py = (z) => 116 + (z - cz) * k;
  function map(c) {
    c.setTransform(2, 0, 0, 2, 0, 0);
    c.clearRect(0, 0, 265, 232);
    c.lineCap = c.lineJoin = 'round';
    for (const [width, ink] of [[Math.max(4, place.halfWidth * 2 * k), '#fff5f555'], [1.5, '#fff5f5cc']]) {
      c.strokeStyle = ink;
      c.lineWidth = width;
      c.beginPath();
      for (const p of centre) c.lineTo(px(p[0]), py(p[1]));
      if (place.closed) c.closePath();
      c.stroke();
    }
    gates.forEach((g, n) => {
      c.strokeStyle = run && !run.done && n === run.next ? '#ffcb63' : '#ff6d90';
      c.lineWidth = 2;
      c.beginPath();
      const mx = (g.a[0] + g.b[0]) / 2,
        mz = (g.a[1] + g.b[1]) / 2,
        e = (place.halfWidth + 1.5) / Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
      c.moveTo(px(mx + (g.a[0] - g.b[0]) * e), py(mz + (g.a[1] - g.b[1]) * e));
      c.lineTo(px(mx + (g.b[0] - g.a[0]) * e), py(mz + (g.b[1] - g.a[1]) * e));
      c.stroke();
    });
    for (const rival of host.enemies) {
      c.beginPath();
      c.fillStyle = '#ffae87';
      c.arc(px(rival.pos.x), py(rival.pos.z), 3.4, 0, Math.PI * 2);
      c.fill();
    }
    const d = host.driver;
    c.save();
    c.translate(px(d.pos.x), py(d.pos.z));
    c.rotate(d.heading);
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
  return site;
}

// A look at the whole place from above, for pictures.
function lookDown(W) {
  const pts = W.layout.line.pts;
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity,
    y = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    x1 = Math.max(x1, p.x);
    z0 = Math.min(z0, p.z);
    z1 = Math.max(z1, p.z);
    y = Math.max(y, p.y);
  }
  const reach = Math.max((x1 - x0) / camera.aspect, z1 - z0) / 2 + 30,
    high = reach / Math.tan((camera.fov * Math.PI) / 360);
  camera.far = high * 3;
  camera.updateProjectionMatrix();
  camera.position.set((x0 + x1) / 2, y + high, (z0 + z1) / 2 + high * 0.35);
  camera.lookAt((x0 + x1) / 2, y - 10, (z0 + z1) / 2);
  thin(0.4 / high);
}

// The list of places, where the race shows the position.
function list() {
  if (panel) return;
  panel = document.createElement('div');
  panel.id = 'tracks';
  panel.className = 'glass';
  const title = document.createElement('h2');
  title.textContent = t('Strecken', 'Tracks');
  panel.append(title);
  const own = readOwn().place; // the player's own place comes first
  for (const p of own ? [{ id: OWN, de: own.name, en: own.name, text: { de: 'Deine Strecke · auf diesem Gerät', en: 'Your track · on this device' } }, ...PLACES] : PLACES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.place = p.id;
    const name = document.createElement('span'),
      text = document.createElement('small');
    name.textContent = t(p.de, p.en);
    text.textContent = t(p.text.de, p.text.en);
    b.append(name, text);
    b.addEventListener('click', () => {
      b.blur();
      open(p.id);
    });
    panel.append(b);
  }
  $('drills').after(panel);
}

/** Loads a place file and travels there. */
export async function open(id) {
  if (!host || !/^[a-z0-9-]{1,60}$/.test(id)) return false;
  if (now?.id === id && active) return true;
  wanted = id;
  let place;
  try {
    let file;
    if (id === OWN) {
      // What lies on the device is checked again; a broken place is told, never driven.
      const mine = readOwn();
      if (!mine.place) {
        const de = host.de;
        host.note(mine.wrong ? (de ? 'Deine Strecke lässt sich nicht fahren: ' + say(mine.wrong) : 'Your track cannot be driven: ' + mine.wrong) : t('Du hast noch keine eigene Strecke gebaut', 'You have not built a track of your own yet'), 6);
        return false;
      }
      file = mine.place;
    } else file = await data(`data/places/${id}.json`);
    // Away from the pass's own world; a drawn place may lie anywhere on its map, so its middle goes there.
    const [[x0, z0], , [x1, z1]] = id === OWN ? file.bounds : [[0, 0], null, [0, 0]];
    place = moved(file, FAR - (x0 + x1) / 2, FAR - (z0 + z1) / 2);
  } catch {
    host.note(t('Diese Strecke gibt es nicht', 'There is no such track'), 3);
    return false;
  }
  if (wanted !== id || !active) return false;
  // What stands at the horizon: a pass has the mountain ranges (turned by the place's number, so each place has
  // its own view), a circuit lies by the sea, a city and a ground have the sky alone.
  const far = place.kind === 'pass' ? { kind: 'ranges', turn: ((place.id * 2.399) % 6.283) - 3.14 } : place.kind === 'circuit' ? { kind: 'sea' } : { kind: 'none' },
    m = setMood(place.mood, far),
    W = build(place, m),
    view = raise(W, m, host.repaint);
  now?.view.dispose();
  now = { id, place, W, view, site: siteOf(id, place, W, view) };
  lampRow(W.layout.kinds.some((side) => side.includes('rail')) ? 1 : 0); // the rail's lamps light the road under them
  run = null;
  clearRoad();
  view.root.visible = true;
  for (const b of panel.querySelectorAll('button')) b.classList.toggle('on', b.dataset.place === id);
  host.travel(now.site);
  const listed = PLACES.find((p) => p.id === id); // the list's name in the player's language, as the lap box shows it
  host.note(t(`${listed?.de ?? place.name} · freie Fahrt`, `${listed?.en ?? place.name} · free drive`), 4);
  if (stats) document.documentElement.dataset.place = JSON.stringify(W.counts);
  return true;
}

function start(id) {
  if (!host || active) return;
  active = true;
  list();
  parked = host.enemies.splice(0);
  for (const r of parked) r.car.root.visible = false;
  panel.hidden = false;
  $('game').classList.add('practice', 'tracks');
  open(typeof id === 'string' ? id : now?.id || PLACES[0].id);
}
function stop() {
  if (!active) return;
  active = false;
  wanted = null;
  host.enemies.push(...parked);
  parked = [];
  panel.hidden = true;
  $('game').classList.remove('practice', 'tracks');
  now?.view.dispose();
  now = null;
  setMood(null);
  lampRow(1);
  if (top) {
    camera.far = 230;
    camera.updateProjectionMatrix();
  }
  host.travel(null);
}

register('tracks', {
  title: { de: 'Strecken', en: 'Tracks' },
  text: { de: 'Gebaute Strecken frei fahren', en: 'Drive the built places' },
  start,
  stop,
  order: 25
});

// The map builder is a page of its own (ui/maps/); its way back opens the main menu again.
const toBuilder = () => location.assign('ui/maps/index.html' + handOn(location.search));
register('build', {
  title: { de: 'Strecken bauen', en: 'Build a track' },
  text: { de: 'Zeichnen und gleich fahren', en: 'Draw one and drive it at once' },
  start: toBuilder,
  order: 26
});
// The browser's own way back may wake this page as it was left: without its menu.
addEventListener('pageshow', (e) => {
  if (e.persisted && current() === 'build') leave();
});

/** A link opens a place past the menu: ?place=<file id>. */
export function openFromLink() {
  const id = query.get('place');
  if (!id) return false;
  if (current() !== 'tracks') return startMode('tracks', id);
  open(id);
  return true;
}

feature('tracks', { attach, open: openFromLink });
