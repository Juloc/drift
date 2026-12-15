// Two players at one screen, the parts without a page (split.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { split, share, missing, bigEnough, hudScale, trade, WHO, lapStep, behind, placeOf } from './split.js';
import { dynamics } from './dynamics.js';

test('split: a wide window is shared side by side, a tall one stacked, a small one not at all', () => {
  assert.deepEqual(split(1920, 1080), { stacked: false, views: [[0, 0, 960, 1080], [960, 0, 960, 1080]] });
  assert.deepEqual(split(1280, 720), { stacked: false, views: [[0, 0, 640, 720], [640, 0, 640, 720]] });
  assert.deepEqual(split(1081, 1920), { stacked: true, views: [[0, 0, 1081, 960], [0, 960, 1081, 960]] });
  assert.deepEqual(split(1921, 1080).views, [[0, 0, 960, 1080], [960, 0, 961, 1080]], 'an odd width loses no pixel');
  assert.equal(split(812, 375), null, 'a phone on its side');
  assert.equal(split(375, 812), null, 'a phone upright');
  assert.equal(split(959, 700), null, 'a wide window one pixel too narrow');
  assert.equal(split(959, 1080).stacked, true, 'taller than wide: stacked');
  assert.equal(split(700, 959), null, 'a tall window one pixel too low');
  assert.equal(split(0, 0), null);
  assert.equal(split(NaN, 900), null);
  for (const [w, h] of [[1920, 1080], [1280, 720], [1080, 1920], [3440, 1440]]) {
    const { views } = split(w, h);
    assert.equal(views[0][2] * views[0][3] + views[1][2] * views[1][3], w * h, 'the two pictures fill the window');
  }
});

test('split: a window that became too small is still shared, and the mode says what is missing', () => {
  assert.deepEqual(share(800, 600).views, [[0, 0, 400, 600], [400, 0, 400, 600]]);
  assert.equal(share(600, 800).stacked, true);
  assert.deepEqual(share(1920, 1080), split(1920, 1080));
  assert.equal(missing(1920, 1080, 0), 'pad');
  assert.equal(missing(1920, 1080, 1), null);
  assert.equal(missing(1920, 1080, 2), null);
  assert.equal(missing(812, 375, 2), 'screen');
  assert.equal(missing(812, 375, 0), 'screen', 'the screen is named first: a pad would not help');
  assert.equal(bigEnough(1920, 1080), true);
  assert.equal(bigEnough(1080, 1920), true);
  assert.equal(bigEnough(844, 390), false, 'a phone never shows the mode');
  assert.equal(bigEnough(390, 844), false);
  assert.equal(bigEnough(1024, 768), true, 'a tablet does');
});

test('split: each HUD keeps the scale rule of the pass', () => {
  assert.equal(hudScale(1350, 941), 1);
  assert.ok(Math.abs(hudScale(960, 1080) - 960 / 1350) < 1e-12);
  assert.ok(Math.abs(hudScale(1920, 540) - 540 / 941) < 1e-12);
});

test('split: two cars trade what they do, not who they are, and trading twice changes nothing', () => {
  const pos1 = { x: 1 }, pos2 = { x: 2 };
  const a = { i: -1, s: 23, pos: pos1, control: { steer: 0.5 }, impact: 0.2 };
  const b = { i: 9, human: true, car: { model: 4 }, own: { automatic: false }, s: 480, pos: pos2, control: { steer: -1 }, lastMark: 'm' };
  const before = [{ ...a }, { ...b }];
  trade(a, b);
  assert.deepEqual([a.i, a.human, a.car, a.own], [-1, undefined, undefined, undefined]);
  assert.deepEqual([b.i, b.human, b.car.model, b.own.automatic], [9, true, 4, false]);
  assert.equal(a.s, 480);
  assert.equal(a.pos, pos2, 'the things themselves are handed over, not copies');
  assert.equal(a.control.steer, -1);
  assert.equal(a.lastMark, 'm');
  assert.equal(a.impact, undefined, 'what only one of them had goes over too');
  assert.equal(b.s, 23);
  assert.equal(b.impact, 0.2);
  assert.equal(b.lastMark, undefined);
  trade(a, b);
  assert.deepEqual(Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)), before[0]);
  assert.deepEqual(Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)), before[1]);
  for (const key of ['car', 'human', 'own', 'i']) assert.ok(WHO.includes(key));
});

test('split: laps are counted at the line, and the lap time starts again', () => {
  const track = { length: 1000, start: 23 };
  let p = { lap: 1, lapTime: 0 };
  p = lapStep(p, 500, 0.5, track);
  assert.deepEqual(p, { lap: 1, lapTime: 0.5, crossed: 0 });
  p = lapStep(p, 1022.9, 0.5, track);
  assert.equal(p.lap, 1);
  p = lapStep(p, 1023, 0.25, track);
  assert.deepEqual(p, { lap: 2, lapTime: 0, crossed: 1.25 });
  p = lapStep(p, 1024, 0.25, track);
  assert.deepEqual(p, { lap: 2, lapTime: 0.25, crossed: 0 }, 'the line counts once');
  assert.equal(lapStep({ lap: 3, lapTime: 80 }, 3023, 0.1, track).lap, 4);
  assert.equal(behind(3023, 2950), 73);
  assert.equal(behind(10, 20), 0);
  assert.equal(placeOf(100, [50, 150, 200]), 3);
  assert.equal(placeOf(300, [50, 150, 200]), 1);
});

test('split: a second player drives a car that is not the first one with the pass own physics: no bot pilot, own gearbox, hits told to that player', () => {
  const session = { model: 1, assist: true, automatic: true };
  const second = { i: 9, human: true, car: { model: 4 }, own: { assist: true, automatic: false } };
  const cars = [second];
  const told = { first: 0, second: 0 };
  second.onHit = () => told.second++;
  const { driver, place, integrate, contacts } = dynamics(session, cars, () => told.first++);
  place(driver, 23, -1.75, 0);
  place(second, 23, 1.75, 0);
  assert.equal(second.model, 4);
  const free = { steer: 0, gas: 1, brake: 0, hand: 0 };
  for (let i = 0; i < 180 * 5; i++) {
    integrate(driver, free, 1 / 180);
    integrate(second, free, 1 / 180);
    contacts();
  }
  assert.ok(driver.v > 10 && second.v > 10, `both pull away from a standing start: ${driver.v.toFixed(1)}, ${second.v.toFixed(1)}`);
  assert.ok(driver.motor.gear > 1, 'the first shifts by itself');
  assert.equal(second.motor.gear, 1, 'the second has a manual gearbox of its own and stays in first');
  // reverse is a thing of people, not of bots: the second player can back up
  place(second, 23, 1.75, 0);
  for (let i = 0; i < 180 * 3; i++) integrate(second, { steer: 0, gas: 0, brake: 1, hand: 0 }, 1 / 180);
  assert.ok(second.reverse && second.forward < -1, 'the second player reverses on the brake');
  // side by side, steering into each other: both are told about the hit, each on their own line
  place(driver, 60, -1.2, 22);
  place(second, 60, 1.2, 22);
  for (let i = 0; i < 180 * 3 && !(told.first && told.second); i++) {
    integrate(driver, { steer: 0.6, gas: 0.6, brake: 0, hand: 0 }, 1 / 180);
    integrate(second, { steer: -0.6, gas: 0.6, brake: 0, hand: 0 }, 1 / 180);
    contacts();
  }
  assert.ok(told.first > 0, 'the first player hears of the contact');
  assert.ok(told.second > 0, 'the second player hears of it too');
});
