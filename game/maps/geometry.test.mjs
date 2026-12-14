// The builder's geometry (geometry.mjs): the curve, the even samples, bends and corners, the checks and compile().
import test from 'node:test';
import assert from 'node:assert/strict';
import { blank, validate, serverReads, GENERATED } from './place.mjs';
import { RULES, at, bounds, centre, check, compile, corners, crossings, edges, figures, gates, grid, gridReach, locate, passes, sample, sceneryStretches, tightest, tightLimit, tooNear, tooSteep, tooTight, trace } from './geometry.mjs';

const { PI, sin, cos, hypot, abs, atan2 } = Math;
const P = (x, z, y = 0, width = 6.2, bank = 0) => ({ x, z, y, width, bank });
const near = (a, b, by, what) => assert.ok(abs(a - b) <= by, `${what ?? 'value'}: ${a} is not within ${by} of ${b}`);
// points on a circle, clockwise seen from above (x to the right, z down the page): a right-hand bend
const ring = (r, n = 16, cx = 0, cz = 0, width = 6.2) => Array.from({ length: n }, (_, i) => P(cx + r * sin((i * 2 * PI) / n), cz - r * cos((i * 2 * PI) / n), 0, width));
// an arc of `deg` degrees with radius r, entered heading north at (0, 0), turning right; with a straight before and after it
const hook = (r, deg = 180, lead = 60, width = 6.2) => {
  const pts = [P(0, lead, 0, width), P(0, lead / 2, 0, width)],
    n = Math.max(2, Math.round(deg / 30));
  for (let i = 0; i <= n; i++) {
    const a = ((i * deg) / n) * (PI / 180);
    pts.push(P(r - r * cos(a), -r * sin(a), 0, width));
  }
  const a = (deg * PI) / 180,
    end = pts[pts.length - 1];
  for (const d of [lead / 2, lead]) pts.push(P(end.x + sin(a) * d, end.z - cos(a) * d, 0, width));
  return pts;
};
const place = (points, more = {}) => ({ ...blank('pass'), points, ...more });
const codes = (issues, level) => issues.filter((i) => !level || i.level === level).map((i) => i.code);

test('geometry: a straight road is as long as its points are apart, sampled a metre apart, heading and sides as the game has them', () => {
  const line = sample([P(0, 0), P(0, -100)], false);
  near(line.length, 100, 1e-9);
  assert.equal(line.N, 101);
  near(line.step, 1, 1e-9);
  for (const p of line.pts) {
    near(p.x, 0, 1e-9);
    near(p.z, -p.s, 1e-9);
    near(p.k, 0, 1e-9);
    assert.deepEqual([p.fx, p.fz], [0, -1]);
  }
  const c = at(line, 50.5);
  near(c.z, -50.5, 1e-9);
  assert.deepEqual([c.rx, c.rz], [1, 0], 'heading north, the right-hand side is +x');
  const e = edges(line);
  near(e.left[10][0], -3.1, 1e-9);
  near(e.right[10][0], 3.1, 1e-9);
  near(atan2(c.fx, c.fz), PI, 1e-9, 'the heading on the wire');
});

test('geometry: the way is measured on the road with its climb, the slope is height per metre of way', () => {
  const line = sample([P(0, 0, 0), P(0, -100, 10)], false);
  near(line.length, hypot(100, 10), 1e-6);
  near(line.pts[50].slope, 10 / hypot(100, 10), 1e-6);
  near(figures(line).drop, 10, 1e-6);
  assert.deepEqual(tooSteep(line), []);
  const wall = sample([P(0, 0, 0), P(0, -100, 30)], false);
  assert.equal(tooSteep(wall).length, 1);
  near(tooSteep(wall)[0].slope, 30 / hypot(100, 30), 1e-6);
});

test('geometry: a loop through points on a circle is that circle: its length, its bend to the right, even samples', () => {
  const line = sample(ring(50), true);
  near(line.length, 2 * PI * 50, 0.6, 'length');
  assert.equal(line.N, Math.ceil(line.length));
  for (let i = 0; i < line.N; i++) {
    const p = line.pts[i],
      q = line.pts[(i + 1) % line.N];
    near(hypot(q.x - p.x, q.z - p.z), line.step, 0.002, 'the samples are a step apart');
    near(hypot(p.x, p.z), 50, 0.25, 'on the circle');
    near(1 / p.k, 50, 4.5, 'the radius (the curve bends a little tighter at its points than between them)');
    near(p.fx * p.x + p.fz * p.z, 0, 0.02 * 50, 'the direction lies along the circle');
  }
  near(tightest(line).radius, 50, 4.5);
  const left = sample(ring(50).reverse(), true);
  assert.ok(left.pts.every((p) => p.k < 0), 'the other way round it bends to the left');
  assert.equal(corners(line).length, 1, 'one corner all the way round');
  assert.equal(corners(line)[0].dir, 1);
  assert.equal(corners(sample(ring(200, 32), true)).length, 0, 'a radius of 200 m is no corner');
});

test('geometry: the fine curve runs through every control point, and the knots say where on the way', () => {
  const pts = [P(0, 0), P(10, -40, 3), P(60, -50, 5), P(90, -10, 2), P(40, 30, 0)];
  for (const closed of [false, true]) {
    const t = trace(pts, closed),
      line = sample(pts, closed);
    assert.equal(line.knots.length, pts.length);
    pts.forEach((p, i) => {
      const c = at(line, line.knots[i]);
      near(hypot(c.x - p.x, c.z - p.z), 0, 0.05, `point ${i} is on the line`);
      near(c.y, p.y, 0.05);
    });
    near(t.total, line.length, 1e-9);
    assert.ok(t.far.every((f, i) => !i || f >= t.far[i - 1]));
  }
});

test('geometry: width and bank ease from one point to the next and never overshoot', () => {
  const line = sample([{ x: 0, z: 0, y: 0, width: 6, bank: 0 }, { x: 0, z: -100, y: 0, width: 10, bank: 8 }, { x: 0, z: -200, y: 0, width: 10, bank: 8 }], false);
  near(at(line, 0).width, 6, 1e-9);
  near(at(line, 50).width, 8, 0.01);
  near(at(line, 50).bank, 4, 0.01);
  near(at(line, 100).width, 10, 0.01);
  for (let i = 1; i < line.N; i++) assert.ok(line.pts[i].width >= line.pts[i - 1].width - 1e-9 && line.pts[i].width <= 10 + 1e-9);
});

test('geometry: corners are counted by their bends: a rounded square has four to the right', () => {
  // a square of 200 m with corners of 30 m radius, clockwise
  const pts = [];
  for (const [cx, cz, a0] of [[70, -70, 0], [70, 70, 90], [-70, 70, 180], [-70, -70, 270]]) for (const d of [0, 30, 60, 90]) pts.push(P(cx + 30 * sin(((a0 + d) * PI) / 180), cz - 30 * cos(((a0 + d) * PI) / 180)));
  const line = sample(pts, true),
    found = corners(line);
  assert.equal(found.length, 4);
  for (const c of found) {
    assert.equal(c.dir, 1);
    assert.ok(c.radius > 20 && c.radius < 31, 'the tightest place of a corner drawn with 30 m: ' + c.radius);
    assert.ok(c.length > 30 && c.length < 70, 'about a quarter of a circle of 30 m: ' + c.length);
  }
  assert.equal(figures(line).corners, 4);
});

test('geometry: a corner tighter than its width allows is found, with its radius and the limit', () => {
  assert.equal(tightLimit(8), 4 + RULES.innerRadius);
  assert.deepEqual(tooTight(sample(hook(20, 180, 60, 8), false)), [], 'a hairpin of 20 m is fine for 8 m of road');
  const tight = tooTight(sample(hook(5, 180, 60, 8), false));
  assert.equal(tight.length, 1);
  near(tight[0].radius, 5, 0.8);
  assert.equal(tight[0].limit, 7.5);
  assert.ok(tight[0].from < tight[0].at && tight[0].at < tight[0].to);
  assert.deepEqual(tooTight(sample(hook(8, 180, 60, 6), false)), [], 'the same bend that is too tight for a wide road ...');
  assert.equal(tooTight(sample(hook(8, 180, 60, 12), false)).length, 1, '... is fine for a narrow one');
  const issues = check(place(hook(5, 180, 60, 8)));
  assert.ok(codes(issues, 'error').includes('tight'));
  assert.ok(!passes(issues));
});

test('geometry: a line that crosses itself is found once, with the place and the angle', () => {
  const eight = [P(13, -12), P(25, -17), P(37, -12), P(42, 0), P(37, 12), P(25, 17), P(13, 12), P(-13, -12), P(-25, -17), P(-37, -12), P(-42, 0), P(-37, 12), P(-25, 17), P(-13, 12)];
  const line = sample(eight, true),
    found = crossings(line);
  assert.equal(found.length, 1);
  near(found[0].x, 0, 0.3);
  near(found[0].z, 0, 0.3);
  assert.ok(found[0].angle > 70 && found[0].angle <= 90, 'angle ' + found[0].angle);
  assert.ok(found[0].s1 < found[0].s2);
  assert.deepEqual(crossings(sample(ring(50), true)), []);
  // on a road it is an error, on a flat ground a note; with 8 m of height between the two it is a bridge
  assert.ok(codes(check(place(eight, { closed: true })), 'error').includes('crossing'));
  const ground = check(place(eight, { closed: true, kind: 'ground' }));
  assert.ok(codes(ground, 'info').includes('crossing'));
  assert.ok(!codes(ground, 'error').includes('crossing') && !codes(ground, 'error').includes('near'));
  const high = eight.map((p, i) => ({ ...p, y: i >= 5 && i <= 8 ? 8 : i === 4 || i === 9 ? 5 : i === 3 || i === 10 ? 2 : 0 }));
  const bridge = check(place(high, { closed: true }));
  assert.ok(codes(bridge, 'warning').includes('bridge'), codes(bridge).join());
  assert.ok(!codes(bridge, 'error').includes('crossing'));
});

test('geometry: two stretches that are not neighbours must keep their widths and a gap apart', () => {
  // north for 200 m, a wide loop to the right, and back south 7 m beside the first stretch
  const back = (x) => [P(0, 0), P(0, -100), P(0, -200), P(11.7, -228.3), P(40, -240), P(68.3, -228.3), P(80, -200), P(80, -100), P(69.7, -75.3), P(45, -65), P(18.1 + x - 7, -53.9), P(x, -27), P(x, 30)];
  const line = sample(back(7), false);
  assert.deepEqual(tooTight(line), []);
  assert.deepEqual(crossings(line), []);
  const found = tooNear(line);
  assert.equal(found.length, 2, 'both stretches are named');
  for (const n of found) {
    assert.ok(n.distance > 5 && n.distance <= 7, 'the curve swings a little inside its last points: ' + n.distance);
    near(n.needed, 6.2 + RULES.gap, 1e-9);
  }
  near(found[0].distance, found[1].distance, 0.2, 'both name the same gap');
  assert.ok(found[0].to < 40 && found[1].from > line.length - 70);
  assert.ok(codes(check(place(back(7))), 'error').includes('near'));
  assert.deepEqual(tooNear(sample(back(12), false)), [], '12 m apart is enough for 6.2 m of road');
  assert.deepEqual(tooNear(sample(hook(tightLimit(6.2) + 0.5), false)), [], 'the two arms of one fair hairpin are neighbours');
  const over = back(7).map((p, i) => ({ ...p, y: i >= 9 ? 6 + (i - 9) : 0 }));
  assert.deepEqual(tooNear(sample(over, false)), [], 'a stretch 5 m higher runs over the other, not beside it');
});

test('geometry: gates stand across the road, evenly along it, gate 0 on the start line', () => {
  const loop = place(ring(100, 24), { closed: true, start: { s: 40, gateEvery: 150, slots: 8 } }),
    line = sample(loop.points, true),
    made = gates(line, loop);
  assert.equal(made.gates.length, 4);
  assert.deepEqual(made.blocked, []);
  made.gates.forEach((g, i) => {
    near(g.s, 40 + (i * line.length) / 4, 0.01);
    const c = at(line, g.s);
    near((g.a[0] + g.b[0]) / 2, c.x, 0.02);
    near((g.a[1] + g.b[1]) / 2, c.z, 0.02);
    near(hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), 2 * RULES.gateHalf, 0.02);
    near((g.b[0] - g.a[0]) * g.d[0] + (g.b[1] - g.a[1]) * g.d[1], 0, 0.05, 'across the road');
    near(hypot(g.d[0], g.d[1]), 1, 0.002);
    assert.ok(g.d[0] * c.fx + g.d[1] * c.fz > 0.999, 'in the direction of travel');
    assert.ok((g.b[0] - g.a[0]) * c.rx + (g.b[1] - g.a[1]) * c.rz > 0, 'a is the left end, b the right');
  });
  assert.equal(gates(line, { ...loop, start: { s: 40, gateEvery: 2000 } }).gates.length, 3, 'a loop has at least three gates');
  assert.equal(gates(sample(ring(100, 24, 0, 0, 14), true), loop).gates.every((g) => hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]) > 31.9), true, 'a wide road has wider gates');

  const run = place([P(0, 0), P(0, -400), P(0, -800)], { start: { s: 40, gateEvery: 200, slots: 8 } }),
    open = gates(sample(run.points, false), run).gates;
  assert.equal(open.length, 5);
  assert.equal(open[0].s, 40);
  near(open[open.length - 1].s, 800 - RULES.finish, 0.01, 'the last gate is the finish, before the end');
  near(open[1].s - open[0].s, (800 - RULES.finish - 40) / 4, 0.02);
});

test('geometry: a gate another stretch runs through gets narrow, and is named when that does not help', () => {
  // back south 12 m beside the first stretch (10.7 m where the curve swings in): 12 m of gate would reach the other road, 6.1 m do not
  const back = (x) => [P(0, 0), P(0, -100), P(0, -200), P(11.7, -228.3), P(40, -240), P(68.3, -228.3), P(80, -200), P(80, -100), P(69.7, -75.3), P(45, -65), P(18.1 + x - 7, -53.9), P(x, -27), P(x, 80)];
  const beside = place(back(12), { start: { s: 0, gateEvery: 2000 } }),
    made = gates(sample(beside.points, false), { ...beside, start: { s: 10, gateEvery: 2000 } });
  assert.deepEqual(made.blocked, []);
  near(hypot(made.gates[0].b[0] - made.gates[0].a[0], made.gates[0].b[1] - made.gates[0].a[1]), 2 * (3.1 + 3), 0.02);
  const eight = [P(13, -12), P(25, -17), P(37, -12), P(42, 0), P(37, 12), P(25, 17), P(13, 12), P(-13, -12), P(-25, -17), P(-37, -12), P(-42, 0), P(-37, 12), P(-25, 17), P(-13, 12)].map((p) => ({ ...p, width: 8 }));
  const line = sample(eight, true),
    cross = crossings(line)[0],
    onIt = place(eight, { closed: true, kind: 'ground', start: { s: cross.s1, gateEvery: 2000, slots: 4 } });
  assert.ok(gates(line, onIt).blocked.includes(0));
  assert.ok(codes(check(onIt), 'error').includes('gate'));
});

test('geometry: the grid stands in rows of two behind the line, on the road, looking along it', () => {
  const run = place([P(0, 0), P(0, -400)], { start: { s: 40, gateEvery: 200, slots: 8 } }),
    line = sample(run.points, false),
    slots = grid(line, run);
  assert.equal(slots.length, 8);
  slots.forEach((slot, i) => {
    near(slot.s, 40 - RULES.rowFirst - Math.floor(i / 2) * RULES.rowStep, 1e-9);
    assert.equal(slot.side, i % 2 ? -1.55 : 1.55);
    near(slot.x, slot.side, 0.005, 'slot 0 on the right');
    near(slot.z, -slot.s, 0.005);
    near(slot.h, PI, 0.0001);
  });
  near(gridReach(run), 1.5 + 21 + RULES.carLength, 1e-9);
  assert.equal(grid(line, { ...run, start: { s: 40, slots: 4, lane: 2 } }).length, 4);
  assert.equal(grid(line, { ...run, start: { s: 40, slots: 4, lane: 2 } })[1].side, -2);
  assert.ok(codes(check({ ...run, start: { s: 10, gateEvery: 200, slots: 8 } }), 'error').includes('grid'), 'no room behind the line');
  assert.ok(codes(check({ ...run, start: { s: 500 } }), 'error').includes('start'), 'the line is past the end');
  assert.ok(passes(check(run)));
  // on a loop the grid may reach back over the start of the line
  const loop = place(ring(100, 24), { closed: true, start: { s: 5, gateEvery: 150, slots: 8 } });
  assert.ok(passes(check(loop)), codes(check(loop)).join());
  assert.ok(grid(sample(loop.points, true), loop)[7].s < 0);
});

test('geometry: the bounds are the line with 30 m around it, or the ground\'s own rectangle, which the road may not leave', () => {
  const run = place([P(0, 0), P(0, -400)], { start: { s: 40 } }),
    line = sample(run.points, false);
  assert.deepEqual(bounds(line, run), [[-30, -430], [30, -430], [30, 30], [-30, 30]]);
  const pad = { ...run, kind: 'ground', ground: { x0: -20, z0: -410, x1: 20, z1: 10 } };
  assert.deepEqual(bounds(line, pad), [[-20, -410], [20, -410], [20, 10], [-20, 10]]);
  assert.ok(passes(check(pad)));
  assert.ok(codes(check({ ...pad, ground: { x0: -20, z0: -390, x1: 20, z1: 10 } }), 'error').includes('outside'));
  assert.ok(codes(check({ ...run, objects: [{ type: 'cone', x: 90, z: 0, h: 0 }] }), 'warning').includes('outside'));
  assert.ok(codes(check({ ...run, clips: [{ x: 25, z: -100 }] }), 'warning').includes('clip'));
  assert.ok(codes(check({ ...run, zones: [{ from: 380, to: 420, side: 'left' }] }), 'warning').includes('zone'));
});

test('geometry: where a point on the ground is on the line', () => {
  const line = sample([P(0, 0), P(0, -400)], false),
    l = locate(line, 4, -120.3);
  near(l.s, 120.3, 0.01);
  near(l.side, 4, 1e-9);
  assert.equal(l.piece, 0);
  assert.ok(locate(line, -3, -50).side < 0, 'left of the line');
  const curve = sample(ring(50), true),
    c = locate(curve, 0, -60);
  near(c.side, -10, 0.3, 'outside a right-hand bend is its left');
});

test('geometry: compile fills the part the server reads and leaves the place as it was', () => {
  const source = place(ring(100, 24), { closed: true, id: 150, laps: 4, start: { s: 40, gateEvery: 150, slots: 6 }, objects: [{ type: 'cone', x: 0, z: 0, h: 0 }] }),
    before = JSON.stringify(source),
    made = compile(source);
  assert.equal(JSON.stringify(source), before);
  for (const k of GENERATED) assert.ok(k in made, k);
  assert.deepEqual(validate(made), []);
  assert.deepEqual(serverReads(made), []);
  near(made.loopLength, 2 * PI * 100, 0.6);
  assert.equal(made.halfWidth, 3.1);
  assert.equal(made.startS, 40);
  assert.equal(made.gates.length, 4);
  assert.equal(made.grid.length, 6);
  assert.equal(made.centre.length, RULES.centre);
  assert.deepEqual(compile(made), made, 'compiling a compiled place changes nothing');
  made.objects[0].x = 5;
  assert.equal(source.objects[0].x, 0, 'the compiled place shares nothing with its source');
  const [[x0, z0], , [x1, z1]] = made.bounds;
  for (const [x, z] of made.centre) assert.ok(x > x0 && x < x1 && z > z0 && z < z1);
  // the centre line of a loop starts half a step after the start line, that of a run at its first point
  const first = at(sample(source.points, true), 40 + made.loopLength / RULES.centre / 2);
  near(made.centre[0][0], first.x, 0.02);
  const run = compile(place([P(0, 0), P(0, -400)], { start: { s: 40 } }));
  assert.deepEqual(run.centre[0], [0, 0]);
  assert.deepEqual(run.centre[RULES.centre - 1], [0, -400]);
  assert.equal(run.closed, false);
});

test('geometry: points that make no line give no line, an error to read, and nothing that throws by accident', () => {
  assert.equal(sample([], false), null);
  assert.equal(sample([P(0, 0)], false), null);
  assert.equal(sample([P(0, 0), P(0, -10)], true), null, 'a loop needs three points');
  assert.equal(sample([P(5, 5), P(5, 5)], false), null, 'two points on one spot');
  assert.deepEqual(codes(check(place([P(0, 0)]))), ['points']);
  assert.throws(() => compile(place([P(0, 0)])), /no line/);
  const doubled = sample([P(0, 0), P(0, -50), P(0, -50), P(40, -90)], false);
  assert.ok(doubled && doubled.pts.every((p) => Number.isFinite(p.x + p.z + p.k + p.fx + p.fz + p.width)));
  assert.ok(codes(check(place([P(0, 0), P(0, -50), P(0, -50.5), P(40, -90)]))).includes('spacing'));
});

test('geometry: the scenery of a stretch is the place\'s own with what its first point changes', () => {
  const pts = [P(0, 0), { ...P(0, -100), scenery: { left: 'open', lamps: 'both' } }, P(0, -200)],
    source = place(pts, { scenery: { left: 'wall', right: 'rail', trees: 'both', lamps: 'none' } }),
    line = sample(pts, false),
    found = sceneryStretches(source, line);
  assert.equal(found.length, 2);
  const whole = (f) => ({ ...f, from: Math.round(f.from), to: Math.round(f.to) });
  assert.deepEqual(whole(found[0]), { from: 0, to: 100, left: 'wall', right: 'rail', trees: 'both', lamps: 'none' });
  assert.deepEqual(whole(found[1]), { from: 100, to: 200, left: 'open', right: 'rail', trees: 'both', lamps: 'both' });
  assert.equal(sceneryStretches({ ...source, closed: true, points: ring(50, 8) }, sample(ring(50, 8), true)).length, 8);
});
