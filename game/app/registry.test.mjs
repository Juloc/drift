// The registry of the features (GAME-07): each moment reaches every feature in the order they joined, a step runs what was added to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { feature, boot, on, run, ask, names } from './registry.js';

test('registry: features are called at their moments in the order they joined, and a name joins once', () => {
  const seen = [];
  feature('a', { attach: (g) => seen.push('a.attach ' + g.id), open: () => seen.push('a.open') });
  feature('b', { attach: () => seen.push('b.attach'), join: () => seen.push('b.join') });
  assert.deepEqual(names(), ['a', 'b']);
  boot('attach', { id: 7 }); boot('join', {}); boot('open', {});
  assert.deepEqual(seen, ['a.attach 7', 'b.attach', 'b.join', 'a.open']);
  assert.throws(() => feature('a'), /twice/);
});

test('registry: a step runs every function added to it with the arguments, and a step nobody added to does nothing', () => {
  const seen = [];
  on('drive', (c) => seen.push(c.gas)); on('drive', (c) => seen.push(-c.gas));
  run('drive', { gas: 1 }); run('nothing', 1);
  assert.deepEqual(seen, [1, -1]);
  on('sees', (r) => r === 2); on('sees', (r) => r === 3);
  assert.deepEqual([ask('sees', 3), ask('sees', 4), ask('nobody')], [true, false, false]);
});
