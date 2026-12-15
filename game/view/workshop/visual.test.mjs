// The visible parts: the catalogue offers every part of the fitting kit once, a build's look is the kit's
// choice, parts for the eye change no figure, and a look fits in four bytes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { catalogue } from '../../data/parts.js';
import { stockBuild, apply } from '../../sim/build.js';
import { cars } from '../../sim/cars.js';
import { slots, profiles, partNames } from '../../kit/fit/workshop.js';
import { look, lookKey, stockLook, kitOf, has, pack, unpack, packBits, glows, rimSize, KIT_RIM, flushOut, flares, FLUSH, nudgeOf, stockMask } from './look.js';

const built = (parts) => ({ ...stockBuild(), parts });
const offered = () => {
  const all = [];
  for (const category of catalogue) for (const slot of category.slots) for (const part of slot.parts) if (part.look) all.push({ slot, part });
  return all;
};

test('the catalogue offers each of the kit\'s 41 parts exactly once, in a slot of its own, and every model is there', () => {
  const seen = new Map();
  for (const { slot, part } of offered())
    for (const [k, v] of Object.entries(part.look)) {
      if (k === 'glow') {
        assert.ok(glows.includes(v), 'glow ' + v);
        continue;
      }
      assert.ok(slots[k]?.includes(v), `${slot.id}/${part.id}: ${k} ${v} is a part of the kit`);
      if (slot.id === 'body') continue; // the wide body's default flare, not a choice of its own
      assert.ok(!seen.has(k + '/' + v), `${k}/${v} is offered once`);
      seen.set(k + '/' + v, slot.id);
    }
  const all = Object.entries(slots).flatMap(([k, list]) => list.map((v) => k + '/' + v));
  assert.equal(all.length, 41);
  assert.deepEqual([...seen.keys()].sort(), all.sort());
  for (const k of Object.keys(slots)) assert.equal(new Set(all.filter((p) => p.startsWith(k + '/')).map((p) => seen.get(p))).size, 1, k + ': one slot');
  for (const name of partNames) assert.ok(existsSync(new URL('../../assets/parts/' + name + '.glb', import.meta.url)), name + '.glb');
  for (const { part } of offered()) assert.ok(part.name.de && part.name.en && part.text.de && part.text.en, part.id + ': named in both languages');
});

test('every car has a row in the kit; a car without one would take no kit part', () => {
  const with_ = cars.filter((car) => kitOf(car.key));
  assert.equal(with_.length, cars.length);
  assert.equal(Object.keys(profiles).length, 12);
  assert.equal(kitOf('ae-black'), 'ae86');
  for (const car of with_) assert.ok(profiles[kitOf(car.key)].wheel.fl, car.key);
  assert.equal(has('no-such-car', { rim: 'five' }), true);
  assert.equal(has('no-such-car', { glow: 'blue' }), false, 'the underglow is the game\'s own: every car');
  assert.equal(has('r34', { wing: 'gt' }), false);
  assert.equal(has('r34', undefined), false);
});

test('a build\'s look: each part on its own, freely combined, stock where nothing is fitted', () => {
  assert.deepEqual(look(null), stockLook());
  assert.deepEqual(look(stockBuild()), { kit: {}, glow: '' });
  assert.deepEqual(look(built({ wing: 'swan' })), { kit: { wing: 'swan' }, glow: '' });
  const full = look(built({ rim: 'gt-sweep', brake: 'large', tips: 'small', wing: 'bridge', flare: 'track', lip: 'street', skirt: 'club', rear: 'track', diffuser: 'club', glow: 'cyan' }));
  assert.deepEqual(full, { kit: { exhaust: 'stock', rim: 'gt-sweep', brake: 'large', flare: 'track', lip: 'street', skirt: 'club', rear: 'track', diffuser: 'club', wing: 'bridge' }, glow: 'cyan' });
  assert.deepEqual(look(built({ body: 'wide' })).kit, { flare: 'club' }, 'the wide body shows a flare');
  assert.deepEqual(look(built({ body: 'wide', flare: 'street' })).kit, { flare: 'street' }, 'and the flare picked wins');
  assert.notEqual(lookKey(full), lookKey(look(built({ rim: 'gt-sweep' }))));
  assert.equal(lookKey(look(built({ ecu: 's1' }))), lookKey(stockLook()), 'a part without a look changes nothing seen');
});

test('parts for the eye change no figure of the car', () => {
  const car = cars[0],
    plain = apply(car, stockBuild()),
    dressed = apply(car, built({ rim: 'mesh', brake: 'large', tips: 'quad', wing: 'gt', flare: 'track', lip: 'track', skirt: 'track', rear: 'track', diffuser: 'track', glow: 'red' }));
  assert.deepEqual(dressed, plain);
});

test('a look fits in four bytes and comes back as it went', () => {
  assert.ok(packBits <= 32, packBits + ' bits');
  assert.equal(pack(stockLook()), 0);
  const all = Object.entries(slots);
  for (let i = 0; i < 12; i++) {
    const l = stockLook();
    for (const [k, list] of all) if ((i + k.length) % 3) l.kit[k] = list[(i * 5 + k.length) % list.length];
    l.glow = i % 2 ? glows[i % glows.length] : '';
    const n = pack(l);
    assert.ok(Number.isInteger(n) && n >= 0 && n < 2 ** packBits);
    assert.deepEqual(unpack(n), l);
  }
  const last = { kit: Object.fromEntries(all.map(([k, list]) => [k, list.at(-1)])), glow: glows.at(-1) };
  assert.deepEqual(unpack(pack(last)), last);
});

test('a tuning rim is one inch over the stock rim, at least 82 % of the wheel, and leaves a tyre', () => {
  const r = profiles.r34.wheel.fl[3];
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + ' ~ ' + b);
  close(rimSize(r, 0.84).diameter, 0.84 * 2 * r + 0.0254); // stock 84 %: one inch more
  close(rimSize(r, 0.7).diameter, 0.82 * 2 * r); // a small stock rim: the least share
  close(rimSize(r, 0).diameter, 0.82 * 2 * r + 0.0254); // nothing measured: 82 % counts as stock
  close(rimSize(r, 0.89).diameter, 0.88 * 2 * r); // never without a tyre
  for (const p of Object.values(profiles))
    for (const [, , , radius] of Object.values(p.wheel))
      for (const share of [0, 0.7, 0.8, 0.86]) {
        const s = rimSize(radius, share);
        assert.ok(s.scale > 1.08 && s.diameter >= 0.82 * 2 * radius - 1e-9 && s.diameter <= 0.88 * 2 * radius + 1e-9);
        assert.ok(s.diameter > radius * KIT_RIM, 'larger than the kit\'s own rim');
        assert.ok(s.diameter * 0.487 < radius - 0.028, 'the bore stays inside the tyre\'s shoulder');
      }
});

test('a kit wheel stands flush with its flare: just inside the outer edge, never beyond, never further in than the kit puts it', () => {
  for (const [key, p] of Object.entries(profiles))
    for (const flare of slots.flare)
      for (const name of ['fl', 'rr']) {
        const [x, , z, , w] = p.wheel[name],
          arch = p.arch[z < 0 ? 0 : 1],
          out = flushOut(flare, arch, Math.abs(x), w, 0.02),
          face = Math.abs(x) + out + w / 2,
          edge = arch - 0.003 + flares[flare][1];
        assert.ok(out >= 0.02, `${key} ${flare}: not further in than the kit`);
        if (out > 0.02) assert.ok(Math.abs(edge - FLUSH - face) < 1e-9, `${key} ${flare}: ${face} against the edge ${edge}`);
      }
  assert.equal(flushOut(undefined, 0.89, 0.709, 0.28, 0), 0);
  assert.ok(flushOut('track', 0.8901, 0.709, 0.28153) > 0.081, 'the R34 comes out of the Track flare');
});

test('the AE86 has its own places: the spoiler goes with a kit wing, apron and undertray sit at the bumper', () => {
  assert.ok(stockMask.ae86.wing.behind > 1.6 && stockMask.ae86.wing.above > 0.88);
  assert.deepEqual(nudgeOf('ae86', 'rear-club'), nudgeOf('ae86', 'rear'));
  assert.deepEqual(nudgeOf('ae86', 'rear_transition'), nudgeOf('ae86', 'diffuser-track'));
  assert.equal(nudgeOf('r34', 'rear'), null);
  assert.equal(nudgeOf('ae86', 'lip'), null);
  for (const key of [...Object.keys(stockMask)]) assert.ok(Object.hasOwn(profiles, key));
});
