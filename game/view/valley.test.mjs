import test from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../../vendor/three/three.module.js';
import { valley } from './valley.js';

test('banks meet at the rim, wrap around the lap and fade only below ground', () => {
  const mesh = valley(T, 2448.76);
  const at = (x, y) => new T.Vector3(x, y, -2);
  const first = mesh.row(at, 3, 0), next = mesh.row(at, -1, 1), last = mesh.row(at, 3, 2448.76);
  mesh.link(first, next);
  mesh.link(next, last);
  const g = mesh.addTo(new T.Group()).geometry;
  const { position, color } = g.attributes;
  const p = (i) => new T.Vector3().fromBufferAttribute(position, i);
  assert.deepEqual(p(first).toArray(), [0, 3, -2]);
  assert.equal(g.index.count, (next - 1) * 12);
  for (let i = 0; i < next; i++) assert.ok(p(i).distanceTo(p(last + i)) < 1e-5);
  assert.equal(color.getW(first), 1);
  assert.equal(color.getW(next - 1), 0);
  assert.ok(p(next - 1).y < -50);
});
