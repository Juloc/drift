import test from 'node:test';
import assert from 'node:assert/strict';
import { STATIONS, composeBar, driveIntensity, follow, nextBar } from './radio.js';

const each = (fn) => STATIONS.forEach((st, i) => { for (let bar = 0; bar < 32; bar++) fn(st, i, bar); });

test('radio: every note of every station is in its key and in the bar', () => {
  each((st, i, bar) => {
    for (const n of composeBar(i, bar, 1, 5)) {
      assert.ok(n.at >= 0 && n.at < 16 && n.len > 0 && n.vel > 0 && n.vel <= 1, JSON.stringify(n));
      if (n.midi) {
        assert.ok(st.scale.includes((((n.midi - st.root) % 12) + 12) % 12), st.id + ' ' + JSON.stringify(n));
        assert.ok(n.midi >= 28 && n.midi <= 100, st.id + ' ' + JSON.stringify(n));
      }
    }
  });
});
test('radio: the same question gives the same bar, another seed another melody', () => {
  each((st, i, bar) => assert.deepEqual(composeBar(i, bar, 0.7, 9), composeBar(i, bar, 0.7, 9)));
  STATIONS.forEach((_, i) => assert.notDeepEqual(composeBar(i, 0, 1, 1), composeBar(i, 0, 1, 2)));
});
test('radio: more intensity never takes a note away and full driving is much denser than calm driving', () => {
  const key = (n) => [n.voice, n.at, n.midi].join();
  each((st, i, bar) => {
    let before = [];
    for (let x = 0; x <= 1.001; x += 0.05) {
      const now = composeBar(i, bar, x, 3).map(key);
      for (const k of before) assert.ok(now.includes(k), st.id + ' lost ' + k + ' at ' + x);
      before = now;
    }
    assert.ok(composeBar(i, bar, 0, 3).length > 0);
    assert.ok(before.length >= 2 * composeBar(i, bar, 0, 3).length, st.id);
  });
});
test('radio: the driving raises the intensity, each of its four parts for itself', () => {
  const base = { speed: 20, angle: 0, combo: 1, gap: Infinity },
    calm = driveIntensity(base);
  for (const more of [{ speed: 35 }, { angle: -0.5 }, { combo: 3 }, { gap: 8 }]) assert.ok(driveIntensity({ ...base, ...more }) > calm);
  assert.equal(driveIntensity({}), 0);
  assert.equal(driveIntensity({ speed: 60, angle: 1, combo: 9, gap: 2 }), 1);
});
test('radio: the level rises faster than it falls, and a bar moves by one layer at most', () => {
  assert.ok(follow(0, 1, 1) > 1 - follow(1, 0, 1));
  assert.ok(Math.abs(nextBar(0, 1) - 0.14) < 1e-9 && Math.abs(nextBar(1, 0) - 0.9) < 1e-9);
  assert.equal(nextBar(0.5, 0.52), 0.52);
});
