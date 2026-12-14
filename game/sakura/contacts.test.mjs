import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveContact } from './contact.js';
import { dynamics } from './dynamics.js';
import { cars } from './cars.js';
import { apply } from './workshop/build.js';

test('both following AI cars can pass a stopped car at the starting bend', () => {
  const bots = [1, 3, 2, 4, 6].map((model, i) => ({ i, car: { model } }));
  let hits = 0;
  const { driver, place, integrate, pilot, contacts } = dynamics(
    { model: 0, assist: true, automatic: true },
    bots,
    () => hits++
  );
  place(driver, 23, 1.57, 0);
  for (const b of bots) {
    b.lane = [-1.42, 1.54, -1.47, 1.62, -1.39][b.i];
    place(
      b,
      23 + [24, 39, 55, -39, -60][b.i],
      [-0.62, 1.46, -1.54, -1.36, 1.77][b.i],
      b.i < 3 ? 15.7 : 17.4,
      b.i === 0 ? 0.34 : 0
    );
  }
  for (let i = 0; i < 180 * 7; i++) {
    integrate(driver, { steer: 0, gas: 0, hand: 1, brake: 0 }, 1 / 180);
    for (const b of bots) integrate(b, pilot(b, 1 / 180), 1 / 180);
    contacts();
  }
  assert.equal(hits, 0);
  assert.ok(bots.every((b) => b.s > driver.s + 6));
});

function car(x, z, speed) {
  return {
    cfg: { length: 2, half: 1, offset: 0, mass: 1000, inertia: 1600 },
    pos: { x, y: 0, z },
    heading: 0,
    vx: 0,
    vz: -speed,
    rate: 0
  };
}

test('a straight rear-end hit conserves momentum, loses energy and causes no spin', () => {
  const a = car(0, 0, 26),
    b = car(0, -3.95, 12);
  assert.equal(resolveContact(a, b), 14);
  assert.equal(a.vz + b.vz, -38);
  assert.ok(a.vz ** 2 + b.vz ** 2 < 26 ** 2 + 12 ** 2);
  assert.equal(a.rate, 0);
  assert.equal(b.rate, 0);
  assert.equal(resolveContact(a, b), undefined);
});

test('mirrored glancing impacts produce opposite yaw and no energy gain', () => {
  const spin = [];
  for (const side of [1, -1]) {
    const a = car(0, 0, 28),
      b = car(1.48 * side, -3.95, 11);
    resolveContact(a, b);
    assert.ok(a.vz ** 2 + b.vz ** 2 + 1.6 * (a.rate ** 2 + b.rate ** 2) < 28 ** 2 + 11 ** 2);
    spin.push(a.rate);
  }
  assert.ok(Math.abs(spin[0]) > 0.1);
  assert.equal(spin[0], -spin[1]);
});

test('three cars separate after a shunt, recovery skips occupied road', () => {
  // three R34 nose to tail, each 5 cm into the next
  const model = cars.findIndex((car) => car.key === 'r34'),
    gap = cars[model].size[0] + cars[model].size[1] - 0.05;
  const bots = [
    { car: { model }, i: 0 },
    { car: { model }, i: 1 }
  ];
  const { driver, place, contacts, recoverCar } = dynamics({ model }, bots, () => {});
  place(driver, 30, 0, 19);
  place(bots[0], 30 + gap, 0, 12);
  place(bots[1], 30 + 2 * gap, 0, 9);
  for (let i = 0; i < 4; i++) contacts();
  for (let r of bots) assert.ok(Number.isFinite(r.v) && Math.abs(r.rate) < 3);
  assert.ok(bots[0].s - driver.s > gap && bots[1].s - bots[0].s > gap);
  recoverCar(driver, 0, 8);
  assert.ok(bots.every((r) => driver.pos.distanceTo(r.pos) > 6));
});

test('steering and track upgrades change the tyre contacts without changing the next stock car', () => {
  const { driver, place, retune, integrate } = dynamics({ model: 0, assist: false }, [], () => {});
  const run = (wide) => {
    place(driver, 23, 0, 0);
    if (wide) retune(driver, apply(cars[0], { v: 2, parts: { body: 'wide', steering: 'angle2' }, tune: {} }));
    for (let i = 0; i < 140; i++) integrate(driver, { steer: 1, gas: 0, brake: 1, hand: 1 }, 1 / 180);
    return [(driver.steer * 180) / Math.PI, driver.rubber[1].b, driver.cfg.half];
  };
  const kit = run(true),
    stock = run(false);
  assert.equal(Math.round(kit[0]), 60);
  assert.equal(Math.round(stock[0]), 38);
  assert.ok(Math.abs(kit[1] - stock[1] - 0.075) < 1e-6);
  assert.ok(Math.abs(kit[2] - stock[2] - 0.095) < 1e-6);
});
