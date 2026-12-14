// The drift practice ground as a mode of the game: `startPractice()` takes the car from the pass to
// the pad, `stopPractice()` brings it back. The pad is a place like the pass (see `site` in race.js):
// the same car, physics, camera, smoke, score and HUD, on another ground, without the other cars.
// The rules of the exercises are in drills.js, the picture in practice-ground.js.
import { $, frame, clearRoad, sin, cos, atan2, PI } from './world.js';
import { pad, flatGround, layCones, stand, touches, knock, settle, fence, tidy, exercises, polar } from './drills.js';
import { buildGround } from './practice-ground.js';

let host = null,
  active = false,
  view = null,
  site = null,
  cones = null,
  drills = null,
  rows = [],
  parked = [],
  moved = false;
const t = (de, en) => (host.de ? de : en);

// race.js hands over what a mode needs: the car, `place` to set it down, the list of other cars,
// the language, `note` for a short message and `travel` to change the place.
export function attach(game) {
  host = game;
}
export const practising = () => active;

const texts = {
  angle: ['20° halten · 5 s', 'Hold 20° · 5 s'],
  donut: ['Zwei Donuts im Kreis', 'Two donuts in the ring'],
  eight: ['Eine saubere Acht', 'One clean figure eight'],
  slalom: ['Slalom ohne Hütchen', 'Slalom without a cone'],
  corner: ['Kurve: Zonen und Clip', 'Corner: zones and clip']
};

function build() {
  const origin = { x: 0, y: 0, z: 0 },
    yaw = frame(23).yaw,
    fx = sin(yaw),
    fz = -cos(yaw);
  cones = layCones(pad);
  view = buildGround(pad, origin, yaw, cones);
  site = {
    open: true,
    ground: flatGround(pad, origin, yaw),
    title: t('Übungsplatz', 'Practice ground'),
    back: t('Zurück am Start', 'Back at the start'),
    park: [pad.start.s, pad.start.x],
    frame: (s) => view.frame(s, host.driver.x || 0),
    curvature: () => 0,
    stream() {
      view.stream();
      if (moved) view.showCones();
      moved = false;
      panel();
    },
    // The car and the cones go back to their places; a full reset also clears the goals.
    reset(keep = false) {
      host.place(host.driver, pad.start.s, pad.start.x, 0);
      for (const cone of cones) stand(cone);
      moved = true;
      if (!keep) drills = exercises(pad);
    },
    step(dt) {
      const d = host.driver,
        car = {
          s: d.s,
          x: d.x,
          yaw: atan2(sin(d.heading - yaw), cos(d.heading - yaw)),
          slip: d.slip,
          v: d.v,
          skid: d.skidding,
          hit: d.impact > 0,
          vx: d.vz * fx - d.vx * fz,
          vs: d.vx * fx + d.vz * fz,
          length: d.cfg.length,
          half: d.cfg.half,
          offset: d.cfg.offset
        },
        fallen = [];
      for (const cone of cones) {
        if (!cone.down && touches(car, cone)) {
          knock(cone, car);
          host.note(t('Hütchen umgefahren', 'Cone down'), 1.2);
        }
        if (settle(cone, dt)) {
          fence(cone, pad);
          moved = true;
        }
        if (tidy(cone, car, dt)) moved = true;
        if (cone.down) fallen.push(cone.drill);
      }
      const reached = drills.step(car, dt, fallen);
      for (const id of reached) host.note('✓ ' + t(...texts[id]), 2.6);
      if (reached.length && drills.list.every((e) => e.done)) host.note(t('Alle Übungen geschafft!', 'All exercises done!'), 4);
    },
    map
  };
  $('drillsTitle').textContent = t('Übungen', 'Exercises');
  rows = exercises(pad).list.map((e) => {
    const li = document.createElement('li'),
      name = document.createElement('span'),
      value = document.createElement('span');
    name.textContent = t(...texts[e.id]);
    li.append(name, value);
    $('goals').append(li);
    return { li, value, text: '' };
  });
}

// The glass panel: each goal with how far it is, ticked when reached.
function panel() {
  drills.list.forEach((e, i) => {
    const g = e.goal,
      row = rows[i],
      whole = e.id === 'eight' || e.id === 'slalom' || e.id === 'corner',
      number = whole ? Math.floor(g.value + 1e-9) : g.value.toFixed(1).replace('.', host.de ? ',' : '.'),
      text = e.id === 'angle' ? number + ' s' : number + ' / ' + g.of;
    if (row.text !== text) row.value.textContent = row.text = text;
    row.li.classList.toggle('done', e.done);
  });
}

// The map: the whole pad from above, what is painted on it, the cones and the car.
function map(c) {
  const k = 1.36,
    px = (x) => 132.5 + x * k,
    py = (s) => 116 + ((pad.from + pad.to) / 2 - s) * k,
    done = Object.fromEntries(drills.list.map((e) => [e.id, e.done])),
    ink = (id) => (done[id] ? '#ffcb63' : '#fff5f5b0'),
    ring = (p, radius, colour, dash = []) => {
      c.strokeStyle = colour;
      c.setLineDash(dash);
      c.beginPath();
      c.arc(px(p.x), py(p.s), radius * k, 0, PI * 2);
      c.stroke();
    };
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 265, 232);
  c.lineWidth = 2;
  c.lineCap = 'round';
  c.fillStyle = '#fff5f522';
  c.strokeStyle = '#fff5f5cc';
  c.beginPath();
  c.roundRect(px(-pad.half), py(pad.to), 2 * pad.half * k, (pad.to - pad.from) * k, 7);
  c.fill();
  c.stroke();
  c.lineWidth = 1.5;
  for (const radius of pad.circle.rings) ring(pad.circle, radius, ink('donut'));
  for (const m of [pad.eight.a, pad.eight.b]) ring(m, 8.5, ink('eight'), [3, 3]);
  c.setLineDash([]);
  const co = pad.corner,
    bow = (radius, from, to, colour, width) => {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.beginPath();
      c.arc(px(co.x), py(co.s), radius * k, (-from * PI) / 180, (-to * PI) / 180, true);
      c.stroke();
    };
  bow(co.line, 0, 180, ink('corner'), 1.5);
  for (const [a, b] of co.zones) bow((co.zone[0] + co.zone[1]) / 2, a, b, '#ff6d90', 5);
  const clip = polar(co, co.clip.r, co.clip.at);
  c.fillStyle = '#ff6d90';
  c.fillRect(px(clip.x) - 3, py(clip.s) - 2, 6, 4);
  c.strokeStyle = ink('slalom');
  c.lineWidth = 1.5;
  c.setLineDash([3, 3]);
  c.beginPath();
  c.moveTo(px(pad.slalom.x), py(pad.slalom.cones[0] - 7));
  c.lineTo(px(pad.slalom.x), py(pad.slalom.cones.at(-1) + 7));
  c.stroke();
  c.setLineDash([]);
  c.strokeStyle = '#fff5f5b0';
  c.strokeRect(px(pad.start.x) - 3, py(pad.start.s) - 5, 6, 10);
  for (const cone of cones) {
    c.fillStyle = cone.down ? '#ffae8766' : '#ffae87';
    c.beginPath();
    c.arc(px(cone.x), py(cone.s), cone.tall ? 3 : 2.2, 0, PI * 2);
    c.fill();
  }
  const d = host.driver;
  c.save();
  c.translate(px(d.x), py(d.s));
  c.rotate(d.heading - view.frame(0).yaw);
  c.scale(0.5, 0.5);
  c.fillStyle = '#fff';
  c.strokeStyle = '#ff4282';
  c.lineWidth = 5;
  c.lineJoin = 'round';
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

export function startPractice() {
  if (!host || active) return;
  if (!view) build();
  active = true;
  // The other cars are off: out of the field, out of sight.
  parked = host.enemies.splice(0);
  for (const r of parked) r.car.root.visible = false;
  clearRoad();
  view.root.visible = true;
  $('drills').hidden = false;
  $('game').classList.add('practice');
  host.travel(site);
  host.note(t('Übungsplatz · F stellt Auto und Hütchen zurück', 'Practice ground · F puts the car and the cones back'), 6);
}

export function stopPractice() {
  if (!active) return;
  active = false;
  host.enemies.push(...parked);
  parked = [];
  view.root.visible = false;
  $('drills').hidden = true;
  $('game').classList.remove('practice');
  host.travel(null);
}
