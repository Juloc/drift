import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cars, fields, fit, former, geometry, garage, nonCommercial, opponents, saved } from './cars.js';

test('the garage has twelve cars in the agreed order, the packed car first', () => {
  assert.deepEqual(
    cars.map((car) => car.key),
    ['ae-black', 's13', 'r34', 'rx7', 'mx5', '180sx', 'p930', 'sileighty', 'onevia', 'e30', 'nsx', '300zx']
  );
  assert.deepEqual(
    cars.map((car) => !!car.packed),
    cars.map((_, i) => i < 1)
  );
  assert.equal(new Set(cars.map((car) => car.name)).size, cars.length);
  assert.equal(nonCommercial, true);
  assert.deepEqual(
    opponents.map((i) => cars[i].key),
    ['s13', 'rx7', 'r34', 'mx5', 'p930']
  );
});

test('one switch takes the six non-commercial models out, and the rest is a whole garage', () => {
  assert.deepEqual(
    garage(false).map((car) => car.key),
    ['ae-black', 'r34', 'rx7', 'mx5', 'p930', 'nsx']
  );
  assert.deepEqual(
    cars.filter((car) => car.licence).map((car) => [car.key, car.licence]),
    ['s13', '180sx', 'sileighty', 'onevia', 'e30', '300zx'].map((key) => [key, 'by-nc'])
  );
  const { entries } = JSON.parse(readFileSync(fileURLToPath(new URL('../data/credits.json', import.meta.url)), 'utf8'));
  for (const car of cars.filter((car) => !car.packed))
    assert.equal(/NC/.test(entries.find((e) => e.id === 'real-' + car.key).licence), car.licence === 'by-nc', `${car.key}: licence in the credits`);
});

test('every car has every field, with figures a car can have', () => {
  for (const car of cars) {
    for (const key of fields) assert.ok(car[key] !== undefined && car[key] !== '', `${car.key}: ${key}`);
    assert.ok(car.mass > 800 && car.mass < 1800, `${car.key}: mass`);
    assert.ok(car.front > 0.35 && car.front < 0.62, `${car.key}: weight on the front axle`);
    assert.ok(car.base > 2.1 && car.base < 2.9 && car.track > 1.3 && car.track < 1.8, `${car.key}: axles`);
    assert.ok(car.radius > 0.27 && car.radius < 0.37, `${car.key}: wheel radius`);
    assert.ok(car.power > 100 && car.power < 400 && car.peak > 150 && car.peak < 500, `${car.key}: engine`);
    assert.ok(car.final > 3 && car.final < 5 && [4, 6, 8].includes(car.cylinders), `${car.key}: drive`);
    assert.ok([0, 1].includes(car.gearbox) && [1, 2].includes(car.voice), `${car.key}: gearbox and voice`);
    assert.ok(car.pitch > 0.6 && car.pitch < 1.2 && /^[A-Z0-9]{2}$/.test(car.label), `${car.key}: sound and label`);
    assert.ok(['inline', 'six', 'rotary', 'flat'].includes(car.engine), `${car.key}: engine kind`);
    const [front, back, half] = car.size;
    assert.equal(car.size.length, 3);
    assert.ok(front > car.base / 2 && back > car.base / 2, `${car.key}: the bumpers lie outside the axles`);
    assert.ok(half > car.track / 2 && half < car.track / 2 + 0.25, `${car.key}: the body covers the wheels`);
    assert.ok(car.exhaust > car.base / 2 && car.exhaust < back + 0.15, `${car.key}: the pipes end at the tail`);
    assert.equal(!!car.tuned, !!car.packed);
    assert.match(car.file, car.packed ? /^assets\/cars\/[a-z0-9-]+\.json$/ : /^assets\/cars\/real\/[a-z0-9-]+\.glb$/);
  }
});

test('the files the table names exist', (t) => {
  const missing = cars.filter((car) => !existsSync(fileURLToPath(new URL('../' + car.file, import.meta.url))));
  // The real models come in one by one; a car whose model is not there yet is named here, not failed.
  if (missing.length) t.diagnostic('no model yet: ' + missing.map((car) => car.file).join(', '));
  assert.ok(missing.every((car) => !car.packed));
});

test('every car whose model is there has its entry in the credits, under the id the pass lists', () => {
  const at = (path) => fileURLToPath(new URL('../' + path, import.meta.url));
  const { entries } = JSON.parse(readFileSync(at('data/credits.json'), 'utf8'));
  for (const car of cars.filter((car) => existsSync(at(car.file)))) {
    const entry = entries.find((e) => e.id === (car.packed ? '' : 'real-') + car.key);
    assert.ok(entry?.file.includes('game/' + car.file), `${car.key}: credits entry with its file`);
  }
});

test('the wheel pivots of a loaded model win over the table', () => {
  const table = geometry(2);
  assert.deepEqual(table, { base: cars[2].base, track: cars[2].track, radius: cars[2].radius });
  fit(2, { base: 2.5, track: 1.5, radius: 0.3 });
  assert.deepEqual(geometry(2), { base: 2.5, track: 1.5, radius: 0.3 });
  fit(2, table);
  assert.deepEqual(geometry(3), { base: cars[3].base, track: cars[3].track, radius: cars[3].radius });
});

test('a kept car is found by its key or by its old row, and a car that is gone gives the fallback', () => {
  for (const [i, car] of cars.entries()) assert.equal(saved(car.key), i, car.key);
  // the table of thirteen: every old row but the M3's leads to the same car of today
  for (const [old, key] of former.entries()) assert.equal(saved(String(old)), key === 'bmw-m3' ? 0 : cars.findIndex((car) => car.key === key), key);
  assert.equal(former.filter((key) => !cars.some((car) => car.key === key)).join(), 'bmw-m3');
  for (const raw of ['bmw-m3', '1', null, undefined, '', '13', '99', '-1', 'NaN', 'no-such-car', '180', '300', {}]) {
    assert.equal(saved(raw), 0, String(raw));
    assert.equal(saved(raw, 4), 4, String(raw));
  }
  assert.equal(saved(2), cars.findIndex((car) => car.key === 's13'));
});
