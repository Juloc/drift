// The place files of this folder: each is what the builder writes, a place by the format, readable by the server,
// and passes the road checks. And the Sakura pass, written as a place, gives the pass's own track file again:
// the format carries the real pass.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { strip, validate, serverReads, GENERATED } from './place.mjs';
import { at, check, compile, crossings, figures, passes, sample } from './geometry.mjs';
import { FOLDER, files, read, written } from './compile.mjs';
import { point as roadPoint, lengthM } from '../sakura/road.js';

const { hypot, abs } = Math;
const all = files();

test('places: the folder has the pass and three examples: a run from A to B, a circuit and a ground', () => {
  assert.deepEqual(all, ['car-park-eight.json', 'harbour-ring.json', 'maple-descent.json', 'sakura-pass.json']);
  const kinds = Object.fromEntries(all.map((f) => [f, [read(f).kind, read(f).closed]]));
  assert.deepEqual(kinds, { 'car-park-eight.json': ['ground', true], 'harbour-ring.json': ['circuit', true], 'maple-descent.json': ['pass', false], 'sakura-pass.json': ['pass', true] });
  assert.equal(new Set(all.map((f) => read(f).id)).size, all.length, 'every place has its own id');
});

for (const file of all)
  test(`places: ${file} is what the builder writes, is a place, is readable by the server and passes the checks`, () => {
    const place = read(file);
    assert.equal(readFileSync(join(FOLDER, file), 'utf8'), written(place), 'run: node game/maps/compile.mjs');
    assert.deepEqual(validate(place), []);
    assert.deepEqual(serverReads(place), []);
    for (const k of GENERATED) assert.ok(k in place, k);
    const issues = check(strip(place));
    assert.ok(passes(issues), issues.filter((i) => i.level === 'error').map((i) => i.text).join(' | '));
    assert.deepEqual(issues.filter((i) => i.level === 'warning').map((i) => i.text), []);
  });

test('places: the descent falls from A to B, the circuit is flat and closed, the car park is a figure eight on its ground', () => {
  const descent = read('maple-descent.json'),
    d = figures(sample(descent.points, false));
  assert.ok(d.length > 500 && d.length < 1000, 'short: ' + d.length);
  assert.ok(d.drop < -50, 'downhill: ' + d.drop);
  assert.ok(d.corners >= 5);
  assert.ok(d.tightest.radius > 9 && d.tightest.radius < 16, 'its hairpins: ' + d.tightest.radius);
  assert.equal(descent.gates[0].s, descent.startS);
  assert.ok(descent.gates.at(-1).s < descent.loopLength && descent.gates.at(-1).s > descent.loopLength - 40, 'the finish is the last gate');

  const ring = read('harbour-ring.json'),
    r = figures(sample(ring.points, true));
  assert.ok(r.length > 400 && r.length < 700, 'small: ' + r.length);
  assert.equal(r.high - r.low, 0);
  assert.deepEqual(crossings(sample(ring.points, true)), []);

  const park = read('car-park-eight.json'),
    line = sample(park.points, true),
    cross = crossings(line);
  assert.equal(cross.length, 1);
  assert.ok(hypot(cross[0].x, cross[0].z) < 0.5, 'the eight crosses in the middle');
  assert.deepEqual(park.bounds, [[-62, -42], [62, -42], [62, 42], [-62, 42]], 'the bounds are the ground');
  for (const g of park.gates) for (const s of [cross[0].s1, cross[0].s2]) assert.ok(abs(g.s - s) > 15, 'no gate at the crossing');
  for (const z of [descent, ring, park]) assert.ok(z.zones.length >= 2 && z.clips.length >= 2 && z.objects.length >= 10);
});

// ---- The Sakura pass ----

const track = JSON.parse(readFileSync(join(FOLDER, '../sakura/track.json'), 'utf8')),
  pass = read('sakura-pass.json'),
  made = compile(strip(pass));
let worst = {};
const within = (name, a, b, by) => {
  const d = abs(a - b);
  worst[name] = Math.max(worst[name] ?? 0, d);
  assert.ok(d <= by, `${name}: ${a} is not within ${by} of ${b}`);
};

test('the pass as a place: its line is the road the page draws, to 2 cm', () => {
  const line = sample(pass.points, true);
  within('length', line.length, lengthM, 0.02);
  let far = 0;
  for (let s = 0; s < lengthM; s += 0.5) {
    const a = at(line, s),
      b = roadPoint(s);
    far = Math.max(far, hypot(a.x - b.x, a.y - b.y, a.z - b.z));
  }
  assert.ok(far < 0.02, 'furthest from the page\'s road: ' + far);
  worst.line = far;
});

test('the pass as a place: compiling it gives track.json again: id, laps, loop length, start, bounds, 8 gates, 8 slots, the centre line', () => {
  for (const k of ['id', 'name', 'laps', 'closed', 'halfWidth', 'startS', 'bounds']) assert.deepEqual(made[k], track[k], k);
  within('loopLength', made.loopLength, track.loopLength, 0.02);
  assert.equal(made.gates.length, track.gates.length);
  made.gates.forEach((g, i) => {
    const t = track.gates[i];
    within('gate s', g.s, t.s, 0.011);
    for (const end of ['a', 'b']) for (const c of [0, 1]) within('gate end', g[end][c], t[end][c], 0.03);
    for (const c of [0, 1]) within('gate direction', g.d[c], t.d[c], 0.002);
  });
  assert.equal(made.grid.length, track.grid.length);
  made.grid.forEach((slot, i) => {
    const t = track.grid[i];
    assert.equal(slot.s, t.s);
    assert.equal(slot.side, t.side);
    within('slot place', slot.x, t.x, 0.03);
    within('slot place', slot.z, t.z, 0.03);
    within('slot heading', slot.h, t.h, 0.002);
  });
  assert.equal(made.centre.length, track.centre.length);
  made.centre.forEach((p, i) => {
    within('centre', p[0], track.centre[i][0], 0.03);
    within('centre', p[1], track.centre[i][1], 0.03);
  });
  console.log('the pass as a place, furthest from track.json: ' + Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(4)}`).join(', '));
});

test('the pass as a place: the checks find nothing wrong with the real pass', () => {
  const issues = check(strip(pass)),
    f = figures(sample(pass.points, true));
  assert.deepEqual(issues, []);
  assert.ok(f.corners > 20 && f.corners < 34 && f.tightest.radius > 15, `${f.corners} corners (the road has 33 points), tightest ${f.tightest.radius}`);
  console.log(`the pass: ${f.length.toFixed(2)} m, ${f.corners} corners, tightest ${f.tightest.radius.toFixed(1)} m, steepest ${(f.steep * 100).toFixed(1)} %`);
});
