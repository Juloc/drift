import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pad,
  flatGround,
  layCones,
  stand,
  touches,
  knock,
  settle,
  fence,
  tidy,
  angleHold,
  donuts,
  figureEight,
  slalom,
  cornerZones,
  exercises,
  polar
} from './drills.js';
import { dynamics } from './dynamics.js';

const dt = 1 / 60,
  rad = (deg) => (deg * Math.PI) / 180;
// A car as the exercises see it: where it is on the pad, where it looks, how it slides.
const car = (over = {}) => ({ s: 20, x: 0, yaw: 0, slip: 0, v: 12, skid: 0, hit: false, vx: 0, vs: 12, length: 2.1, half: 0.9, offset: 0, ...over });
// Drive a circle of `radius` around `centre` for `turns`, clockwise (+1) or not, starting at `from` degrees.
function circle(goal, centre, radius, turns, way, { from = 180, slip = 0.5, fallen = false, steps = 240 } = {}) {
  let reached = false;
  for (let i = 0; i <= steps * Math.abs(turns); i++) {
    const deg = from - (way * i * 360) / steps,
      p = polar(centre, radius, deg);
    reached = goal.step(car({ ...p, yaw: rad(90 - deg) + (way > 0 ? Math.PI / 2 : -Math.PI / 2), slip, skid: 5 }), dt, fallen);
  }
  return reached;
}

test('the angle clock runs only while the car slides at the angle, forgives a short dip and starts again after a long one', () => {
  const goal = angleHold(20, 5);
  const run = (seconds, deg, v = 12) => {
    let done = false;
    for (let i = 0; i < Math.round(seconds / dt); i++) done = goal.step(car({ slip: rad(deg), v }), dt);
    return done;
  };
  assert.equal(run(4, 25), false);
  assert.ok(Math.abs(goal.value - 4) < 0.02);
  assert.equal(run(0.2, 10), false);
  assert.ok(goal.value > 3.9, 'a dip of 0.2 s keeps the clock');
  assert.equal(run(0.5, 10), false);
  assert.equal(goal.value, 0, 'a dip of half a second starts it again');
  assert.equal(run(4.9, -25), false, 'either direction counts');
  assert.equal(run(0.2, -25), true);
  assert.equal(goal.value, 5);
  const slow = angleHold(20, 5);
  for (let i = 0; i < 600; i++) slow.step(car({ slip: rad(40), v: 1 }), dt);
  assert.equal(slow.value, 0, 'a car that hardly moves does not hold an angle');
  const bumped = angleHold(20, 5);
  for (let i = 0; i < 600; i++) bumped.step(car({ slip: rad(40), hit: true }), dt);
  assert.equal(bumped.value, 0, 'not after hitting something');
});

test('a cone falls when the body of the car reaches it, from any side, and not when the car passes beside it', () => {
  const cone = { x: 0, s: 0, r: 0.2 };
  assert.equal(touches(car({ s: -2.2, x: 0 }), cone), true, 'nose on the cone');
  assert.equal(touches(car({ s: -2.4, x: 0 }), cone), false, 'ten centimetres short');
  assert.equal(touches(car({ s: 0, x: 1.0 }), cone), true, 'door on the cone');
  assert.equal(touches(car({ s: 0, x: 1.2 }), cone), false, 'beside it');
  assert.equal(touches(car({ s: 0, x: 1.5, yaw: rad(90) }), cone), true, 'a car turned across reaches further');
  assert.equal(touches(car({ s: -2.6, x: 0, offset: 0.5 }), cone), true, 'the body sits ahead of the centre of mass');
});

test('a knocked cone flies off with the car, tips over, slides out, stays on the pad and stands again later', () => {
  const [cone] = layCones(pad);
  const hitter = car({ s: cone.s - 2, x: cone.x - 0.3, vx: 0, vs: 15 });
  assert.equal(touches(hitter, cone), true);
  knock(cone, hitter);
  assert.equal(cone.down, true);
  assert.ok(cone.vs > 12 && cone.vx > 0, 'pushed on and away from the car');
  let time = 0;
  while (settle(cone, dt)) {
    fence(cone, pad);
    time += dt;
    assert.ok(time < 5);
  }
  assert.equal(cone.fall, 1);
  assert.ok(cone.s > cone.home.s + 5 && cone.s < pad.to);
  const far = car({ s: cone.home.s + 60, x: 20 }),
    near = car({ s: cone.home.s + 3, x: cone.home.x });
  for (let i = 0; i < 5 * 60; i++) assert.equal(tidy(cone, far, dt), false);
  let back = false;
  for (let i = 0; i < 2 * 60 && !back; i++) back = tidy(cone, far, dt);
  assert.equal(back, true);
  assert.deepEqual([cone.x, cone.s, cone.down, cone.fall], [cone.home.x, cone.home.s, false, 0]);
  knock(cone, hitter);
  while (settle(cone, dt));
  cone.x = cone.home.x;
  cone.s = cone.home.s + 1;
  for (let i = 0; i < 20 * 60; i++) assert.equal(tidy(cone, near, dt), false, 'not while the car stands at its place');
  // A cone sent at the wall stops there.
  stand(cone);
  knock(cone, car({ s: cone.s, x: cone.x + 1, vx: -60, vs: 0 }));
  while (settle(cone, dt)) fence(cone, pad);
  assert.ok(Math.abs(cone.x) <= pad.half);
});

test('the ground has every cone of the drills, the markers taller', () => {
  const cones = layCones(pad);
  assert.equal(cones.filter((c) => c.drill === 'slalom').length, pad.slalom.cones.length);
  assert.equal(cones.filter((c) => c.drill === 'eight' && c.tall).length, 2);
  assert.equal(cones.filter((c) => c.drill === 'circle' && c.tall).length, 1);
  assert.equal(cones.filter((c) => c.drill === 'corner').length, 1);
  for (const c of cones) assert.ok(Math.abs(c.x) < pad.half - 2 && c.s > pad.from + 2 && c.s < pad.to - 2);
});

test('donuts count the car turning right round with the rear sliding, inside the ring', () => {
  const ring = pad.circle;
  assert.equal(circle(donuts(ring, 2), ring, 6, 1.9, 1), false, 'not yet two');
  assert.equal(circle(donuts(ring, 2), ring, 6, 2.05, 1), true);
  assert.equal(circle(donuts(ring, 2), ring, 6, 2.05, -1), true, 'the other way round too');
  assert.equal(circle(donuts(ring, 2), ring, ring.rings[1] + 4, 3, 1), false, 'outside the ring');
  const gripping = donuts(ring, 2);
  assert.equal(circle(gripping, ring, 6, 3, 1, { slip: 0.02 }), true, 'spinning rear tyres count');
  const rolling = donuts(ring, 2);
  let done = false;
  for (let i = 0; i <= 720; i++) done = rolling.step(car({ ...polar(ring, 6, -i), yaw: rad(i), slip: 0, skid: 0 }), dt);
  assert.equal(done, false, 'driving round without sliding is no donut');
  const turned = donuts(ring, 2);
  circle(turned, ring, 6, 1.5, 1);
  assert.ok(turned.value > 1.4);
  // The first circle ended looking along 3π; now the car turns back a fifth of a turn where it is.
  for (let i = 1; i <= 48; i++) turned.step(car({ ...polar(ring, 6, 0), yaw: 3 * Math.PI - (i * 0.4 * Math.PI) / 48, slip: 0.5, skid: 5 }), dt);
  assert.ok(turned.value > 0.15 && turned.value < 0.25, 'turning back starts the count again');
});

test('a figure eight is one loop around each marker in opposite directions, close to them, with both standing', () => {
  const { a, b } = pad.eight,
    half = (b.s - a.s) / 2;
  // Each loop starts and ends at the crossing between the markers: -90 degrees seen from b, 90 from a.
  const eight = (goal, wayA, wayB, o = {}) => {
    circle(goal, a, half, 1, wayA, { from: 90, ...o });
    return circle(goal, b, half, 1, wayB, { from: -90, ...o });
  };
  assert.equal(eight(figureEight(pad.eight), 1, -1), true);
  assert.equal(eight(figureEight(pad.eight), -1, 1), true, 'either way round');
  assert.equal(eight(figureEight(pad.eight), 1, 1), false, 'the same direction twice is an oval, not an eight');
  assert.equal(eight(figureEight(pad.eight), 1, -1, { fallen: true }), false, 'not with a marker down');
  const once = figureEight(pad.eight);
  assert.equal(circle(once, a, half, 3, 1, { from: 90 }), false, 'circling one marker is no eight');
  const wide = figureEight({ ...pad.eight, reach: 6 });
  assert.equal(eight(wide, 1, -1), false, 'too far from the markers');
  const slowly = figureEight(pad.eight);
  assert.equal(eight(slowly, 1, -1, { slip: 0 }), true, 'an eight needs no slide, only the line');
  const part = figureEight(pad.eight);
  circle(part, a, half, 1, 1, { from: 90 });
  circle(part, b, half, 0.1, -1, { from: -90 });
  assert.equal(Math.floor(part.value), 1, 'the panel shows the first loop');
});

test('the slalom wants every cone on the other side than the one before, in order, from either end', () => {
  const line = pad.slalom,
    n = line.cones.length;
  // Weave along the line: at cone i the car is `side(i)` metres beside it.
  const weave = (goal, side, { back = false, fallen = () => false, until = n } = {}) => {
    const s0 = line.cones[0] - 10,
      s1 = line.cones[n - 1] + 10;
    let done = false;
    for (let j = 0; j <= 800; j++) {
      const s = back ? s1 - ((s1 - s0) * j) / 800 : s0 + ((s1 - s0) * j) / 800,
        i = Math.max(0, Math.min(n - 1, Math.round((s - line.cones[0]) / (line.cones[1] - line.cones[0]))));
      if (back ? i < n - until : i >= until) break;
      done = goal.step(car({ s, x: line.x + side(i) }), dt, fallen(s));
    }
    return done;
  };
  const zigzag = (i) => (i % 2 ? 2.5 : -2.5);
  assert.equal(weave(slalom(line), zigzag), true);
  assert.equal(weave(slalom(line), (i) => -zigzag(i)), true, 'starting on the other side');
  assert.equal(weave(slalom(line), zigzag, { back: true }), true, 'from the far end');
  assert.equal(weave(slalom(line), () => 2.5), false, 'all on one side is no slalom');
  assert.equal(weave(slalom(line), (i) => (i === 3 ? -zigzag(i) : zigzag(i))), false, 'one cone on the wrong side');
  assert.equal(weave(slalom(line), (i) => zigzag(i) * 5), false, 'far outside the lane');
  assert.equal(
    weave(slalom(line), zigzag, { fallen: (s) => s > line.cones[2] && s < line.cones[2] + 1 }),
    false,
    'a cone knocked on the way'
  );
  const some = slalom(line);
  weave(some, zigzag, { until: 3 });
  assert.equal(some.value, 3, 'the panel counts the cones passed');
});

test('the corner wants both outside zones under the rear and the clip under the nose, sliding, in one pass', () => {
  const c = pad.corner,
    mid = (c.zone[0] + c.zone[1]) / 2;
  // Drive the corner from the left (180 degrees) to the right (0): out on entry, in to the clip, out again.
  // The car points along the arc, so its rear is behind and its nose ahead of where it is.
  const pass = (goal, radius, { slip = 0.5, from = 178, to = 2 } = {}) => {
    let done = false;
    for (let deg = from; deg >= to; deg -= 0.25) {
      const p = polar(c, radius(deg), deg);
      done = goal.step(car({ ...p, yaw: rad(180 - deg), slip, length: 2.1, offset: 0 }), dt);
    }
    return done;
  };
  const line = (deg) => mid - (mid - c.clip.r) * Math.max(0, 1 - Math.abs(deg - c.clip.at) / 32);
  assert.equal(pass(cornerZones(c), line), true);
  assert.equal(pass(cornerZones(c), line, { slip: 0.05 }), false, 'driven without sliding');
  assert.equal(pass(cornerZones(c), () => mid), false, 'both zones, no clip');
  assert.equal(pass(cornerZones(c), () => c.clip.r), false, 'the clip, no zone');
  const twice = cornerZones(c);
  pass(twice, line, { to: 80 });
  assert.equal(twice.value, 2, 'first zone and clip');
  twice.step(car({ s: c.s - 30, x: 0 }), dt);
  assert.equal(twice.value, 0, 'leaving the corner starts the pass again');
  assert.equal(pass(twice, line, { from: 80 }), false);
});

test('the exercises report each goal once, when it is reached', () => {
  const set = exercises(pad);
  assert.deepEqual(
    set.list.map((e) => e.id),
    ['angle', 'donut', 'eight', 'slalom', 'corner']
  );
  const reached = [];
  for (let i = 0; i < 6 * 60; i++) reached.push(...set.step(car({ slip: rad(30) }), dt, []));
  assert.deepEqual(reached, ['angle']);
  assert.equal(set.list[0].done, true);
  assert.equal(set.list.filter((e) => e.done).length, 1);
});

// The pass before the ground could be changed: driver and bots after each 2 s of a scripted drive
// with full throttle, both locks, a pull of the handbrake and four hits of the guard rail.
// Recorded from the unchanged physics; the ground must not move the pass by a hair.
const before = [
  [28.24148542179757, -3.874044887391328, -45.572523294950976, 1.5179551176666997, 15.567812249232848, 55.56909097798476, -5.191570342951073, 85.4931639201557, -2.084820972473635],
  [55.88622324186722, -7.510400409096454, -49.625796288288925, 0.152109425935423, 10.091689060341785, 84.77802665279793, -4.117191486547026, 133.66180420611738, -1.347830182002118],
  [66.99812708785555, -8.7115135671574, -55.892969929164344, -1.1709108828840842, 1.9278266246760152, 98.39762902512719, -4.1427575244814845, 170.071376582278, -0.6145107284553395],
  [66.63819334689758, -8.6792908517477, -55.693441599346606, -0.6996717419156162, 0.4719189454067626, 97.97687363003651, -4.168732221185774, 202.4344292343343, -0.6174546677451023],
  [67.89763611443838, -8.758562263207477, -55.68931575023734, 3.0915812933053277, 2.7714846935660336, 99.05916971613394, -3.485939984232518, 246.40205738500563, -1.052023979527719],
  [67.78985797188571, -8.391534108428369, -46.830302096795606, 2.306553529844205, 0.7679242449780561, 94.25418385797836, 3.9631215421712866, 290.36389933784176, -1.641953569451611],
  [64.6950092932296, -8.28988809853558, -49.49024823234446, 2.0834718114958504, 4.734440404155165, 92.99311623548708, 0.08440922632906558, 321.2966696387853, -2.1555972089343047]
];
function drivePass(visit) {
  const bots = [2, 4, 3, 5, 7].map((model, i) => ({ i, car: { model } }));
  let hits = 0;
  const game = dynamics({ model: 1, assist: true, automatic: true }, bots, () => hits++),
    { driver, place, integrate, pilot, contacts } = game;
  visit?.(game);
  place(driver, 23, 1.57, 17.4, 0.51);
  for (const b of bots) {
    b.lane = [-1.42, 1.54, -1.47, 1.62, -1.39][b.i];
    place(b, 23 + [24, 39, 55, -39, -60][b.i], [-0.62, 1.46, -1.54, -1.36, 1.77][b.i], b.i < 3 ? 15.7 : 17.4, b.i === 0 ? 0.34 : 0);
  }
  const out = [];
  for (let i = 0; i < 180 * 14; i++) {
    const t = i / 180;
    integrate(driver, { gas: t < 11 ? 1 : 0, brake: t > 12 ? 1 : 0, hand: t > 3 && t < 3.4 ? 1 : 0, steer: t < 2 ? 0 : t < 6 ? -1 : t < 9 ? 1 : 0.3 }, 1 / 180);
    for (const b of bots) integrate(b, pilot(b, 1 / 180), 1 / 180);
    contacts();
    if ((i + 1) % 360 === 0) out.push([driver.pos.x, driver.pos.y, driver.pos.z, driver.heading, driver.v, driver.s, driver.x, bots[0].s, bots[4].x]);
  }
  return { hits, out };
}
const same = (got, want) => got.forEach((row, i) => row.forEach((v, j) => assert.ok(Math.abs(v - want[i][j]) < 1e-9, `row ${i} value ${j}: ${v} is not ${want[i][j]}`)));

test('the pass drives exactly as before the ground could be changed', () => {
  const { hits, out } = drivePass();
  assert.equal(hits, 4);
  same(out, before);
});

test('after a visit to the practice ground the pass is the pass again', () => {
  const { hits, out } = drivePass(({ driver, place, integrate, setGround }) => {
    setGround(flatGround(pad, { x: 0, y: 0, z: 0 }, 0.3));
    place(driver, pad.start.s, pad.start.x, 0);
    for (let i = 0; i < 180; i++) integrate(driver, { gas: 1, steer: 1, brake: 0, hand: 0 }, 1 / 180);
    setGround();
  });
  assert.equal(hits, 4);
  same(out, before);
});

function onPad(model = 1, assist = true) {
  let hits = 0;
  const game = dynamics({ model, assist, automatic: true }, [], () => hits++);
  game.setGround(flatGround(pad, { x: 100, y: 7, z: -40 }, 0.3));
  return { ...game, hits: () => hits };
}

test('the practice ground is flat: a car at full throttle and full lock stays level and drifts', () => {
  for (const model of [0, 1, 5]) {
    const { driver, place, integrate } = onPad(model);
    place(driver, pad.circle.s, pad.circle.x - 9, 0);
    assert.equal(driver.pos.y, 7);
    let turned = 0,
      last = driver.heading,
      slid = 0;
    for (let i = 0; i < 180 * 10; i++) {
      integrate(driver, { gas: 1, steer: i > 60 ? 1 : 0, brake: 0, hand: 0 }, 1 / 180);
      assert.ok(Math.abs(driver.pos.y - 7) < 0.02, 'the car leaves the plane');
      turned += Math.atan2(Math.sin(driver.heading - last), Math.cos(driver.heading - last));
      last = driver.heading;
      if (Math.abs(driver.slip) > 0.19 && driver.v > 3) slid += 1 / 180;
    }
    assert.ok(turned > 2 * Math.PI, 'it turns right round');
    assert.ok(slid > 2, 'it slides');
    assert.ok(Math.abs(driver.x) < pad.half && driver.s > pad.from && driver.s < pad.to);
  }
});

test('the walls of the practice ground hold the car on all four sides', () => {
  for (const [yaw, edge] of [
    [0, 'far'],
    [Math.PI, 'near'],
    [Math.PI / 2, 'right'],
    [-Math.PI / 2, 'left']
  ]) {
    const { driver, place, integrate, hits } = onPad();
    place(driver, 85, 0, 0);
    // Turn the standing car to face the wall, then drive at it.
    driver.heading += yaw;
    for (let i = 0; i < 180 * 25; i++) {
      integrate(driver, { gas: 1, steer: 0, brake: 0, hand: 0 }, 1 / 180);
      assert.ok(driver.s >= pad.from + 0.8 && driver.s <= pad.to - 0.8, edge + ': through an end wall at s ' + driver.s);
      assert.ok(Math.abs(driver.x) <= pad.half - 0.8, edge + ': through a side wall at x ' + driver.x);
    }
    assert.ok(hits() >= 1, edge + ': the wall was reached');
  }
});

test('on the open ground the steering aid follows no lane: hands off, the car runs straight wherever it points', () => {
  const { driver, place, integrate } = onPad(1, true);
  place(driver, 30, -20, 0);
  driver.heading += 0.5;
  const start = driver.heading;
  for (let i = 0; i < 180 * 5; i++) integrate(driver, { gas: 0.6, steer: 0, brake: 0, hand: 0 }, 1 / 180);
  assert.ok(driver.v > 10);
  assert.ok(Math.abs(driver.heading - start) < 0.02, 'it was steered towards a lane');
  assert.ok(driver.x > -10, 'it crossed the pad instead of following its length');
});
