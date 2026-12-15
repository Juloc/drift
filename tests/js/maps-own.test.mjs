// The player's own place: what is drawn in the builder is checked on the way in and out of the device's storage and builds into a world; the builder's words are there in German.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { blank } from '../../game/sim/maps/place.mjs';
import { build, ground } from '../../game/sim/place/build.mjs';
import { addPoint } from '../../game/ui/maps/model.mjs';
import { drivable, handOn, keepOwn, LONGEST, OWN, ownPlace, readOwn } from '../../game/ui/maps/own.js';
import { say } from '../../game/ui/maps/words.js';

const store = (value = null) => ({ value, getItem() { return this.value; }, setItem(_, v) { this.value = v; } });
const drawn = (kind, points, closed = true) => {
  let place = { ...blank(kind), name: 'Drawn', closed };
  for (const [x, z] of points) place = addPoint(place, x, z).place;
  return { ...place, closed, start: { ...place.start, s: closed ? place.start.s : 60 } };
};
const RING = [[0, 0], [120, -20], [200, 60], [140, 160], [10, 130]];

test('own place: a drawn place of every kind is kept, read again and builds into a world', () => {
  for (const kind of ['pass', 'ground', 'circuit', 'city'])
    for (const place of [drawn(kind, RING), drawn(kind, [[0, 0], [150, 30], [300, 0]], false)]) {
      const box = store(), kept = keepOwn(place, box);
      assert.equal(kept.wrong, undefined, kind);
      const back = ownPlace(box);
      assert.deepEqual(back, kept.place);
      const W = build(back), G = ground(W.layout);
      assert.ok(W.chunks.length && G.path.length && back.grid.length && back.gates.length, kind);
      for (const c of W.chunks) assert.ok(c.road.p.every(Number.isFinite), kind);
    }
});

test('own place: what is broken, forbidden or too long is neither kept nor read', () => {
  const good = drawn('pass', RING), eight = drawn('pass', [[0, 0], [100, 100], [100, 0], [0, 100]]);
  const long = drawn('pass', [[-4900, -4900], [4900, -4900], [4900, 4900], [-4900, 4900]]);
  for (const bad of [null, 7, {}, blank('pass'), { ...good, extra: 1 }, { ...good, points: [{ x: 'a' }] }, eight, long]) {
    const box = store();
    assert.ok(keepOwn(bad, box).wrong);
    assert.equal(box.value, null);
    assert.equal(ownPlace(store(JSON.stringify(bad))), null);
  }
  assert.match(drivable(long).wrong, new RegExp(`${LONGEST / 1000} km`));
  for (const text of [null, '', '{', '[]']) assert.equal(ownPlace(store(text)), null);
  assert.ok(keepOwn(good, { setItem() { throw Error('full'); } }).wrong);
});

test('own place: the game is told whether nothing, a broken place or a good one lies on the device', () => {
  assert.deepEqual(readOwn(store(null)), { none: true });
  assert.deepEqual(readOwn({ getItem() { throw Error('no storage'); } }), { none: true });
  assert.ok(readOwn(store('{')).wrong && readOwn(store('{"a":1}')).wrong);
  assert.ok(say(readOwn(store('{')).wrong) !== readOwn(store('{')).wrong);
  const box = store();
  keepOwn(drawn('pass', RING), box);
  assert.ok(readOwn(box).place);
});

test('own place: a generated part somebody changed is made afresh', () => {
  const box = store(), { place } = keepOwn(drawn('pass', RING), box);
  box.value = JSON.stringify({ ...place, loopLength: 1 });
  const back = ownPlace(box);
  assert.ok(back === null || back.loopLength === place.loopLength);
});

test('own place: the pages hand on the language and the door only', () => {
  assert.equal(handOn('?lang=en&view=top&place=x', { place: OWN }), '?lang=en&place=own');
  assert.equal(handOn('?stats=1'), '');
  assert.equal(handOn('?from=guest.html'), '?from=guest.html');
});

test('map builder: the page and its panels have their German words', () => {
  const same = new Set(['Start', 'Zone', 'Clip']), page = readFileSync('game/ui/maps/index.html', 'utf8'), editor = readFileSync('game/ui/maps/editor.js', 'utf8');
  const words = [...page.matchAll(/<(?:button|option|h1)[^>]*>([A-Z][^<]+)</g), ...page.matchAll(/(?:aria-label|title)="([^"]+)"/g), ...editor.matchAll(/\b(?:dial|chips|heading|button|note|fact)\('([^']+)'/g)].map((m) => m[1]).filter((w) => /[a-z]/.test(w) && !w.endsWith(' '));
  assert.ok(words.length > 60);
  assert.deepEqual([...new Set(words)].filter((w) => !same.has(w) && say(w) === w), []);
  assert.equal(say('1 error'), '1 Fehler');
  assert.equal(say('Not ready to drive: The road crosses itself.'), 'Noch nicht fahrbar: Die Straße kreuzt sich selbst.');
});
