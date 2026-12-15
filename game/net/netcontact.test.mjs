// Contact between people online: two pages of the pass against each other over a slow wire (netrig.mjs), and the rules of the ghost mode.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { run } from './netrig.mjs';
import { ahead, ghostStep, newGhost, netContact, GHOST_FLAG, HARD, AFTER_HIT, STILL, ACROSS, WRONG, LINGER } from '../sim/netcontact.js';
import { poseOf } from './net.js';

const DELAYS = [50, 120, 250];   // one way between a page and the relay, ms; a third of it more as jitter
// the car behind is 5 or 20 m/s faster; two cars towards each other at 10 m/s each
const rear = (closing, models = [1, 1]) => [{ s: 10, speed: 15 + closing, model: models[0] }, { s: 30, speed: 15, model: models[1] }];
const headOn = [{ s: 10, speed: 10 }, { s: 36, speed: 10, back: true }];
const wire = (delay) => ({ delay, jitter: delay * 0.3 });
/** What a hit at this closing speed gives each of two cars by the pass's contact rule (contact.js: 6.5 % comes back above 2 m/s). */
const share = (closing, mine, other) => (1.065 * closing * other) / (mine + other);

test('before: without contact code the cars drive through each other, and the picture of the other is metres behind', () => {
  for (const delay of DELAYS) {
    const r = run({ ...wire(delay), off: true, cars: rear(20) });
    assert.ok(r.screen > 1 && r.truth > 1, `${delay} ms: ${r.screen} m deep on the screen`);
    assert.ok(r.apart > 8, `${delay} ms: the picture is ${r.apart} m from the car`);
    assert.equal(r.hits[0].length + r.hits[1].length, 0);
  }
});

for (const delay of DELAYS) {
  for (const [name, cars, closing] of [['5 m/s from behind', rear(5), 5], ['20 m/s from behind', rear(20), 20], ['20 m/s head-on', headOn, 20]]) {
    test(`${delay} ms, ${name}: the cars never go into each other, each takes its share once, nothing swings`, () => {
      const r = run({ ...wire(delay), cars });
      // on each page's own screen the two solid cars never overlap; in truth (both cars at the same moment) by little
      assert.ok(r.screen < 0.05, `on the screen ${r.screen} m`);
      assert.ok(r.truth < (delay > 120 ? 0.6 : 0.2), `in truth ${r.truth} m`);
      // the picture a page meets is near the real car (it was 6 to 29 m behind)
      assert.ok(r.apart < 2.5, `the picture is ${r.apart} m off`);
      // each page felt the hit, and felt one hit: no second blow when the wire catches up, no swinging to and fro
      for (const hits of r.hits) {
        const real = hits.filter((h) => h.closing > 1);
        assert.equal(real.length, 1, `hits: ${JSON.stringify(hits.slice(0, 6))}`);
        assert.ok(Math.abs(real[0].closing - closing) < 1.2, `closing ${real[0].closing}`);
      }
      // the share of each: not a wall (all of it) and not pushed twice
      const [m0, m1] = r.end.mass;
      assert.ok(Math.abs(r.dv[0]) < share(closing, m0, m1) * 1.4 + 0.3 && Math.abs(r.dv[0]) > share(closing, m0, m1) * 0.7, `the first car lost ${r.dv[0]}`);
      assert.ok(Math.abs(r.dv[1]) < share(closing, m1, m0) * 1.4 + 0.3 && Math.abs(r.dv[1]) > share(closing, m1, m0) * 0.7, `the second car won ${r.dv[1]}`);
      assert.ok(r.dv[0] < 0 && r.dv[1] > 0);
      // a drawn body never jumps: its largest step in one picture beyond its own driving
      assert.ok(r.jump < 0.4, `a step of ${r.jump} m`);
    });
  }
}

test('a light car and a heavy car: the light one takes more of the hit, by the weights', () => {
  const r = run({ ...wire(120), cars: rear(5, [0, 3]) }), [light, heavy] = r.end.mass;
  assert.ok(light < heavy * 0.85, 'the rig needs two different weights');
  const ratio = Math.abs(r.dv[0]) / Math.abs(r.dv[1]);
  assert.ok(Math.abs(ratio / (heavy / light) - 1) < 0.35, `ratio ${ratio}, weights ${heavy / light}`);
});

test('ghost mode after an accident: it starts with the hard hit on both pages, each sees the other as passable, and it ends', () => {
  for (const delay of DELAYS) {
    const r = run({ ...wire(delay), seconds: 9, cars: rear(20) });
    for (const i of [0, 1]) {
      const [on, off] = r.ghost[i];
      assert.ok(on?.[1] === true && Math.abs(on[0] - r.first) < 0.1 + delay / 250, `page ${i} went ghost at ${on?.[0]}, the hit was at ${r.first}`);
      assert.ok(off?.[1] === false && off[0] - on[0] >= AFTER_HIT - 0.05, `page ${i}: ${JSON.stringify(r.ghost[i])}`);
      assert.equal(r.ghost[i].length, 2);
      // the other page is told (the flag in the pose) and treats the car as passable until it is solid again
      const seen = r.seen[1 - i].filter(([t]) => t > r.first);
      assert.ok(seen.some(([t, g]) => g && t < on[0] + 0.3 + delay / 250), `page ${1 - i} saw: ${JSON.stringify(seen)}`);
      assert.equal(seen.at(-1)[1], false);
    }
    assert.ok(r.screen < 0.05 && r.end.depth === 0, `solid again inside each other: ${r.screen}, ${r.end.depth}`);
  }
});

test('a hit at 5 m/s is no accident: nobody becomes a ghost', () => {
  const r = run({ ...wire(120), cars: rear(5) });
  assert.deepEqual(r.ghost, [[], []]);
});

test('ghost rules: a hard hit, standing in the road, standing across it, driving the wrong way; not beside the road', () => {
  const dt = 1 / 60, calm = { hit: 0, v: 20, along: 20, cross: 0, road: true, overlap: false };
  const after = (g, i, seconds) => { for (let t = 0; t < seconds; t += dt) ghostStep(g, { ...calm, ...i }, dt); return g.on; };
  let g = newGhost();
  assert.equal(after(g, {}, 5), false);
  ghostStep(g, { ...calm, hit: HARD - 0.1 }, dt);
  assert.equal(g.on, false);
  ghostStep(g, { ...calm, hit: HARD }, dt);
  assert.equal(g.on, true);
  assert.equal(after(g, {}, AFTER_HIT - 0.2), true);
  assert.equal(after(g, {}, 0.4), false);
  // standing in the road: after a while, as long as it stands, and a little longer to get going
  g = newGhost();
  assert.equal(after(g, { v: 0, along: 0 }, STILL - 0.2), false);
  assert.equal(after(g, { v: 0, along: 0 }, 0.4), true);
  assert.equal(after(g, { v: 0, along: 0 }, 20), true);
  assert.equal(after(g, {}, LINGER - 0.2), true);
  assert.equal(after(g, {}, 0.4), false);
  // across the road and slow: sooner
  g = newGhost();
  assert.equal(after(g, { v: 2, along: 0, cross: 0.9 }, ACROSS + 0.1), true);
  g = newGhost();
  assert.equal(after(g, { v: 2, along: 2, cross: 0.3 }, 2), false);   // slow but straight: solid
  // against the road
  g = newGhost();
  assert.equal(after(g, { along: -15 }, WRONG + 0.1), true);
  // on a place beside the road (the meeting place) a parked car stays solid
  g = newGhost();
  assert.equal(after(g, { v: 0, along: 0, cross: 1, road: false }, 20), false);
  // never solid again inside somebody
  g = newGhost();
  ghostStep(g, { ...calm, hit: 12 }, dt);
  assert.equal(after(g, { overlap: true }, 10), true);
  assert.equal(after(g, {}, 0.1), false);
});

const cfg = { length: 2, half: 0.9, offset: 0, mass: 1100, inertia: 1700 };
const own = (x = 0, z = 0) => ({ cfg, pos: { x, y: 0, z }, heading: 0, vx: 0, vz: 0, v: 0, x: 0, rate: 0 });
const pose = (o) => ({ id: 1, model: 0, x: 0, z: 0, heading: 0, vx: 0, vz: 0, rate: 0, age: 0, flags: 0, stamp: 1, was: null, ...o });

test('a pose is driven on along its speed, and the speed turns with the car', () => {
  const a = ahead({ x: 1, z: 2, heading: 0, vx: 0, vz: -20, rate: 0 }, 0.25);
  assert.deepEqual([a.x, a.z, a.vz], [1, -3, -20]);
  const b = ahead({ x: 0, z: 0, heading: 0, vx: 0, vz: -20, rate: 1 }, 0.5);   // turning right: the car ends to the right of straight on
  assert.ok(b.x > 0.5 && b.z > -10 && Math.abs(b.heading - 0.5) < 1e-9 && Math.abs(Math.hypot(b.vx, b.vz) - 20) < 1e-9);
  // a wild turn rate (two headings 66 ms apart, after a hit) does not send the car sideways: the way it goes bends as tyres can, no more
  const c = ahead({ x: 0, z: 0, heading: 0, vx: 0, vz: -20, rate: 4 }, 0.6);
  assert.ok(Math.abs(c.vx) < 6.5 && c.heading <= 0.6, JSON.stringify(c));
});

test('a car that appears inside this one is passable until the two are clear; a car that says "ghost" is passable', () => {
  const net = netContact(() => cfg), car = own();
  const drive = () => { for (let i = 0; i < 180; i++) net.before(1 / 180); };   // a second: the body follows the wire
  net.sync([pose({ z: -1 })], car, 0.1);
  assert.equal(net.bodies[0].ghost, true);
  net.sync([pose({ z: -3, stamp: 2 })], car, 0.1);
  drive();
  net.sync([pose({ z: -3, stamp: 2 })], car, 0.1);
  assert.equal(net.bodies[0].ghost, true);   // still overlapping
  net.sync([pose({ z: -6, stamp: 3 })], car, 0.1);
  drive();
  net.sync([pose({ z: -6, stamp: 3 })], car, 0.1);
  assert.equal(net.bodies[0].ghost, false);
  net.sync([pose({ z: -6, stamp: 4, flags: GHOST_FLAG })], car, 0.1);
  assert.equal(net.bodies[0].ghost, true);
  net.sync([pose({ z: -80, stamp: 5 })], car, 0.1);   // too far to be a body
  assert.equal(net.bodies.length, 0);
});

test('a car that is not driven says "ghost" in its pose, a driven one only in ghost mode', () => {
  const car = { ...own(), forward: 0, slip: 0, hand: 0, impact: 0, steer: 0 };
  assert.equal(poseOf(car, false).flags, GHOST_FLAG);
  assert.equal(poseOf(car, true).flags, 0);
  assert.equal(poseOf({ ...car, ghost: true }, true).flags, GHOST_FLAG);
});

test('a hit the other page felt and this one did not: the own car takes its side once', () => {
  const net = netContact(() => cfg), car = own();
  net.sync([pose({ z: -4.5, vz: -3 })], car, 0.1);
  for (let i = 0; i < 12; i++) net.before(1 / 180);
  // the car in front was hit from behind by its picture of us: 3 m/s faster, the impact flag new
  const hit = pose({ z: -4.6, vz: -6, stamp: 3, flags: 4, was: { vx: 0, vz: -3, flags: 0 } });
  net.sync([hit], car, 0.1);
  const m = net.bodies[0].mirror;
  assert.ok(m && m.car === car && Math.abs(m.z - 3) < 1e-9 && m.x === 0, JSON.stringify(m));   // the same weights: we lose what it won
  net.bodies[0].mirror = null;
  net.sync([{ ...hit }], car, 0.1);
  assert.equal(net.bodies[0].mirror, null);   // the same pose again: once
});

test('two cars rubbing side by side through the bends (their lanes 2.5 m apart): a rub stays a rub, nobody is thrown and nobody becomes a ghost', () => {
  for (const delay of DELAYS) {
    const r = run({ ...wire(delay), seconds: 5, cars: [{ s: 10, x: -1.25, speed: 20, lift: false }, { s: 10.5, x: 1.25, speed: 20, lift: false }] });
    const hardest = Math.max(0, ...r.hits.flat().map((h) => h.closing));
    assert.ok(hardest < 4, `${delay} ms: a hit of ${hardest} m/s`);
    assert.deepEqual(r.ghost, [[], []]);
    assert.ok(r.screen < 0.05 && r.truth < 0.5, `${delay} ms: ${r.screen} m on the screen, ${r.truth} m in truth`);
    assert.ok(r.jump < 0.4, `a step of ${r.jump} m`);
    assert.ok(Math.abs(r.end.v[0] - 20) < 3 && Math.abs(r.end.v[1] - 20) < 3, `speeds ${r.end.v}`);
  }
});
