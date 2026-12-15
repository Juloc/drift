import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { catalogue } from '../data/parts.js';
import { classes } from '../data/classes.js';
import { summary, fit, stockBuild } from './build.js';
import { garage } from './cars.js';
import { index, classOf } from './performance.js';

const cars = garage(true),
  slots = catalogue.flatMap((c) => c.slots),
  rank = (id) => classes.findIndex((c) => c.id === id);
const full = slots.reduce((b, s) => fit(b, s.id, s.parts.at(-1).id), stockBuild());

test('the table: D to S, rising, and the same steps as the career’s', () => {
  assert.deepEqual(classes.map((c) => c.id), ['D', 'C', 'B', 'A', 'S']);
  assert.equal(classes[0].from, 0);
  for (let i = 1; i < classes.length; i++) assert.ok(classes[i].from > classes[i - 1].from);
  const career = JSON.parse(readFileSync(new URL('../data/career.json', import.meta.url)));
  assert.deepEqual(classes, career.classes);
});

test('every stock car is a D or a C, the light old ones D and the NSX C; with every best part each one is an S', () => {
  const stock = Object.fromEntries(cars.map((car) => [car.key, classOf(summary(car))]));
  for (const [key, id] of Object.entries(stock)) assert.ok(id === 'D' || id === 'C', key + ' ' + id);
  assert.equal(stock['ae-black'], 'D');
  assert.equal(stock.mx5, 'D');
  assert.equal(stock.nsx, 'C');
  for (const car of cars) assert.equal(classOf(summary(car, full)), 'S', car.key);
});

test('every class can be reached, and a class starts exactly at its step', () => {
  for (const c of classes) assert.equal(classOf({ ratio: c.from / 2, grip: 1.16 }), c.id);
  assert.equal(classOf({ ratio: 199.9, grip: 1.16 }), 'D');
});

test('a better part never lowers the index or the class: each slot stage by stage, on every car, stock and fully built', () => {
  for (const car of cars)
    for (const base of [stockBuild(), full])
      for (const slot of slots) {
        let before = summary(car, fit(base, slot.id, 'stock'));
        for (const part of slot.parts.slice(1)) {
          const now = summary(car, fit(base, slot.id, part.id));
          const where = [car.key, slot.id, part.id].join(' ');
          assert.ok(index(now) >= index(before) - 1e-9, where);
          assert.ok(rank(classOf(now)) >= rank(classOf(before)), where);
          before = now;
        }
      }
});
