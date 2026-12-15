import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pad,
  flatGround,
  buildCourse,
  locate,
  layProps,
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
  courseRun,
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

test('a thing falls when the body of the car reaches it, from any side, and not when the car passes beside it', () => {
  const cone = { x: 0, s: 0, r: 0.2, turn: 0 };
  assert.equal(touches(car({ s: -2.2, x: 0 }), cone), true, 'nose on the cone');
  assert.equal(touches(car({ s: -2.4, x: 0 }), cone), false, 'ten centimetres short');
  assert.equal(touches(car({ s: 0, x: 1.0 }), cone), true, 'door on the cone');
  assert.equal(touches(car({ s: 0, x: 1.2 }), cone), false, 'beside it');
  assert.equal(touches(car({ s: 0, x: 1.5, yaw: rad(90) }), cone), true, 'a car turned across reaches further');
  assert.equal(touches(car({ s: -2.6, x: 0, offset: 0.5 }), cone), true, 'the body sits ahead of the centre of mass');
  // A barrier is longer than it is thick: its ends count, along the way it faces.
  const barrier = { x: 0, s: 0, r: 0.3, turn: rad(90), span: [-0.55, 0, 0.55] };
  assert.equal(touches(car({ s: 0, x: 1.7 }), barrier), true, 'the end of a barrier that lies across');
  assert.equal(touches(car({ s: 0, x: 1.7 }), { ...barrier, turn: 0 }), false, 'the same barrier turned along the car');
});

test('a knocked cone flies off with the car, tips over, slides out, stays on the ground and stands again later', () => {
  const [cone] = layProps(pad);
  assert.equal(cone.kind, 'cone');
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
  const far = car({ s: cone.home.s - 60, x: 20 }),
    near = car({ s: cone.home.s + 3, x: cone.home.x });
  for (let i = 0; i < 5 * 60; i++) assert.equal(tidy(cone, far, dt), false);
  let back = false;
  for (let i = 0; i < 2 * 60 && !back; i++) back = tidy(cone, far, dt);
  assert.equal(back, true);
  assert.deepEqual([cone.x, cone.s, cone.down, cone.fall], [cone.home.x, cone.home.s, false, 0]);
  knock(cone, hitter);
  while (settle(cone, dt));
  for (let i = 0; i < 20 * 60; i++) assert.equal(tidy(cone, near, dt), false, 'not while the car stands at its place');
  // A cone sent at the wall stops there.
  stand(cone);
  knock(cone, car({ s: cone.s, x: cone.x - 1, vx: 80, vs: 0 }));
  while (settle(cone, dt)) fence(cone, pad);
  assert.ok(Math.abs(cone.x) <= pad.half);
});

test('a stack flies apart: the tyres of one stack end in different places, the upper ones carried less far', () => {
  const stack = layProps(pad).filter((p) => p.kind === 'tyre' && p.drill === 'eight').slice(0, 3);
  assert.deepEqual(stack.map((p) => p.base), [0, 0.25, 0.5]);
  assert.ok(stack.every((p) => p.x === stack[0].x && p.s === stack[0].s));
  const hitter = car({ s: stack[0].s - 2, x: stack[0].x, vx: 0, vs: 12 });
  for (const tyre of stack) {
    knock(tyre, hitter);
    while (settle(tyre, dt));
  }
  const [a, b, c] = stack;
  assert.ok(Math.hypot(a.x - b.x, a.s - b.s) > 0.5 && Math.hypot(b.x - c.x, b.s - c.s) > 0.5);
  assert.ok(a.s - a.home.s > c.s - c.home.s, 'the top tyre drops nearer');
});

test('the ground has what the drills need and things of every kind, all inside the walls and none in the way at the start', () => {
  const course = buildCourse(pad),
    props = layProps(pad, course),
    count = (test) => props.filter(test).length;
  assert.equal(count((p) => p.drill === 'slalom' && p.kind === 'cone'), pad.slalom.cones.length);
  assert.equal(count((p) => p.drill === 'donut' && p.kind === 'pole'), pad.posts.length);
  assert.equal(count((p) => p.drill === 'eight' && p.kind === 'tyre'), 6);
  assert.equal(count((p) => p.drill === 'eight' && p.kind === 'pole'), 2);
  assert.equal(count((p) => p.kind === 'pylon'), 10);
  for (const kind of ['cone', 'pylon', 'pole', 'tyre', 'barrel', 'barrier']) assert.ok(count((p) => p.kind === kind) > 0, kind);
  assert.ok(count((p) => p.kind === 'tyre' && p.drill === 'course') >= 90, 'tyre walls on the course');
  assert.ok(count((p) => p.kind === 'barrier') >= 30, 'rows of barriers');
  for (const p of props) {
    assert.ok(Math.abs(p.x) < pad.half - 2 && p.s > pad.from + 2 && p.s < pad.to - 2, `${p.kind} at ${p.x}, ${p.s}`);
    assert.ok(Math.hypot(p.x - pad.start.x, p.s - pad.start.s) > 3.5, 'something stands in the start box');
  }
  // Nothing of the course's furniture stands on the course itself.
  for (const p of props.filter((q) => q.drill === 'course'))
    assert.ok(Math.abs(locate(course, p).out) > course.width / 2, `${p.kind} on the course at ${p.x}, ${p.s}`);
});

test('donuts count the car turning right round with the rear sliding, inside the ring of a post', () => {
  const post = pad.posts[2],
    tracker = () => donuts(pad.posts, 2);
  assert.equal(circle(tracker(), post, 6, 1.9, 1), false, 'not yet two');
  assert.equal(circle(tracker(), post, 6, 2.05, 1), true);
  assert.equal(circle(tracker(), post, 6, 2.05, -1), true, 'the other way round too');
  assert.equal(circle(tracker(), pad.posts[0], 3, 2.05, 1), true, 'at any of the posts');
  assert.equal(circle(tracker(), post, post.ring + 4, 3, 1), false, 'outside the ring');
  assert.equal(circle(tracker(), post, 6, 3, 1, { slip: 0.02 }), true, 'spinning rear tyres count');
  const rolling = tracker();
  let done = false;
  for (let i = 0; i <= 720; i++) done = rolling.step(car({ ...polar(post, 6, -i), yaw: rad(i), slip: 0, skid: 0 }), dt);
  assert.equal(done, false, 'driving round without sliding is no donut');
  const turned = tracker();
  circle(turned, post, 6, 1.5, 1);
  assert.ok(turned.value > 1.4);
  // The first circle ended looking along 3π; now the car turns back a fifth of a turn where it is.
  for (let i = 1; i <= 48; i++) turned.step(car({ ...polar(post, 6, 0), yaw: 3 * Math.PI - (i * 0.4 * Math.PI) / 48, slip: 0.5, skid: 5 }), dt);
  assert.ok(turned.value > 0.15 && turned.value < 0.25, 'turning back starts the count again');
  const moved = tracker();
  circle(moved, pad.posts[0], 3, 1.2, 1);
  circle(moved, pad.posts[1], 3, 1.2, 1);
  assert.ok(moved.value < 1.3, 'a turn at one post and a turn at another are not two donuts');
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

test('the course is a loop of half a minute with a sweeper, an S, hairpins and room to the walls', () => {
  const c = buildCourse(pad);
  assert.ok(c.length > 450 && c.length < 650, 'length ' + c.length);
  assert.ok(Math.abs(c.step - 1) < 0.01);
  const first = c.line[0],
    [x0, s0] = pad.course.points[0];
  assert.ok(Math.hypot(first.x - x0, first.s - s0) < 0.01, 'the line is the first point');
  assert.ok(Math.hypot(pad.start.x - first.x, pad.start.s - first.s) < 14 && pad.start.s < first.s, 'the start box is just before the line');
  for (const p of c.line) {
    assert.ok(Math.abs(Math.hypot(p.tx, p.ts) - 1) < 1e-9);
    assert.ok(Math.abs(p.x) < pad.half - 12 && p.s > pad.from + 12 && p.s < pad.to - 12, `the course is close to a wall at ${p.x}, ${p.s}`);
    assert.ok(Math.abs(p.k) < 1 / 9, 'a bend tighter than its own width allows: radius ' + 1 / Math.abs(p.k));
  }
  for (let i = 0; i < c.N; i += 2)
    for (let j = i + 40; j < c.N && c.N - j + i >= 40; j += 2)
      assert.ok(Math.hypot(c.line[i].x - c.line[j].x, c.line[i].s - c.line[j].s) > c.width + 2, 'two parts of the course touch');
  const lengthOf = (k) => (k.to - k.from) * c.step;
  assert.ok(c.corners.length >= 6);
  assert.ok(c.corners.some((k) => lengthOf(k) > 80 && k.radius > 15), 'a long sweeper');
  assert.ok(c.corners.filter((k) => k.radius < 14 && lengthOf(k) > 25).length >= 2, 'hairpins');
  assert.ok(c.corners.some((k) => k.dir > 0) && c.corners.some((k) => k.dir < 0), 'bends both ways');
  assert.ok(c.corners.some((k, i) => i && k.dir === -c.corners[i - 1].dir && k.from - c.corners[i - 1].to < 15), 'an S');
  // Every corner has a clip on its inside; all but the short ones a zone on the outside before it,
  // the long ones a second after it. A clip never lies in a zone: the car cannot be out and in at once.
  assert.equal(c.clips.length, c.corners.length);
  assert.ok(c.zones.length >= c.corners.length);
  c.corners.forEach((k, i) => {
    const clip = c.clips[i],
      there = locate(c, clip),
      mine = c.zones.filter((z) => z.from >= k.from && z.to <= k.to);
    assert.ok(there.out * k.dir > c.width / 2 - 1 && there.out * k.dir < c.width / 2);
    assert.ok(clip.at >= k.from && clip.at <= k.to);
    assert.equal(mine.length, lengthOf(k) >= 45 ? 2 : lengthOf(k) >= 20 ? 1 : 0);
    for (const z of mine) {
      assert.equal(z.side, -k.dir);
      assert.ok(z.to - z.from >= 6, 'a zone too short to hit');
      assert.ok(clip.at < z.from - 4 || clip.at > z.to + 4, 'a clip inside a zone');
    }
  });
});

test('a point is found on the course by its nearest sample and its distance to the right of the line', () => {
  const c = buildCourse(pad);
  for (const i of [0, 100, 200, 330, 500]) {
    const there = locate(c, c.beside(i, 3));
    assert.ok(Math.abs(there.i - i) <= 2 && Math.abs(there.out - 3) < 0.2, `sample ${i}: ${there.i}, ${there.out}`);
    assert.equal(locate(c, c.beside(i, -4), i - 5).i, there.i, 'with a hint nearby');
    assert.equal(locate(c, c.beside(i, -4), (i + 250) % c.N).i, there.i, 'with a hint far off');
  }
});

// Drive the course at 15 m/s, `out(i)` metres to the right of the line at sample i, the car along the line.
function driveCourse(run, c, out, { from = c.N - 15, to = c.N + 5, slip = 0.5, back = false } = {}) {
  const step = c.step / 15;
  for (let n = from; back ? n >= to : n <= to; n += back ? -0.25 : 0.25) {
    const p = c.at(n),
      q = c.beside(n, out(((Math.round(n) % c.N) + c.N) % c.N));
    run.step(car({ ...q, yaw: Math.atan2(p.tx, p.ts) + (back ? Math.PI : 0), slip, v: 15 }), step / 4);
  }
}
test('a lap of the course starts and ends at the line and takes what was driven', () => {
  const c = buildCourse(pad),
    run = courseRun(c);
  driveCourse(run, c, () => 0, { to: c.N - 30 + c.N });
  assert.equal(run.running, true);
  assert.equal(run.laps, 0, 'not round yet');
  assert.ok(run.part > 0.9);
  driveCourse(run, c, () => 0, { from: 2 * c.N - 30, to: 2 * c.N + 5 });
  assert.equal(run.laps, 1);
  assert.ok(Math.abs(run.last.time - c.length / 15) < 0.5, 'the time of the lap: ' + run.last.time);
  assert.equal(run.last.marks, 0, 'the middle of the road collects nothing');
  assert.equal(run.running, true, 'the next lap runs at once');
});
test('zones want the rear on the outside line and clips the nose on the inside, both only while sliding', () => {
  const c = buildCourse(pad),
    // The drift line: out to the zone, in to the clip.
    line = (i) => {
      const clip = c.clips.find((k) => Math.abs(k.at - i) <= 4);
      if (clip) return clip.side * (c.width / 2 - 1.1);
      const zone = c.zones.find((z) => i >= z.from - 3 && i <= z.to + 3);
      return zone ? zone.side * (c.width / 2 - 1.3) : 0;
    };
  const drift = courseRun(c);
  driveCourse(drift, c, line, { to: 2 * c.N + 5 });
  assert.equal(drift.laps, 1);
  assert.equal(drift.last.marks, c.zones.length + c.clips.length, 'every zone and clip');
  assert.equal(drift.of, c.zones.length + c.clips.length);
  const grip = courseRun(c);
  driveCourse(grip, c, line, { to: 2 * c.N + 5, slip: 0.05 });
  assert.equal(grip.laps, 1);
  assert.equal(grip.last.marks, 0, 'the same line without sliding');
  assert.equal(grip.bestMarks, 0);
});
test('a run ends without a lap when the car leaves the course or turns back, and never starts the wrong way round', () => {
  const c = buildCourse(pad);
  const off = courseRun(c);
  driveCourse(off, c, (i) => (i > 60 && i < 120 ? c.width / 2 + 6 : 0), { to: 2 * c.N + 5 });
  assert.equal(off.laps, 0, 'a lap with a piece beside the course');
  const brief = courseRun(c);
  driveCourse(brief, c, (i) => (i > 60 && i < 70 ? c.width / 2 + 3 : 0), { to: 2 * c.N + 5 });
  assert.equal(brief.laps, 1, 'a short moment off the course is forgiven');
  const turned = courseRun(c);
  driveCourse(turned, c, () => 0, { to: c.N + 60 });
  driveCourse(turned, c, () => 0, { from: c.N + 60, to: c.N + 30, back: true });
  assert.equal(turned.running, true, 'a spin and a few metres back do not end the run');
  driveCourse(turned, c, () => 0, { from: c.N + 30, to: c.N - 20, back: true });
  assert.equal(turned.running, false, 'driven back over the line');
  const wrong = courseRun(c);
  driveCourse(wrong, c, () => 0, { from: c.N + 15, to: 30, back: true });
  assert.equal(wrong.running, false);
  assert.equal(wrong.laps, 0);
});

test('the exercises report each goal once, when it is reached', () => {
  const set = exercises(pad);
  assert.deepEqual(
    set.list.map((e) => e.id),
    ['angle', 'donut', 'eight', 'slalom', 'lap', 'marks']
  );
  const reached = [];
  for (let i = 0; i < 6 * 60; i++) reached.push(...set.step(car({ slip: rad(30) }), dt, []));
  assert.deepEqual(reached, ['angle']);
  assert.equal(set.list[0].done, true);
  assert.equal(set.list.filter((e) => e.done).length, 1);
  // A lap of the course with every zone and clip reaches both course goals.
  const c = buildCourse(pad),
    lap = exercises(pad, c),
    got = [];
  const line = (i) => {
    const clip = c.clips.find((k) => Math.abs(k.at - i) <= 4);
    if (clip) return clip.side * (c.width / 2 - 1.1);
    const zone = c.zones.find((z) => i >= z.from - 3 && i <= z.to + 3);
    return zone ? zone.side * (c.width / 2 - 1.3) : 0;
  };
  driveCourse({ step: (who, time) => got.push(...lap.step(who, time, [])) }, c, line, { to: 2 * c.N + 5 });
  assert.ok(got.includes('lap') && got.includes('marks'));
  assert.ok(got.indexOf('marks') < got.indexOf('lap'), 'the zones are reached on the way, the lap at the line');
  assert.equal(lap.list.find((e) => e.id === 'lap').goal.value, 100);
});

// The pass before the ground could be changed: driver and bots after each 2 s of a scripted drive
// with full throttle, both locks, a pull of the handbrake and two hits of the guard rail.
// Recorded from the unchanged physics; the ground must not move the pass by a hair.
// Recorded again after the car table (cars.js) gave the bots their measured sizes and figures.
// Recorded again when the packed M3 left the garage: the driver is the AE86 now (the first bot's way is unchanged).
const before = [
  [27.68149355328107, -3.8050979585515208, -45.637795478458784, 1.513103572625042, 15.232038430993965, 55.04229800192636, -5.338141182743462, 86.1941023567503, -2.084824893314326],
  [54.17968732315436, -7.3022018908861535, -49.30093742212324, 0.1632797302012747, 9.360451733421113, 82.86128845540401, -4.404633923739098, 134.2367740972822, -1.3487513070492092],
  [64.53127475000046, -8.505936576514095, -54.804651038997086, -1.2956078668478006, 1.8651210874379638, 95.66188326590164, -4.536484963248913, 170.36604601072236, -0.435638925626949],
  [64.0058188066379, -8.453521728825086, -54.45435517296556, -0.5296085347551683, 0.4778100421173788, 95.013668039016, -4.5151343448051575, 202.8121155561092, -0.6252527513130828],
  [64.32923603873863, -8.485509727488854, -54.67359358997408, -0.5270699903295565, 0.3202605903702902, 95.41458746802593, -4.531351886199614, 247.0649044252748, -1.2934817972660126],
  [64.44437104643626, -8.49598516701668, -54.73974420585501, -0.5863727308327171, 0.016671525597761264, 95.55089659805483, -4.527017754228959, 290.98889841174264, -1.3551054479058853],
  [67.19932139773512, -8.537051620566718, -51.31124860257218, -0.9393806871413357, 4.55712549157407, 96.09030417882511, -0.1614018528174115, 320.69376695550636, -1.6248938245039122]
];
function drivePass(visit) {
  const bots = [1, 3, 2, 4, 6].map((model, i) => ({ i, car: { model } }));
  let hits = 0;
  const game = dynamics({ model: 0, assist: true, automatic: true }, bots, () => hits++),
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
  assert.equal(hits, 2);
  same(out, before);
});

test('after a visit to the practice ground the pass is the pass again', () => {
  const { hits, out } = drivePass(({ driver, place, integrate, setGround }) => {
    setGround(flatGround(pad, { x: 0, y: 0, z: 0 }, 0.3));
    place(driver, pad.start.s, pad.start.x, 0);
    for (let i = 0; i < 180; i++) integrate(driver, { gas: 1, steer: 1, brake: 0, hand: 0 }, 1 / 180);
    setGround();
  });
  assert.equal(hits, 2);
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
    place(driver, pad.posts[3].s, pad.posts[3].x - 9, 0);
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
    place(driver, 110, 0, 0);
    // Turn the standing car to face the wall, then drive at it.
    driver.heading += yaw;
    for (let i = 0; i < 180 * 30; i++) {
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
