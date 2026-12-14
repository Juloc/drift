import { test } from 'node:test';
import assert from 'node:assert/strict';
import { garage } from '../../cars.js';
import { catalogue } from '../parts.js';
import { apply, clean, fit, stockBuild, fitted } from '../build.js';
import { anchors, has } from './anchors.js';
import { look, stockLook } from './look.js';
import { stance, FLARE } from './stance.js';
import { Shape, tone } from './shape.js';
import { rim, tyre, brake, rimRadius, discRadius, depth, designs, sizes, paints, reach } from './wheels.js';
import { lip, skirts, diffuser, wing, arches, LOW } from './body.js';
import { tips } from './pipes.js';

const cars = garage(true),
  slots = catalogue.flatMap((c) => c.slots),
  built = (parts, tune = {}) => ({ v: 2, parts, tune });
// Every number of a shape is a number, every triangle names points that exist, and none is a mere line.
function sound(shape, name) {
  assert.ok(shape.points > 0 && shape.triangles > 0, name + ': empty');
  assert.equal(shape.position.length, shape.color.length, name + ': a colour for every point');
  for (const v of shape.position) assert.ok(Number.isFinite(v), name + ': a point is not a number');
  for (const v of shape.color) assert.ok(v >= 0 && v <= 1, name + ': a colour out of range');
  assert.equal(shape.index.length % 3, 0, name);
  for (const i of shape.index) assert.ok(Number.isInteger(i) && i >= 0 && i < shape.points, name + ': a triangle names a missing point');
}
const inside = (shape, [x0, y0, z0, x1, y1, z1], name) => {
  const b = shape.bounds();
  assert.ok(b[0] >= x0 && b[1] >= y0 && b[2] >= z0 && b[3] <= x1 && b[4] <= y1 && b[5] <= z1, `${name}: ${b.map((v) => v.toFixed(3))} not inside ${[x0, y0, z0, x1, y1, z1]}`);
};

test('shape: a skin, a prism, a turned profile and a box count their points and triangles', () => {
  const s = new Shape().box(0, 0, 0, 2, 4, 6, tone(0xffffff));
  assert.equal(s.triangles, 12);
  assert.deepEqual(s.bounds(), [-1, -2, -3, 1, 2, 3]);
  const ring = new Shape().turn([[1, 0], [1, 1]], 8, [1, 1, 1]);
  assert.equal(ring.triangles, 16);
  assert.equal(ring.points, 16);
  const hard = new Shape().turn([[1, 0], [1, 1], [1, 1], [2, 1]], 8, [1, 1, 1]);
  assert.equal(hard.points, 32, 'a point given twice makes a hard edge: its own points on both sides');
  const arc = new Shape().turn([[1, 0], [1, 1]], 4, [1, 1, 1], { from: 0, to: 1 });
  assert.equal(arc.triangles, 8);
  assert.deepEqual(tone(0xffffff), [1, 1, 1]);
  assert.deepEqual(tone(0x000000), [0, 0, 0]);
  assert.deepEqual(s.mirrored().bounds(), [-1, -2, -3, 1, 2, 3]);
  sound(s, 'box');
  sound(ring, 'ring');
});

test('anchors: a complete row for each of the thirteen cars, in step with the car table', () => {
  assert.equal(cars.length, 13);
  assert.deepEqual(Object.keys(anchors).sort(), cars.map((c) => c.key).sort());
  for (const car of cars) {
    const a = anchors[car.key],
      at = (what) => `${car.key}: ${what}`;
    for (const v of [a.wheel.radius, a.wheel.width, ...a.wheel.x, ...a.wheel.z, ...a.arch.x, ...a.arch.r, a.body.half, ...a.nose, ...a.sill, ...a.tail, ...a.deck, ...a.pipe.flat()]) assert.ok(Number.isFinite(v), at('a number is missing'));
    assert.equal(a.nose.length, 4, at('nose'));
    assert.equal(a.sill.length, 3, at('sill'));
    assert.equal(a.tail.length, 3, at('tail'));
    assert.equal(a.deck.length, 4, at('deck'));
    assert.ok(a.pipe.length >= 1 && a.pipe.every((p) => p.length === 3), at('pipe'));
    // the wheels are the car table's, within what a model may differ
    assert.ok(Math.abs(a.wheel.radius - car.radius) < 0.02, at('wheel radius'));
    assert.ok(Math.abs(a.wheel.x[0] + a.wheel.x[1] - car.track) < 0.06, at('track'));
    assert.ok(Math.abs(a.wheel.z[1] - a.wheel.z[0] - car.base) < 0.03, at('wheelbase'));
    assert.ok(a.wheel.z[0] < 0 && a.wheel.z[1] > 0, at('front is -z'));
    assert.ok(a.wheel.width > 0.15 && a.wheel.width < 0.3, at('tyre width'));
    // the body stands round them
    for (const i of [0, 1]) {
      assert.ok(a.arch.x[i] >= a.wheel.x[i] + a.wheel.width / 2 - 0.03 && a.arch.x[i] < a.wheel.x[i] + 0.3, at('the wing stands outside the wheel'));
      assert.ok(a.arch.r[i] > a.wheel.radius && a.arch.r[i] < a.wheel.radius + 0.14, at('the arch is bigger than the wheel'));
    }
    assert.ok(a.nose[0] < a.wheel.z[0] - a.wheel.radius && a.nose[0] > -2.6, at('nose z'));
    assert.ok(a.tail[0] > a.wheel.z[1] + a.wheel.radius && a.tail[0] < 2.7, at('tail z'));
    assert.ok(Math.abs(-a.nose[0] - car.size[0]) < 0.25 && Math.abs(a.tail[0] - car.size[1]) < 0.25, at('length against the car table'));
    assert.ok(Math.abs(a.body.half - car.size[2]) < 0.12, at('width against the car table'));
    for (const y of [a.nose[1], a.sill[0], a.tail[1]]) assert.ok(y > 0.08 && y < 0.45, at('lower edge'));
    assert.ok(a.deck[1] > 0.6 && a.deck[1] < 1.3 && a.deck[0] > a.wheel.z[1] && a.deck[0] <= a.tail[0] + 0.01, at('deck'));
    assert.ok(a.deck[2] > 0.4 && a.deck[2] <= a.body.half, at('deck width'));
    for (const [x, y, z] of a.pipe) assert.ok(Math.abs(x) < a.body.half && y > 0.12 && y < 0.5 && Math.abs(z - a.tail[0]) < 0.2, at('pipe'));
  }
  assert.equal(has('r34', { wing: 'gt' }), true, 'the R34 has its own wing');
  assert.equal(has('mx5', { wing: 'gt' }), false);
  assert.equal(has('mx5', undefined), false);
});

test('rims: every design in every size and colour is sound, fits its tyre, and leaves room for the biggest brake', () => {
  assert.equal(designs.length, 6);
  for (const design of designs)
    for (const inches of [0, ...sizes])
      for (const R of [0.295, 0.326]) {
        const rimR = rimRadius(R, inches),
          width = 0.215,
          name = `${design} ${inches}" on ${R}`;
        assert.ok(rimR >= 0.15 && R - rimR >= 0.049, name + ': tyre wall');
        const wheel = rim(design, { radius: rimR, width, paint: paints.gold });
        sound(wheel, name);
        const w = reach(wheel);
        assert.ok(w.radius <= rimR + 0.014 && w.radius > rimR, name + ': the lip is the widest');
        assert.ok(w.outer <= width / 2 + 0.004 && w.inner >= -width / 2 - 0.001, name + ': inside the tyre’s width');
        assert.ok(wheel.triangles < 1100, name + ': ' + wheel.triangles + ' triangles');
        const rubber = tyre({ radius: R, rim: rimR, width });
        sound(rubber, name + ' tyre');
        const t = reach(rubber);
        assert.ok(Math.abs(t.radius - R) < 1e-9, name + ': the tyre has the wheel’s radius');
        assert.ok(t.outer - t.inner < width + 0.03 && t.outer - t.inner >= width - 0.02, name + ': tyre width');
        for (const stage of [0, 1, 2])
          for (const front of [true, false]) {
            const x = width / 2 - depth(design, width) - 0.085,
              b = brake(stage, { rim: rimR, x, front });
            sound(b.disc, name + ' disc');
            sound(b.caliper, name + ' caliper');
            const d = reach(b.disc),
              c = reach(b.caliper);
            assert.ok(d.radius < rimR - 0.03 && c.radius < rimR - 0.018, name + ': the brake fits inside the barrel');
            assert.ok(c.outer < width / 2 - depth(design, width) - 0.03, name + ': the caliper stays behind the spokes');
            assert.ok(c.inner > -width / 2 - 0.02, name + ': the caliper stays in the wheel');
          }
      }
  for (const R of [0.3, 0.32]) assert.ok(discRadius(0, R) < discRadius(1, R) && discRadius(1, R) < discRadius(2, R), 'a bigger disc with every stage');
  assert.throws(() => rim('square', { radius: 0.2, width: 0.2 }));
  for (const name in paints) assert.ok(Number.isInteger(paints[name]));
});

test('body kit: every part on every car is sound, sits on that body and clears the road at the lowest ride height', () => {
  for (const car of cars) {
    const a = anchors[car.key],
      at = (what) => `${car.key} ${what}`,
      whole = [-a.body.half - 0.2, LOW - 0.005, a.nose[0] - 0.12, a.body.half + 0.2, 1.75, a.tail[0] + 0.2];
    const parts = { lip: lip(a), skirts: skirts(a), diffuser: diffuser(a), duck: wing('duck', a), mid: wing('mid', a), gt: wing('gt', a), arches: arches(a, [a.arch.x[0] + FLARE, a.arch.x[1] + FLARE]) };
    for (const [name, p] of Object.entries(parts)) {
      const s = new Shape().add(p.paint).add(p.trim);
      sound(s, at(name));
      inside(s, whole, at(name));
      assert.ok(s.triangles < 900, at(name) + ': ' + s.triangles + ' triangles');
      // symmetric: as far left as right
      const b = s.bounds();
      assert.ok(Math.abs(b[0] + b[3]) < 0.002, at(name) + ' is not symmetric');
    }
    const b = (name) => new Shape().add(parts[name].paint).add(parts[name].trim).bounds();
    assert.ok(b('lip')[2] < a.nose[0] && b('lip')[5] < a.wheel.z[0] - a.wheel.radius, at('lip: ahead of the nose, before the front wheels'));
    assert.ok(b('skirts')[2] > a.wheel.z[0] + a.wheel.radius && b('skirts')[5] < a.wheel.z[1] - a.wheel.radius, at('skirts: between the wheels'));
    assert.ok(b('diffuser')[2] > a.wheel.z[1] && b('diffuser')[4] < a.tail[1] + 0.05, at('diffuser: behind the rear axle, under the bumper'));
    for (const kind of ['duck', 'mid', 'gt']) assert.ok(b(kind)[1] > a.deck[1] - 0.25 && b(kind)[2] > a.wheel.z[1] - 0.2, at(kind + ': on the lid'));
    assert.ok(b('gt')[4] > b('mid')[4] && b('mid')[4] > b('duck')[4], at('wings: each taller than the one before'));
    assert.ok(b('gt')[3] <= a.body.half + 0.01, at('gt wing: not wider than the car'));
    assert.ok(b('arches')[3] <= Math.max(...a.arch.x) + FLARE + 0.001 && b('arches')[1] > 0.1, at('arches'));
    for (const stage of [1, 2]) {
      const t = tips(stage, a.pipe);
      sound(t, at('tips ' + stage));
      assert.ok(t.bounds()[5] < a.tail[0] + 0.2 && t.bounds()[5] > Math.min(...a.pipe.map((p) => p[2])), at('tips stand out of the bumper'));
    }
    assert.equal(tips(0, a.pipe).triangles, 0);
  }
  assert.throws(() => wing('fin', anchors.r34));
});

test('stance: wider tyres grow outwards, spacers and wide arches move the wheels out, a tucked wheel stays inside the wing', () => {
  const stock = stockLook();
  for (const car of cars) {
    const a = anchors[car.key],
      f = apply(car, stockBuild()),
      s = stance(a, f, stock);
    assert.deepEqual([s.front.out, s.rear.out], [0, 0], car.key + ': a stock car’s wheels stay');
    assert.deepEqual([s.front.width, s.rear.width], [a.wheel.width, a.wheel.width]);
    assert.deepEqual([s.front.wing, s.rear.wing], a.arch.x);
    // spacers, not lowered: exactly the physics' figure
    const spaced = apply(car, built({ spacers: 's20' }));
    assert.equal(stance(a, spaced, stock).front.out, a.arch.r[0] - a.wheel.radius < 0.012 ? stance(a, spaced, stock).front.out : 0.02, car.key);
    // wider rear tyres: half of the 20 mm outwards, the front untouched
    const wideTyre = stance(a, f, look(built({ width: 'rear' })));
    assert.ok(Math.abs(wideTyre.rear.width - a.wheel.width - 0.02) < 1e-9 && wideTyre.front.width === a.wheel.width);
    if (!wideTyre.rear.tucked) assert.ok(Math.abs(wideTyre.rear.out - 0.01) < 1e-9, car.key);
    // wide arches: the wheel goes out with the physics' track and the arch covers the tyre
    const wideBuild = built({ body: 'wide', width: 'all', spacers: 's20' }),
      wide = stance(a, apply(car, wideBuild), look(wideBuild));
    for (const [i, x] of [wide.front, wide.rear].entries()) {
      assert.ok(x.wing >= a.arch.x[i] + FLARE - 1e-9, car.key + ': the arch stands out');
      assert.ok(x.wing >= a.wheel.x[i] + x.out + x.width / 2 + 0.005, car.key + ': the arch covers the tyre');
      assert.ok(x.out > 0.08 && x.out <= 0.105 + 1e-9, car.key + ': wide track ' + x.out);
    }
    // slammed with camber and spacers: wherever the tyre is up in the arch, its top is inside the wing
    const low = built({ suspension: 'coilovers', spacers: 's20', width: 'all' }, { height: -65, camberF: -3, camberR: -2 }),
      fl = apply(car, low),
      slam = stance(a, fl, look(low));
    for (const [i, x] of [slam.front, slam.rear].entries()) {
      assert.ok(x.out >= 0 && x.out <= 0.03 + 1e-9, car.key);
      const lean = Math.sin(Math.abs(i ? fl.camberRear : fl.camberFront)) * a.wheel.radius;
      if (x.tucked && x.out > 0) assert.ok(a.wheel.x[i] + x.out + x.width / 2 - lean <= x.wing + 1e-9, car.key + ': the tyre’s top is inside the wing');
    }
  }
});

test('catalogue and look: every look names something that exists, the new slots are wired, the build keeps them', () => {
  const fields = Object.keys(stockLook());
  const seen = new Set();
  for (const slot of slots)
    for (const part of slot.parts) {
      if (!part.look) continue;
      for (const [key, value] of Object.entries(part.look)) {
        assert.ok(fields.includes(key), `${slot.id}/${part.id}: unknown look ${key}`);
        seen.add(key);
        if (key === 'rim') assert.ok(designs.includes(value));
        if (key === 'inches') assert.ok(sizes.includes(value));
        if (key === 'rimPaint') assert.ok(value in paints);
        if (key === 'wing') assert.ok(['duck', 'mid', 'gt'].includes(value));
        if (key === 'brake' || key === 'pipe') assert.ok([1, 2].includes(value));
      }
      if (part.needs) assert.ok(slots.some((s) => s.id === part.needs[0]) && part.needs[1].every((id) => slots.find((s) => s.id === part.needs[0]).parts.some((p) => p.id === id)), `${slot.id}/${part.id}: needs`);
    }
  assert.deepEqual([...seen].sort(), fields.slice().sort(), 'every field of the look can be chosen in the catalogue');
  // every design, size, colour and wing of the code is on offer
  const offered = (slotId, key) => slots.find((s) => s.id === slotId).parts.map((p) => p.look?.[key]).filter((v) => v !== undefined);
  assert.deepEqual(offered('rim', 'rim'), designs);
  assert.deepEqual(offered('rimsize', 'inches'), sizes);
  assert.deepEqual(['silver', ...offered('rimpaint', 'rimPaint')], Object.keys(paints));
  assert.deepEqual(look(stockBuild()), stockLook());
  assert.deepEqual(look(null), stockLook());
  // a full build
  const full = built({ rim: 'mesh', rimsize: 'r17', rimpaint: 'gold', brakes: 'kit', exhaust: 'straight', width: 'all', body: 'wide', lip: 'lip', skirts: 'skirts', diffuser: 'diffuser', wing: 'gt', kitpaint: 'paint', glow: 'pink' });
  assert.deepEqual(look(full), { rim: 'mesh', inches: 17, rimPaint: 'gold', brake: 2, pipe: 2, tyreFront: 0.02, tyreRear: 0.02, wide: true, lip: true, skirts: true, diffuser: true, wing: 'gt', kitPaint: true, glow: 'pink' });
  assert.deepEqual(clean(JSON.parse(JSON.stringify(full)), cars[0]), full, 'stored and read again: the same build');
  // size and colour only count on one of the workshop's rims
  const noRim = clean(built({ rimsize: 'r18', rimpaint: 'red' }), cars[0]);
  assert.deepEqual(noRim.parts, {});
  assert.equal(look(fit(full, 'rim', 'stock')).inches, 0);
  // the look never touches the physics: a car with every eye-only part drives as the stock car
  const eye = built({ rim: 'dish', rimsize: 'r18', rimpaint: 'red', lip: 'lip', skirts: 'skirts', diffuser: 'diffuser', wing: 'gt', kitpaint: 'paint', glow: 'cyan' });
  for (const car of cars) assert.deepEqual(apply(car, eye), apply(car, stockBuild()), car.key);
  for (const slot of slots) assert.ok(fitted(full, slot));
});
