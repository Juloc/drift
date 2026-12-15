import test from 'node:test';
import assert from 'node:assert/strict';
import { planRoadside } from './roadside-plan.js';

const spotsOf = (list, section = 0) => planRoadside([...Array.from({ length: section }, () => []), list])[section];

const at = { x: 1, y: 2, z: 3, rotation: 0.5, width: 1 };
test('a tree keeps its place and its height', () => {
  const { trees } = spotsOf([{ ...at, kind: 'cherry', height: 11 }, { ...at, x: 14, kind: 'pine', height: 8.52 }]);
  assert.deepEqual(trees[0], { kind: 'sakura-a', x: 1, y: 2, z: 3, rotation: 0.5, scale: 2 });
  assert.equal(trees[1].scale, 1);
});
test('the same plants give the same roadside, and only some shrubs change', () => {
  const list = Array.from({ length: 24 }, (_, i) => ({ ...at, x: i * 4, kind: 'shrub', height: 0.7 }));
  assert.deepEqual(spotsOf(list, 3), spotsOf(list, 3));
  const { low } = spotsOf(list, 0);
  assert.equal(low.filter((s) => s.kind === 'stone-lantern').length, 2);
  assert.ok(low.length < list.length);
});

test('larger trees win across sections, a grid boundary and the closing seam', () => {
  const tree = (x, height) => ({ ...at, x, height, kind: 'cherry', matrix: x });
  const a = tree(-0.2, 6), b = tree(7, 7), c = tree(15, 5), d = tree(10, 4);
  const plans = planRoadside([[a, c], [b], [], [d]]);
  assert.deepEqual(plans.map((p) => [...p.kept]), [[], [7], [], []]);
  assert.deepEqual(planRoadside([[a], [], [b]])[0].trees, []);
});

test('rocks reserve their long dimension, a lantern replaces its shrub and rejects its neighbours', () => {
  const shrubs = Array.from({ length: 6 }, (_, i) => ({ ...at, x: 4 * i, kind: 'shrub', matrix: i }));
  const rock = { ...at, x: 4, kind: 'rock', depth: 4, matrix: 'rock' };
  const [a, b] = planRoadside([shrubs, [rock, { ...rock, x: 20.5, depth: 0.6, matrix: 'stone' }]]);
  assert.deepEqual([...b.kept], ['rock']);
  assert.deepEqual([...a.kept].sort(), [3, 4, 5]);
  assert.equal(a.low.filter((p) => p.kind === 'stone-lantern').length, 1);
  assert.ok(a.replaced.has(5));
  assert.ok(!a.replaced.has(3));
});
