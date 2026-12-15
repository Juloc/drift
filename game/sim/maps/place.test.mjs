// The place format (place.mjs): what validate() accepts and refuses, and the text a place is saved as.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, strip, text, validate, serverReads, FORMAT, GENERATED, KINDS, MOODS, OBJECTS, SOURCE } from './place.mjs';

const point = (x, z, more = {}) => ({ x, z, y: 0, width: 6.2, bank: 0, ...more });
const good = (more = {}) => ({ ...blank('pass'), points: [point(0, 0), point(0, -80), point(40, -140)], ...more });
const refused = (place, path) => {
  const bad = validate(place);
  assert.ok(bad.some((line) => line.startsWith(path + ':')), `expected a complaint about ${path}, got: ${bad.join(' | ') || 'none'}`);
};

test('place: a new place of every kind is a place as soon as it has its points', () => {
  for (const kind of KINDS) {
    refused(blank(kind), 'points');
    assert.deepEqual(validate({ ...blank(kind), points: [point(0, 0), point(0, -80)] }), []);
  }
  assert.deepEqual(validate(good({ closed: true })), []);
  refused(good({ closed: true, points: [point(0, 0), point(0, -80)] }), 'points');
});

test('place: every mood, edge and object of the lists is accepted', () => {
  for (const time of MOODS.time) for (const season of MOODS.season) for (const weather of MOODS.weather) assert.deepEqual(validate(good({ mood: { time, season, weather } })), []);
  assert.deepEqual(validate(good({ objects: OBJECTS.map((type, i) => ({ type, x: i, z: 2, h: 0 })) })), []);
  assert.deepEqual(validate(good({ points: [point(0, 0, { scenery: { left: 'open', lamps: 'both' } }), point(0, -80)] })), []);
  assert.deepEqual(validate(good({ zones: [{ from: 10, to: 40, side: 'left' }], clips: [{ x: 3, z: -20 }, { x: 3, z: -40, r: 8 }], ground: { x0: -50, z0: -200, x1: 90, z1: 50 } })), []);
});

test('place: what is not a place is refused, with the field named', () => {
  assert.equal(validate(null).length, 1);
  assert.equal(validate([]).length, 1);
  refused(good({ format: FORMAT + 1 }), 'format');
  refused(good({ id: 1.5 }), 'id');
  refused(good({ id: -1 }), 'id');
  refused(good({ name: '' }), 'name');
  refused(good({ name: 'x'.repeat(61) }), 'name');
  refused(good({ kind: 'moon' }), 'kind');
  refused(good({ closed: 'yes' }), 'closed');
  refused(good({ laps: 0 }), 'laps');
  refused(good({ mood: { time: 'noon', season: 'blossom', weather: 'clear' } }), 'mood.time');
  refused(good({ mood: { time: 'night', season: 'blossom' } }), 'mood.weather');
  refused(good({ points: 'none' }), 'points');
  refused(good({ points: [point(0, 0), point(0, -80, { width: 2 })] }), 'points[1].width');
  refused(good({ points: [point(0, 0), point(0, -80, { bank: 30 })] }), 'points[1].bank');
  refused(good({ points: [point(0, 0), point(NaN, -80)] }), 'points[1].x');
  refused(good({ points: [point(0, 0), point(0, 9000)] }), 'points[1].z');
  refused(good({ points: [point(0, 0), { x: 0, z: -80, width: 6, bank: 0 }] }), 'points[1].y');
  refused(good({ points: [point(0, 0), point(0, -80, { scenery: { left: 'hedge' } })] }), 'points[1].scenery.left');
  refused(good({ points: [point(0, 0), point(0, -80, { colour: 'red' })] }), 'points[1].colour');
  refused(good({ start: { s: -1 } }), 'start.s');
  refused(good({ start: { s: 10, slots: 40 } }), 'start.slots');
  refused(good({ scenery: { left: 'rail', right: 'rail', trees: 'both' } }), 'scenery.lamps');
  refused(good({ objects: [{ type: 'house', x: 0, z: 0, h: 0 }] }), 'objects[0].type');
  refused(good({ objects: [{ type: 'cone', x: 0, z: 0 }] }), 'objects[0].h');
  refused(good({ zones: [{ from: 10, to: 40, side: 'up' }] }), 'zones[0].side');
  refused(good({ clips: [{ x: 0, z: 0, r: 100 }] }), 'clips[0].r');
  refused(good({ ground: { x0: 10, z0: 0, x1: 0, z1: 10 } }), 'ground');
  refused(good({ script: 'alert(1)' }), 'script');
  refused(good({ walls: [] }), 'walls');
});

test('place: more points than the limit are refused without reading them all', () => {
  const many = Array.from({ length: 401 }, (_, i) => point(i * 10, 0));
  refused(good({ points: many }), 'points');
});

test('place: a half-written generated part is refused, a whole one is what the server reads', () => {
  const place = good();
  assert.ok(validate({ ...place, loopLength: 100 }).length > 0);
  const whole = { ...place, loopLength: 150.5, halfWidth: 3.1, startS: 30, bounds: [[-30, -170], [70, -170], [70, 30], [-30, 30]], gates: [{ s: 30, a: [-12, -30], b: [12, -30], d: [0, -1] }], grid: [{ x: 1.5, z: -28, h: 3.14, s: 28.5, side: 1.5 }], centre: [[0, 0]] };
  assert.deepEqual(validate(whole), []);
  assert.deepEqual(serverReads(whole), []);
  assert.ok(serverReads({ ...whole, gates: [{ a: [0, 0], b: [1, 1] }] }).some((l) => l.startsWith('gates[0]')));
  assert.ok(serverReads({ ...whole, grid: [{ x: 0, z: 0 }] }).some((l) => l.startsWith('grid[0]')));
});

test('place: the saved text is JSON of the same place, source first, and strip() drops the generated part', () => {
  const place = { ...good({ objects: [{ type: 'cone', x: 1, z: 2, h: 0 }] }), loopLength: 150.5, halfWidth: 3.1, startS: 30, bounds: [[0, 0], [1, 0], [1, 1], [0, 1]], gates: [{ s: 30, a: [-12, -30], b: [12, -30], d: [0, -1] }], grid: [{ x: 1.5, z: -28, h: 3.14, s: 28.5, side: 1.5 }], centre: Array.from({ length: 20 }, (_, i) => [i, -i - 1]) };
  const saved = text(place);
  assert.deepEqual(JSON.parse(saved), place);
  assert.deepEqual(Object.keys(JSON.parse(saved)), [...SOURCE, ...GENERATED].filter((k) => k in place));
  assert.ok(saved.endsWith('}\n'));
  assert.equal(saved.split('\n').filter((l) => l.includes('"type":"cone"')).length, 1, 'one object a line');
  assert.deepEqual(Object.keys(strip(place)), SOURCE.filter((k) => k in place));
  assert.deepEqual(validate(strip(place)), []);
});
