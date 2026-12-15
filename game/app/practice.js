// The drift practice ground as a mode of the game: `startPractice()` takes the car from the pass to
// the pad, `stopPractice()` brings it back. The pad is a place like the pass (see `site` in race.js):
// the same car, physics, camera, smoke, score and HUD, on another ground, without the other cars.
// The rules of the exercises are in drills.js, the picture in practice-ground.js.
import { $, frame, clearRoad, sin, cos, atan2, PI } from '../view/world.js';
import { pad, flatGround, buildCourse, layProps, stand, touches, knock, settle, fence, tidy, exercises } from '../sim/drills.js';
import { buildGround } from '../view/practice-ground.js';
import { register } from '../sim/modes.js';
import { there } from '../ui/lobby.js';
import { grounds } from '../view/remote.js';
import { feature } from './registry.js';

let host = null,
  active = false,
  view = null,
  site = null,
  course = null,
  props = null,
  drills = null,
  laps = 0,
  rows = [],
  parked = [],
  moved = false;
const t = (de, en) => (host.de ? de : en);
// What puts everything back: the key F, or on a touch screen (which has no such key) "restart" in the pause panel.
const undo = () => (host.touch ? t('Pause › Neustart', 'Pause › Restart') : 'F');

// race.js hands over what a mode needs: the car, `place` to set it down, the list of other cars,
// the language, `note` for a short message and `travel` to change the place.
export function attach(game) {
  host = game;
}
export const practising = () => active;

const texts = {
  angle: ['20° halten · 5 s', 'Hold 20° · 5 s'],
  donut: ['Zwei Donuts am Pfosten', 'Two donuts at a post'],
  eight: ['Eine saubere Acht', 'One clean figure eight'],
  slalom: ['Slalom ohne Hütchen', 'Slalom without a cone'],
  lap: ['Kurs: eine Runde', 'Course: one lap'],
  marks: ['Kurs: Zonen und Clips', 'Course: zones and clips']
};
const seconds = (time) => time.toFixed(1).replace('.', host.de ? ',' : '.') + ' s';

function build() {
  const origin = { x: 0, y: 0, z: 0 },
    yaw = frame(23).yaw,
    fx = sin(yaw),
    fz = -cos(yaw);
  course = buildCourse(pad);
  grounds.push(() => (active ? { y: origin.y } : null)); // the others stand level on the pad, not on the road under it (remote.js)
  props = layProps(pad, course);
  view = buildGround(pad, course, origin, yaw, props);
  site = {
    open: true,
    // The pad lies where the pass's start grid is, so it has a world of its own on the server (lobby.js). Until the server has said that this
    // page is in it, the place is apart: nobody is drawn and nothing is sent (race.js).
    get apart() {
      return !there('practice');
    },
    ground: flatGround(pad, origin, yaw),
    title: t('Übungsplatz', 'Practice'),
    back: t('Zurück am Start', 'Back at the start'),
    park: [pad.start.s, pad.start.x],
    frame: (s) => view.frame(s, host.driver.x || 0),
    curvature: () => 0,
    stream() {
      view.stream();
      if (moved) view.showProps();
      moved = false;
      panel();
    },
    // The car and everything knocked over go back to their places; a full reset also clears the
    // goals.
    reset(keep = false) {
      host.place(host.driver, pad.start.s, pad.start.x, 0);
      for (const prop of props) stand(prop);
      moved = true;
      if (!keep) {
        drills = exercises(pad, course);
        laps = 0;
      }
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
      let hit = false;
      for (const prop of props) {
        // Only what is near the car can be reached, and only what moves needs moving.
        if (!prop.down) {
          if (Math.abs(prop.x - car.x) > 4 || Math.abs(prop.s - car.s) > 4 || !touches(car, prop)) continue;
          knock(prop, car);
          hit = true;
        }
        if (settle(prop, dt)) {
          fence(prop, pad);
          moved = true;
        }
        // What belongs to an exercise stands up again by itself; the rest waits for F.
        if (prop.drill !== 'course' && prop.drill && tidy(prop, car, dt)) moved = true;
        if (prop.down && !fallen.includes(prop.drill)) fallen.push(prop.drill);
      }
      if (hit) host.note(t(`Umgefahren · ${undo()} stellt alles zurück`, `Knocked over · ${undo()} puts it all back`), 1.4);
      const reached = drills.step(car, dt, fallen);
      for (const id of reached) host.note('✓ ' + t(...texts[id]), 2.6);
      if (reached.length && drills.list.every((e) => e.done)) host.note(t('Alle Übungen geschafft!', 'All exercises done!'), 4);
      // Every finished lap of the course is called out with its time.
      if (drills.run.laps > laps) {
        laps = drills.run.laps;
        const { time, marks } = drills.run.last;
        host.note(t('Runde ', 'Lap ') + seconds(time) + ' · ' + marks + ' / ' + drills.run.of + t(' Zonen und Clips', ' zones and clips'), 4);
      }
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
      whole = e.id !== 'angle' && e.id !== 'donut',
      number = whole ? Math.floor(g.value + 1e-9) : g.value.toFixed(1).replace('.', host.de ? ',' : '.'),
      text = e.id === 'angle' ? number + ' s' : e.id === 'lap' ? number + ' %' : number + ' / ' + g.of;
    if (row.text !== text) row.value.textContent = row.text = text;
    row.li.classList.toggle('done', e.done);
  });
}

// The map: the whole ground from above, the course, what is painted beside it, and the car.
function map(c) {
  const k = 222 / (pad.to - pad.from),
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
    },
    trace = (from, to, out) => {
      c.beginPath();
      for (let i = from; i <= to; i += 2) {
        const p = course.beside(i, out);
        c.lineTo(px(p.x), py(p.s));
      }
    };
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 265, 232);
  c.lineCap = c.lineJoin = 'round';
  c.fillStyle = '#fff5f51c';
  c.strokeStyle = '#fff5f5aa';
  c.lineWidth = 1.5;
  c.beginPath();
  c.roundRect(px(-pad.half), py(pad.to), 2 * pad.half * k, (pad.to - pad.from) * k, 6);
  c.fill();
  c.stroke();
  // The course as a band, the part driven in this run brighter, the zones along its outside.
  c.lineWidth = course.width * k;
  c.strokeStyle = done.lap ? '#ffcb6366' : '#fff5f555';
  trace(0, course.N, 0);
  c.closePath();
  c.stroke();
  if (drills.run.running) {
    c.strokeStyle = '#fff5f5aa';
    trace(0, Math.round(drills.run.part * course.N), 0);
    c.stroke();
  }
  c.lineWidth = 3;
  c.strokeStyle = '#ff6d90';
  for (const z of course.zones) {
    trace(z.from, z.to, z.side * (course.width / 2 - 1));
    c.stroke();
  }
  c.fillStyle = '#ffcb63';
  for (const clip of course.clips) c.fillRect(px(clip.x) - 1.5, py(clip.s) - 1.5, 3, 3);
  const line = [course.beside(0, -course.width / 2), course.beside(0, course.width / 2)];
  c.strokeStyle = '#fff';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(px(line[0].x), py(line[0].s));
  c.lineTo(px(line[1].x), py(line[1].s));
  c.stroke();
  c.lineWidth = 1.2;
  for (const post of pad.posts) ring(post, post.ring, ink('donut'));
  for (const island of [pad.eight.a, pad.eight.b]) ring(island, pad.eight.loop, ink('eight'));
  c.strokeStyle = ink('slalom');
  c.setLineDash([2, 3]);
  c.beginPath();
  c.moveTo(px(pad.slalom.x), py(pad.slalom.cones[0] - 7));
  c.lineTo(px(pad.slalom.x), py(pad.slalom.cones.at(-1) + 7));
  c.stroke();
  c.setLineDash([]);
  const d = host.driver;
  c.save();
  c.translate(px(d.x), py(d.s));
  c.rotate(d.heading - view.frame(0).yaw);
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
  host.note(
    t(`Übungsplatz · ${undo()} stellt das Auto und alles Umgefahrene zurück`, `Practice ground · ${undo()} puts the car and everything knocked over back`),
    6
  );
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

// The main menu lists the ground as a mode of its own (modes.js); leaving the mode brings the pass back.
register('practice', {
  title: { de: 'Übungsplatz', en: 'Practice ground' },
  text: { de: 'Driftkurs, Donuts, Acht und Slalom', en: 'Drift course, donuts, eight and slalom' },
  start: startPractice,
  stop: stopPractice
});

feature('practice', { attach });
