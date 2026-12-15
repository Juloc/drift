// An offline event owns its grid until the player goes back to the menu.
import { feature, on } from './registry.js';
import { current, leave, register } from '../sim/modes.js';
import { makeEvent, speeds } from '../sim/quick.js';
import { rivalStyle } from '../sim/rivals.js';
import { cars } from '../sim/cars.js';
import { raceDisplay } from '../ui/finish.js';
import { vehicle } from '../view/car/fleet.js';
import { $ } from '../view/world.js';
import { loadCourse, openCourse } from './course.js';

let h, display, restartText, saved, course, waiting = false, ticket = 0, raf;
const t = (de, en) => h.de ? de : en;

function countdown() {
  cancelAnimationFrame(raf);
  waiting = true;
  $('restart').textContent = restartText;
  display.reset();
  display.signal(3);
  let last, remaining = 3000;
  function tick(now) {
    if (last && !document.hidden) remaining -= Math.min(250, now - last);
    last = now;
    if (remaining > 0) {
      display.signal(Math.ceil(remaining / 1000));
      display.grid(1 - remaining / 3000);
      raf = requestAnimationFrame(tick);
    } else {
      display.grid(1);
      display.signal(0);
      waiting = false;
      h.start();
    }
  }
  raf = requestAnimationFrame(tick);
}

function eventSite(config, place) {
  const { drift, laps, count } = config;
  course = openCourse(h, config, place);
  const { base, length, start, finish } = course;
  let race;
  return {
    ...base,
    get title() {
      if (drift) return 'Drift · ' + race.left + ' s';
      return finish ? 'Sprint' : t('Runde ', 'Lap ') + race.lap + ' / ' + laps;
    },
    reset(keep) {
      if (keep) return h.recover(h.driver, 0, Math.min(9, h.driver.v));
      race = makeEvent({ length, start, finish, laps, drift, count });
      // Start on the last row so a rival cannot fill the chase camera.
      [...h.enemies, h.driver].forEach((r, i) => {
        const { s, side } = course.slot(i);
        h.place(r, s, side, 0);
        if (r !== h.driver) r.lane = side * 0.75;
      });
      countdown();
    },
    step(dt) {
      if (race.done) return;
      race.step(dt, h.driver, h.enemies, h.points());
      h.count({ rank: race.rank, lap: race.lap });
      if (!race.done) return;
      display.finish(race.standings(), drift, cars.map(c => c.name));
      $('restart').textContent = t('Revanche', 'Rematch');
    }
  };
}

async function start(opts = {}) {
  const id = ++ticket;
  const config = { track: 'pass', car: h.session.model, count: 5, skill: 1, laps: 1, drift: false, time: 'sunset', weather: 'clear', ...opts };
  const { track, count, skill, drift, car } = config;
  waiting = true;
  $('game').classList.add('quick');
  display.signal(null);
  try {
    const grid = h.enemies.slice(0, count).map(r => r.car);
    const spare = cars.map((_, i) => i).filter(i => !grid.some(c => c.model === i));
    const [place, extra] = await Promise.all([
      loadCourse(track),
      Promise.all(spare.slice(0, count - grid.length).map(i => vehicle(i, false))),
      vehicle(car)
    ]);
    if (id !== ticket) return;
    await h.selectCar(car);
    if (id !== ticket) return;
    const bots = grid.concat(extra).map((car, i) => ({ car, i, pace: speeds[skill], style: rivalStyle(i, drift) }));
    saved = h.enemies.splice(0, h.enemies.length, ...bots);
    for (const r of saved) r.car.root.visible = false;
    h.travel(eventSite(config, place));
  } catch (error) {
    if (id !== ticket) return;
    console.error(error);
    leave();
    h.note(t('Start fehlgeschlagen', 'Could not start'));
  }
}

function stop() {
  ticket++;
  cancelAnimationFrame(raf);
  waiting = false;
  display.reset();
  $('restart').textContent = restartText;
  $('game').classList.remove('quick');
  if (saved) {
    for (const r of h.enemies) r.car.root.visible = false;
    h.enemies.splice(0, h.enemies.length, ...saved);
    saved = null;
    course?.dispose();
    course = null;
    h.travel(null);
  }
}

feature('quick', {
  attach(game) {
    h = game;
    restartText = $('restart').textContent;
    display = raceDisplay(h);
    // The gamepad can click a hidden car picker during the countdown.
    $('picker').addEventListener('click', e => {
      if (current() === 'quick') e.stopPropagation();
    }, true);
    register('quick', {
      title: { de: 'Schnellspiel', en: 'Quick play' },
      text: { de: 'Rennen oder Drift gegen 1–7 Bots', en: 'Race or drift against 1–7 bots' },
      order: 1, start, stop
    });
    on('waiting', () => waiting);
    on('sees', r => current() === 'quick' && r.pos.distanceToSquared(h.driver.pos) < 105 ** 2);
    window.addEventListener('keydown', e => {
      if (current() === 'quick' && (/^Digit/.test(e.code) || e.code === 'KeyO' || (waiting && ['KeyR', 'KeyF'].includes(e.code)))) {
        e.stopImmediatePropagation();
      }
    }, true);
  }
});
