import test from 'node:test';
import assert from 'node:assert/strict';
import { spotsOf } from './roadside-plan.js';

const at = { x: 1, y: 2, z: 3, rotation: 0.5, width: 1 };
test('a tree keeps its place and its height', () => {
  const { trees } = spotsOf([{ ...at, kind: 'cherry', height: 11 }, { ...at, kind: 'pine', height: 8.52 }]);
  assert.deepEqual(trees[0], { kind: 'sakura-a', x: 1, y: 2, z: 3, rotation: 0.5, scale: 2 });
  assert.equal(trees[1].scale, 1);
});
test('the same plants give the same roadside, and only some shrubs change', () => {
  const list = Array.from({ length: 24 }, (_, i) => ({ ...at, x: i, kind: 'shrub', height: 0.7 }));
  assert.deepEqual(spotsOf(list, 3), spotsOf(list, 3));
  const { low } = spotsOf(list, 0);
  assert.equal(low.filter((s) => s.kind === 'stone-lantern').length, 2);
  assert.ok(low.length < list.length);
});
