import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeEvent, driftSeconds, speeds } from './quick.js';
import { dynamics } from './dynamics.js';
import { passLane, rivalStyle } from './rivals.js';
import { opponents } from './cars.js';
import { ground, layout } from './place/build.mjs';

const setup = { length: 500, start: 45, laps: 2, count: 2 };
test('a standing grid does not count the first crossing and finish order survives reversing', () => {
  const race = makeEvent(setup);
  const step = (s, a, b) => race.step(1 / 180, { s }, [{ s: a }, { s: b }], 0);
  step(45, 50, 30);
  assert.equal(race.lap, 1);
  assert.equal(race.rank, 2);
  step(545, 1045, 555);
  assert.equal(race.lap, 2);
  assert.ok(!race.done);
  step(1045, 80, 999);
  assert.ok(race.done);
  assert.equal(race.rank, 2);
  step(2, 1, 1);
  assert.equal(race.rank, 2);
});

test('sprint finishes at the last gate with seven opponents', () => {
  const race = makeEvent({ ...setup, count: 7, finish: 463 });
  const rivals = Array(7).fill({ s: 462 });
  race.step(0.01, { s: 30 }, rivals, 0);
  assert.equal(race.rank, 8);
  race.step(0.01, { s: 463 }, rivals, 0);
  assert.ok(race.done);
  assert.equal(race.rank, 1);
});

test('a drift event compares actual drift points and expires after 60 seconds', () => {
  const race = makeEvent({ ...setup, drift: true, count: 1 });
  const rivals = [{ s: 1, v: 20, forward: 18, impact: 0, slip: 0.4, skidding: 4 }];
  for (let i = 0; i < driftSeconds * 180 - 1; i++) race.step(1 / 180, { s: 1500 }, rivals, 0);
  assert.ok(!race.done && race.bestBot > 0);
  assert.equal(race.rank, 2);
  race.step(1 / 180, { s: 1500 }, rivals, 1000000);
  assert.equal(race.rank, 1);
  assert.ok(race.done);
});

test('a pilot drives a complete lap and a downhill sprint on the selected ground', () => {
  for (const id of ['harbour-ring', 'maple-descent']) {
    const file = new URL('../data/places/' + id + '.json', import.meta.url);
    const place = JSON.parse(readFileSync(file, 'utf8'));
    const course = layout(place);
    const end = place.closed ? place.startS + course.line.length : place.gates.at(-1).s;
    const bot = { car: { model: opponents[0] }, i: 0, style: rivalStyle(0), pace: speeds[1], lane: 1.2 };
    const game = dynamics({ model: 0, assist: true, automatic: true }, [bot], () => {});
    game.setGround(ground(course));
    game.place(game.driver, place.grid[6].s, place.grid[6].side, 0);
    game.place(bot, place.grid[0].s, place.grid[0].side, 0);
    const dt = 1 / 180;
    for (let i = 0; i < 180 * 90 && bot.s < end; i++) game.integrate(bot, game.pilot(bot, dt), dt);
    assert.ok(bot.s >= end, id + ' pilot did not reach the finish');
  }
});

test('within-step finishes use crossing order and unfinished rivals have distance only', () => {
  const race = makeEvent({ ...setup, finish: 100 });
  race.step(1, { s: 98 }, [{ s: 99 }, { s: 70 }], 10);
  race.step(1, { s: 101 }, [{ s: 102 }, { s: 73.1 }], 11);
  const rows = race.standings();
  assert.deepEqual(rows.map(r => r.index), [1, 0, 2]);
  assert.equal(race.rank, 2);
  assert.ok(rows[0].time < rows[1].time);
  assert.equal(rows[2].time, null);
  assert.equal(rows[2].remaining, 27);
  assert.equal(rows[1].score, 11);
});

test('passing leaves room for a third car and stays inside the usable road', () => {
  const r = { x: 0 }, leader = { i: 1, x: 0 };
  const traffic = [{ car: { x: 2.8 }, d: 1, clearance: 2.7 }];
  const lane = passLane(r, leader, traffic, 2.8, 3.2, 1);
  assert.ok(lane < -2.7 && lane >= -3.2);
  assert.ok(passLane(r, leader, [], 2.8, 3.2, 1) < 0);
  assert.equal(passLane(r, leader, [], 2.8, 2.1, 1), r.x);
});

test('a rematch keeps driver preferences and drift raises the intended angle', () => {
  for (let i = 0; i < 7; i++) {
    assert.deepEqual(rivalStyle(i), rivalStyle(i));
    assert.ok(rivalStyle(i, true).angle > rivalStyle(i).angle);
  }
  assert.equal(new Set(Array.from({ length: 7 }, (_, i) => rivalStyle(i).name)).size, 7);
});
