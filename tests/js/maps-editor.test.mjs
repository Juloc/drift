// The map builder's page (tools/maps): its editing rules (model.mjs) as plain functions, and the page's files:
// no inline script or style, every file it names is there, every script parses and finds what it imports.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { blank, validate, LIMITS } from '../../game/sim/maps/place.mjs';
import { at, sample } from '../../game/sim/maps/geometry.mjs';
import * as M from '../../tools/maps/model.mjs';

const { hypot, abs, PI } = Math;
const P = (x, z, y = 0, width = 6.2, bank = 0) => ({ x, z, y, width, bank });
const place = (points, more = {}) => ({ ...blank('pass'), points, ...more });
const road = () => place([P(0, 0, 10), P(0, -100, 6), P(60, -160, 2, 8, 3), P(140, -160, 0)], { start: { s: 40, gateEvery: 300, slots: 8 } });
const near = (a, b, by, what = 'value') => assert.ok(abs(a - b) <= by, `${what}: ${a} is not within ${by} of ${b}`);
const size = { w: 800, h: 600 };

test('map builder: the view turns metres into pixels and back, zooms at the pointer and fits a place', () => {
  const view = { x: 50, z: -20, k: 4 };
  assert.deepEqual(M.toScreen(view, size, 50, -20), [400, 300]);
  assert.deepEqual(M.toScreen(view, size, 60, -20), [440, 300]);
  assert.deepEqual(M.toWorld(view, size, ...M.toScreen(view, size, 12.5, 7.25)), [12.5, 7.25]);
  const zoomed = M.zoomAt(view, size, 100, 500, 2),
    before = M.toWorld(view, size, 100, 500),
    after = M.toWorld(zoomed, size, 100, 500);
  assert.equal(zoomed.k, 8);
  near(after[0], before[0], 1e-9);
  near(after[1], before[1], 1e-9);
  assert.equal(M.zoomAt(view, size, 0, 0, 1e6).k, M.ZOOM[1]);
  assert.equal(M.zoomAt(view, size, 0, 0, 1e-6).k, M.ZOOM[0]);
  assert.deepEqual(M.panBy(view, 40, -20), { x: 40, z: -15, k: 4 });
  const all = M.fit([0, -200, 400, 0], size, 40);
  assert.deepEqual([all.x, all.z], [200, -100]);
  near(all.k, 720 / 400, 1e-9, 'the wider side decides');
  const [x0, y0] = M.toScreen(all, size, 0, -200),
    [x1, y1] = M.toScreen(all, size, 400, 0);
  assert.ok(x0 >= 39.9 && x1 <= 760.1 && y0 >= 39.9 && y1 <= 560.1);
  assert.deepEqual(M.extent(blank('pass')), [-60, -60, 60, 60]);
  assert.deepEqual(M.extent(road()), [-10, -170, 150, 10]);
  assert.equal(M.gridStep(4), 10);
  assert.equal(M.gridStep(0.3), 200);
  assert.equal(M.gridStep(40), 1);
});

test('map builder: a new point takes its neighbour\'s height, width and bank, and never touches the place it came from', () => {
  const start = blank('pass'),
    one = M.addPoint(start, 10.04, -3.96);
  assert.equal(start.points.length, 0);
  assert.deepEqual(one.place.points, [{ x: 10, z: -4, y: 0, width: 6.2, bank: 0 }]);
  assert.equal(one.index, 0);
  const base = road(),
    end = M.addPoint(base, 200, -160);
  assert.equal(end.index, 4);
  assert.deepEqual(end.place.points[4], { x: 200, z: -160, y: 0, width: 6.2, bank: 0 });
  const mid = M.addPoint(base, 70, -120, 2);
  assert.equal(mid.index, 3);
  assert.deepEqual(mid.place.points[3], { x: 70, z: -120, y: 2, width: 8, bank: 3 });
  assert.equal(base.points.length, 4);
  assert.deepEqual(validate(mid.place), []);
  const full = place(Array.from({ length: LIMITS.points }, (_, i) => P(i * 10, 0)));
  assert.equal(M.addPoint(full, 0, 50).index, -1);
});

test('map builder: a point put in on the road lies on the road, between the right two points, with the road\'s height there', () => {
  const base = road(),
    line = sample(base.points, false),
    s = (line.knots[1] + line.knots[2]) / 2,
    c = at(line, s),
    made = M.insertOnLine(base, line, s);
  assert.equal(made.index, 2);
  assert.equal(made.place.points.length, 5);
  const p = made.place.points[2];
  near(hypot(p.x - c.x, p.z - c.z), 0, 0.08);
  near(p.y, c.y, 0.06);
  near(p.width, c.width, 0.06);
  assert.deepEqual(made.place.points[1], base.points[1]);
  assert.deepEqual(made.place.points[3], base.points[2]);
  assert.equal(M.insertOnLine(base, line, 5).index, 1);
  assert.equal(M.insertOnLine(base, line, line.length - 5).index, 3);
  const loop = place([P(0, 0), P(100, 0), P(100, 100), P(0, 100)], { closed: true }),
    ring = sample(loop.points, true);
  assert.equal(M.insertOnLine(loop, ring, ring.length - 5).index, 4, 'on the stretch back to the first point');
  assert.deepEqual(validate(made.place), []);
});

test('map builder: a point\'s values stay inside the limits; its stretch\'s scenery can be set and cleared', () => {
  const base = road();
  let next = M.setPoint(base, 1, { x: 12.345, z: 99999, y: -9999, width: 100, bank: -40 });
  assert.deepEqual(next.points[1], { x: 12.3, z: LIMITS.reach, y: LIMITS.height[0], width: LIMITS.width[1], bank: LIMITS.bank[0] });
  assert.deepEqual(base.points[1], P(0, -100, 6));
  next = M.setPoint(base, 1, { scenery: { left: 'open', lamps: 'both' } });
  assert.deepEqual(next.points[1].scenery, { left: 'open', lamps: 'both' });
  next = M.setPoint(next, 1, { scenery: { left: null } });
  assert.deepEqual(next.points[1].scenery, { lamps: 'both' });
  next = M.setPoint(next, 1, { scenery: { lamps: null } });
  assert.ok(!('scenery' in next.points[1]));
  assert.deepEqual(validate(next), []);
});

test('map builder: a loop needs three points, and stops being one when a point too many is deleted', () => {
  const base = road();
  assert.equal(M.setClosed(base, true).closed, true);
  assert.equal(M.setClosed(place([P(0, 0), P(0, -50)]), true).closed, false);
  const three = M.deletePoint(M.setClosed(base, true), 0);
  assert.equal(three.closed, true);
  assert.equal(three.points.length, 3);
  const two = M.deletePoint(three, 2);
  assert.equal(two.closed, false);
  assert.deepEqual(two.points, [base.points[1], base.points[2]]);
});

test('map builder: the road driven the other way: the points turned, left and right changed, and twice is the place again', () => {
  const base = road();
  base.points[0].scenery = { left: 'open', trees: 'left' };
  base.points[2].scenery = { right: 'wall', lamps: 'both' };
  base.scenery = { left: 'wall', right: 'rail', trees: 'right', lamps: 'none' };
  base.zones = [{ from: 10, to: 40, side: 'left' }];
  const back = M.reverse(base);
  assert.deepEqual(back.points.map((p) => [p.x, p.z]), [[140, -160], [60, -160], [0, -100], [0, 0]]);
  assert.equal(back.points[1].bank, -3);
  assert.deepEqual(back.points[0].scenery, { left: 'wall', lamps: 'both' }, 'the last stretch is the first now, its right is the left');
  assert.deepEqual(back.points[2].scenery, { right: 'open', trees: 'right' });
  assert.ok(!('scenery' in back.points[1]) && !('scenery' in back.points[3]));
  assert.deepEqual(back.scenery, { left: 'rail', right: 'wall', trees: 'left', lamps: 'none' });
  assert.deepEqual(back.zones, []);
  const again = M.reverse(back);
  assert.deepEqual(again.points, base.points);
  assert.deepEqual(again.scenery, base.scenery);
  const loop = place([P(0, 0), P(100, 0), P(100, 100), { ...P(0, 100), scenery: { left: 'open' } }], { closed: true });
  assert.deepEqual(M.reverse(loop).points[3].scenery, { right: 'open' }, 'a loop\'s closing stretch stays the closing stretch');
  assert.deepEqual(M.reverse(M.reverse(loop)).points, loop.points);
});

test('map builder: things, clips and zones are set down, changed and taken away', () => {
  const base = road(),
    line = sample(base.points, false);
  const cone = M.addObject(base, 'cone', 3.04, -20.06, -PI / 2);
  assert.deepEqual(cone.place.objects, [{ type: 'cone', x: 3, z: -20.1, h: 4.71 }]);
  const moved = M.setItem(cone.place, 'objects', 0, { x: 8.26, z: -25, h: 7, type: 'lamp' });
  assert.deepEqual(moved.objects[0], { type: 'lamp', x: 8.3, z: -25, h: 0.72 });
  assert.equal(M.deleteItem(moved, 'objects', 0).objects.length, 0);
  const clip = M.addClip(base, 5, -50);
  assert.deepEqual(clip.place.clips, [{ x: 5, z: -50, r: 9 }]);
  assert.equal(M.setItem(clip.place, 'clips', 0, { r: 99 }).clips[0].r, LIMITS.clipRadius[1]);
  const zone = M.addZone(base, line, 50, -4);
  assert.deepEqual(zone.place.zones, [{ from: 35, to: 65, side: 'left' }]);
  assert.deepEqual(M.addZone(base, line, 5, 4).place.zones, [{ from: 0, to: 20, side: 'right' }], 'a road from A to B stops at its ends');
  const loop = place([P(0, 0), P(100, 0), P(100, 100), P(0, 100)], { closed: true }),
    ring = sample(loop.points, true),
    over = M.addZone(loop, ring, 5, 4).place.zones[0];
  assert.ok(over.from > over.to && over.from > ring.length - 12, 'on a loop a zone may run over the start');
  assert.deepEqual(M.setItem(zone.place, 'zones', 0, { from: 12.4, side: 'right' }).zones[0], { from: 12, to: 65, side: 'right' });
  for (const made of [cone.place, moved, clip.place, zone.place]) assert.deepEqual(validate(made), []);
  assert.deepEqual(base.objects.length + base.clips.length + base.zones.length, 0);
});

test('map builder: the start line, the gate distance, the grid and a ground\'s rectangle', () => {
  const base = road();
  assert.deepEqual(M.setStart(base, { s: 61.6 }).start, { s: 62, gateEvery: 300, slots: 8 });
  assert.equal(M.setStart(base, { gateEvery: 20 }).start.gateEvery, LIMITS.gateEvery[0]);
  assert.equal(M.setStart(base, { gateEvery: 154 }).start.gateEvery, 150);
  assert.equal(M.setStart(base, { slots: 40 }).start.slots, LIMITS.slots[1]);
  assert.equal(M.setStart(base, { s: -5 }).start.s, 0);
  const ground = M.fitGround({ ...base, kind: 'ground' }, 20);
  assert.deepEqual(ground.ground, { x0: -20, z0: -180, x1: 160, z1: 20 });
  assert.deepEqual(validate(ground), []);
  assert.ok(!('ground' in M.fitGround(ground, null)));
  assert.ok(!('ground' in base));
});

test('map builder: what a click hits: a point before a thing, the start line, a zone, the road, or nothing', () => {
  const base = { ...road(), objects: [{ type: 'cone', x: 0, z: -100, h: 0 }, { type: 'lamp', x: 30, z: -40, h: 0 }], clips: [{ x: -20, z: -60, r: 9 }], zones: [{ from: 60, to: 90, side: 'left' }] },
    line = sample(base.points, false),
    view = { x: 0, z: -60, k: 4 },
    hit = (x, z, reach = 10) => M.pick(base, line, view, size, ...M.toScreen(view, size, x, z), reach);
  assert.deepEqual(hit(0.5, -100.5), { kind: 'point', index: 1 }, 'the point wins over the cone on the same spot');
  assert.deepEqual(hit(30.5, -40), { kind: 'object', index: 1 });
  assert.deepEqual(hit(-20, -61), { kind: 'clip', index: 0 });
  assert.deepEqual(hit(at(line, 40.2).x + 1, at(line, 40.2).z), { kind: 'start', index: 0 });
  const c = at(line, 75),
    beside = (out) => hit(c.x + c.rx * out, c.z + c.rz * out);
  assert.deepEqual(beside(-5), { kind: 'zone', index: 0 }, 'the band beside the left edge');
  assert.equal(beside(4).kind, 'line', 'the other side of the road is only road');
  assert.equal(beside(-1.5).kind, 'line', 'and so is the road itself');
  const early = at(line, 20),
    on = hit(early.x + 1, early.z);
  assert.equal(on.kind, 'line');
  near(on.s, 20, 0.5);
  assert.equal(hit(60, -20), null);
  assert.deepEqual(M.pick(base, line, view, size, ...M.toScreen(view, size, 3.5, -100), 22), { kind: 'point', index: 1 }, 'a finger reaches further');
  assert.equal(M.pick(blank('pass'), null, view, size, 10, 10), null);
});

test('map builder: the chosen thing is found again, or is gone', () => {
  const base = { ...road(), objects: [{ type: 'cone', x: 0, z: 0, h: 0 }] };
  assert.equal(M.chosen(base, { kind: 'point', index: 3 }), base.points[3]);
  assert.equal(M.chosen(base, { kind: 'point', index: 4 }), null);
  assert.equal(M.chosen(base, { kind: 'object', index: 0 }), base.objects[0]);
  assert.equal(M.chosen(base, { kind: 'zone', index: 0 }), null);
  assert.equal(M.chosen(base, { kind: 'start', index: 0 }), base.start);
  assert.equal(M.chosen(base, null), null);
});

test('map builder: undo and redo walk the steps, a new change forgets what was undone', () => {
  const steps = M.history(3);
  assert.equal(steps.canUndo || steps.canRedo, false);
  assert.equal(steps.undo('a'), null);
  steps.commit('a');
  steps.commit('b');
  assert.equal(steps.undo('c'), 'b');
  assert.equal(steps.undo('b'), 'a');
  assert.equal(steps.undo('a'), null);
  assert.equal(steps.redo('a'), 'b');
  assert.equal(steps.redo('b'), 'c');
  assert.equal(steps.redo('c'), null);
  assert.equal(steps.undo('c'), 'b');
  steps.commit('b');
  assert.equal(steps.canRedo, false, 'a change after an undo drops the steps forward');
  for (const s of ['d', 'e', 'f', 'g']) steps.commit(s);
  let n = 0;
  while (steps.undo('x') !== null) n++;
  assert.equal(n, 3, 'only the last steps are kept');
  steps.commit('a');
  steps.clear();
  assert.equal(steps.canUndo, false);
});

// ---- The page's files ----

const DIR = 'tools/maps',
  page = readFileSync(join(DIR, 'index.html'), 'utf8'),
  scripts = readdirSync(DIR).filter((f) => /\.(js|mjs)$/.test(f));

test('map builder: the page has no inline script, style or handler, and every file it names is there', () => {
  assert.ok(!/<script(?![^>]*\ssrc=)[^>]*>/i.test(page), 'an inline script');
  assert.ok(!/<style[\s>]/i.test(page), 'an inline style sheet');
  assert.ok(!/\sstyle\s*=/i.test(page), 'a style attribute');
  assert.ok(!/\son[a-z]+\s*=/i.test(page), 'an inline handler');
  assert.ok(!/https?:\/\//i.test(page), 'nothing is loaded from elsewhere');
  const named = [...page.matchAll(/<(?:script[^>]*\ssrc|link[^>]*\shref)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(named.sort(), ['editor.css', 'editor.js']);
  for (const ref of named) assert.ok(existsSync(join(DIR, ref)), ref);
  for (const option of page.matchAll(/<option value="([a-z-]+)"/g)) assert.ok(existsSync(join('game/data/places', option[1] + '.json')), 'the example ' + option[1]);
  for (const id of readFileSync(join(DIR, 'editor.js'), 'utf8').matchAll(/\$\('([a-zA-Z]+)'\)/g)) assert.ok(page.includes(`id="${id[1]}"`), 'the page has #' + id[1]);
});

test('map builder: every script of the page parses and finds the files and names it imports', async () => {
  assert.ok(scripts.includes('editor.js') && scripts.includes('model.mjs') && scripts.includes('draw.js'));
  for (const f of scripts) {
    const file = join(DIR, f),
      src = readFileSync(file, 'utf8');
    execFileSync(process.execPath, ['--input-type=module', '--check'], { input: src, stdio: ['pipe', 'pipe', 'pipe'] });
    assert.ok(!/\b(eval|innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/.test(src), f + ' builds the page from text');
    assert.ok(!/\bfetch\((?!`\.\.\/\.\.\/game\/data\/places\/)/.test(src), f + ' fetches something other than an example place');
    for (const m of src.matchAll(/^\s*import\s+(?:\{([^}]*)\}|\*\s+as\s+[\w$]+)\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
      const target = resolve(dirname(file), m[2]);
      assert.ok(existsSync(target), `${f} imports ${m[2]}, which is not there`);
      if (!m[1]) continue;
      const text = readFileSync(target, 'utf8');
      for (const part of m[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0];
        if (name) assert.ok(new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let|class)\\s+${name.replace('$', '\\$')}\\b`).test(text) || new RegExp(`export\\s+const\\s+[^;]*\\b${name}\\s*=`).test(text), `${f} imports { ${name} } from ${m[2]}, which does not export it`);
      }
    }
  }
});
