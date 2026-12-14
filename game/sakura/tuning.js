import { cars, former } from './cars.js';
import { apply, clean, stockBuild } from './workshop/build.js';

// What the player fitted in the workshop, one build per car (workshop/build.js), kept under the car's key.
// A setup of the garage before the workshop (sakura.tune.<number>, the car's row in the table of that time) is read once and stays where it is.
const builds = new Map();
export function build(id) {
  if (!builds.has(id)) {
    let raw = null;
    try {
      raw = JSON.parse(localStorage.getItem('sakura.build.' + cars[id].key) ?? localStorage.getItem('sakura.tune.' + former.indexOf(cars[id].key)));
    } catch {}
    builds.set(id, clean(raw, cars[id]));
  }
  return builds.get(id);
}
export function keep(id, next) {
  builds.set(id, clean(next, cars[id]));
  try {
    localStorage.setItem('sakura.build.' + cars[id].key, JSON.stringify(builds.get(id)));
  } catch {}
}
// The figures the physics reads: the player's car with its build, a bot car with the angle kit and nothing else.
export const settings = (id) => apply(cars[id], build(id));
const bot = { ...stockBuild(), parts: { steering: 'angle2' } };
export const rival = (id) => apply(cars[id], bot);

export function spool(engine, setup, dt, throttle, free) {
  const rpm = engine.rpm / engine.spec.limit;
  const target = setup.boost * Math.min(1, Math.max(0, (rpm - 0.19) / setup.spool)) * throttle * (free ? 0.73 : 1);
  engine.boost += (target - engine.boost) * (1 - Math.exp(-dt * (target < engine.boost ? 13 : setup.lag)));
  return 1 + 0.29 * engine.boost;
}
