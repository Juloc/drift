// The track file of the pass (track.json) is what the server counts laps on: it must be the road the page draws.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frame, lengthM, route, step } from '../../game/sim/road.js';
import { build, text, FILE, MAP_ID, START_S } from '../../tools/track.mjs';
import { START } from '../../game/net/net.js';

const file = readFileSync(FILE, 'utf8'), track = JSON.parse(file);

test('the committed track file equals the script\'s output', () => {
  assert.equal(file, text(), 'run: node tools/track.mjs');
  assert.deepEqual(track, build());
});

test('the track has the fields the server reads: map id 20, the loop length, 8 gates, 8 slots, the bounds', () => {
  assert.equal(track.id, MAP_ID);
  assert.equal(track.id, 20);
  assert.ok(Math.abs(track.loopLength - lengthM) < 0.01);
  assert.equal(track.gates.length, 8);
  assert.equal(track.grid.length, 8);
  assert.equal(track.laps, 3);
  for (const p of route) assert.ok(p.x > track.bounds[0][0] && p.x < track.bounds[2][0] && p.z > track.bounds[0][1] && p.z < track.bounds[2][1], 'the road lies inside the bounds');
});

test('gate 0 lies at s = 23, the start line of the pass, across the road and in the direction of travel', () => {
  const g = track.gates[0], f = frame(23);
  assert.equal(START_S, 23);
  assert.equal(g.s, 23);
  assert.ok(Math.hypot((g.a[0] + g.b[0]) / 2 - f.p.x, (g.a[1] + g.b[1]) / 2 - f.p.z) < 0.02, 'its middle is the road at s = 23');
  assert.ok(g.d[0] * f.f.x + g.d[1] * f.f.z > 0.99, 'it points along the road');
  assert.ok(Math.abs((g.b[0] - g.a[0]) * g.d[0] + (g.b[1] - g.a[1]) * g.d[1]) < 0.05, 'it stands across the road');
});

test('the gates follow each other an eighth of the loop apart and no other part of the road runs through one', () => {
  track.gates.forEach((g, i) => {
    assert.ok(Math.abs(g.s - (23 + (i * lengthM) / 8)) < 0.01);
    const cx = (g.a[0] + g.b[0]) / 2, cz = (g.a[1] + g.b[1]) / 2, half = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) / 2;
    assert.ok(half > track.halfWidth * 2, 'wider than the road');
    route.forEach((p, j) => {
      const ds = Math.abs((((j * step - g.s) % lengthM) + lengthM * 1.5) % lengthM - lengthM / 2);
      if (ds > 60) assert.ok(Math.hypot(p.x - cx, p.z - cz) > half + 5, `gate ${i} is clear of the road at s = ${Math.round(j * step)}`);
    });
  });
});

test('the grid stands in rows of two behind the line, on the road, inside the relay\'s spawn radius', () => {
  track.grid.forEach((slot, i) => {
    assert.ok(slot.s < 23 && slot.s > 23 - 30, 'behind the line');
    assert.ok(Math.abs(slot.side) < track.halfWidth - 0.9, 'a car (1.8 m wide) stays on the road');
    assert.equal(slot.s, track.grid[i - (i % 2)].s, 'two in a row');
    const f = frame(slot.s), p = f.at(slot.side);
    assert.ok(Math.hypot(p.x - slot.x, p.z - slot.z) < 0.02, 'x and z are the road at s and side');
    assert.ok(Math.abs(Math.sin(slot.h) - f.f.x / Math.hypot(f.f.x, f.f.z)) < 0.001, 'heading along the road');
    assert.ok(Math.hypot(slot.x - START.x, slot.z - START.z) < 60 - 3, 'inside the spawn radius (PassEndpoint.SpawnRadius), with the 3 m the start check allows');
  });
});
