// Standalone events use the same unwrapped distance and drift scoring as the pass.
import { newScore, scoreStep } from './score.js';

export const speeds = [0.72, 0.9, 1.04];
export const driftSeconds = 60;

export function makeEvent({ length, start, finish, laps, drift, count }) {
  const end = finish ?? start + length * laps;
  const cars = Array.from({ length: count + 1 }, () => ({ ...newScore(), finish: null, s: 0 }));
  let clock = 0, done = false;
  function step(dt, player, rivals, points) {
    if (done) return;
    clock += dt;
    for (let i = 0; i < cars.length; i++) {
      const row = cars[i], car = i ? rivals[i - 1] : player;
      if (row.finish !== null) continue;
      if (i) Object.assign(row, scoreStep(row, car, dt));
      else row.score = points;
      row.s = car.s;
      if (!drift && car.s >= end) row.finish = clock;
    }
    done = drift ? clock + 1e-8 >= driftSeconds : cars[0].finish !== null;
  }
  function compare(a, b) {
    if (drift) return b.score - a.score;
    if (a.finish !== null || b.finish !== null) return (a.finish ?? Infinity) - (b.finish ?? Infinity);
    return b.s - a.s;
  }
  return {
    step,
    get done() { return done; },
    get rank() { return 1 + cars.filter((c) => compare(c, cars[0]) < 0).length; },
    get lap() { return Math.min(laps, Math.max(1, 1 + Math.floor((cars[0].s - start) / length))); },
    get left() { return Math.max(0, Math.ceil(driftSeconds - clock)); },
    get bestBot() { return Math.max(...cars.slice(1).map((c) => c.score)); }
  };
}
