import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cars } from './cars.js';
import {
  KINDS, HARMONICS, CHEAP_HARMONICS, kindOf, recipeOf, firingHz, cycleHz, harmonics, engineMix, cheapMix, limiterStutter, rpmFromSpeed,
  turboOf, stockBoost, whistle, blowOff, overrunPop, tyreMix, wind, thud, nearestFour
} from './voice.js';

const byKey = (key) => cars.find((car) => car.key === key);
const strongest = (table) => { let best = 1; for (let k = 1; k < table.real.length; k++) if (Math.hypot(table.real[k], table.imag[k]) > Math.hypot(table.real[best], table.imag[best])) best = k; return best; };

test('firing frequency: one firing per cylinder every two crank turns', () => {
  assert.equal(firingHz(6000, 4), 200);
  assert.equal(firingHz(6000, 6), 300);
  assert.equal(firingHz(900, 8), 60);
  assert.equal(cycleHz(6000), 50);
});

test('every car has a kind that fits its engine, and only the two cars of the study keep the recorded loop', () => {
  const kinds = Object.fromEntries(cars.map((car) => [car.key, kindOf(car)]));
  assert.deepEqual(kinds, {
    'ae-black': 'four', 'bmw-m3': 'v8', s13: 'four', r34: 'six', rx7: 'rotary', mx5: 'four', '180sx': 'four', p930: 'flat', sileighty: 'four', onevia: 'four', e30: 'four', nsx: 'v6', '300zx': 'v6'
  });
  assert.deepEqual(cars.filter((car) => recipeOf(car).recorded).map((car) => car.key), ['ae-black', 'bmw-m3']);
  for (const car of cars) assert.equal(recipeOf(car).fire, car.cylinders, `${car.key}: the firing harmonic is the cylinder count (a two-rotor fires like a four)`);
});

test('harmonic tables: the firing line is the strongest in both layers, no DC, nothing between the firing lines of a rotary on load', () => {
  for (const [name, kind] of Object.entries(KINDS)) {
    const recipe = { key: name, ...kind };
    for (const layer of ['on', 'off']) for (const count of [HARMONICS, CHEAP_HARMONICS]) {
      const t = harmonics(recipe, layer, count);
      assert.equal(t.real.length, count + 1);
      assert.equal(t.real[0], 0); assert.equal(t.imag[0], 0);
      assert.equal(strongest(t), kind.fire, `${name} ${layer} ${count}`);
      assert.ok([...t.real, ...t.imag].every(Number.isFinite));
    }
  }
  const rotary = harmonics({ key: 'r', ...KINDS.rotary }, 'on');
  for (let k = 1; k <= HARMONICS; k++) if (k % 4) assert.equal(Math.hypot(rotary.real[k], rotary.imag[k]), 0);
  const amp = (t, k) => Math.hypot(t.real[k], t.imag[k]);
  const v6 = harmonics(recipeOf(byKey('300zx'))), nsx = harmonics(recipeOf(byKey('nsx'))), six = harmonics(recipeOf(byKey('r34'))), flat = harmonics(recipeOf(byKey('p930'))), four = harmonics(recipeOf(byKey('s13')));
  assert.ok(amp(v6, 3) > 0.4 && amp(six, 3) < 0.1, 'the V6 has the 1.5th order, the straight six does not');
  assert.ok(amp(nsx, 3) < amp(v6, 3) / 2, 'the NSX is cleaner');
  assert.ok(amp(flat, 1) > 0.15 && amp(flat, 2) > 0.2, 'the boxer burbles on the half and first order');
  assert.ok(amp(four, 8) > amp(six, 12), 'the four is buzzier than the six');
});

test('engine mix: load opens the filter and lets the air in; everything moves smoothly with the revs', () => {
  for (const car of cars) {
    const r = recipeOf(car);
    const shut = engineMix(r, 4000, 0), open = engineMix(r, 4000, 1);
    assert.ok(open.cutoff > shut.cutoff + 1000 && open.intake > 0 && shut.intake === 0 && open.gain > shut.gain);
    assert.ok(Math.abs(open.on ** 2 + (shut.off / shut.off) ** 2 - 2) < 1e-9 && open.off === 0 && shut.on === 0);
    assert.equal(open.fireHz, firingHz(4000, car.cylinders));
    let last = engineMix(r, 900, 0.5);
    for (let rpm = 950; rpm <= 8400; rpm += 50) {
      const m = engineMix(r, rpm, 0.5);
      for (const k of ['cutoff', 'gain', 'howlDb', 'intake', 'off']) assert.ok(Math.abs(m[k] - last[k]) < 0.06 * Math.max(1, Math.abs(last[k])), `${car.key} ${k} at ${rpm}`);
      assert.ok(m.gain > 0 && m.gain <= 1.05 && m.howlHz <= 6000);
      last = m;
    }
    const c = cheapMix(r, 5000, 0.7);
    assert.ok(c.hz === cycleHz(5000) && c.cutoff > 500 && c.gain > 0 && c.gain <= 1);
  }
  assert.ok(engineMix(recipeOf(byKey('r34')), 7500, 1).howlDb > engineMix(recipeOf(byKey('r34')), 2500, 1).howlDb + 3, 'the six howls as it revs');
  assert.deepEqual(limiterStutter(false).depth, 0);
  assert.ok(limiterStutter(true).depth > 0.2 && limiterStutter(true).depth < 0.5);
});

test('revs from speed alone stay between idle and the limiter and drop at each gear', () => {
  let drops = 0, last = 0;
  for (let v = 0; v <= 70; v += 0.25) {
    const rpm = rpmFromSpeed(v);
    assert.ok(rpm >= 950 && rpm <= 8200);
    if (rpm < last - 500) drops++;
    last = rpm;
  }
  assert.equal(drops, 4);
});

test('turbo: only with a part or a factory turbo; whistle rises with the boost; the valve opens on a lift under boost', () => {
  assert.deepEqual(turboOf(recipeOf(byKey('mx5')), { turbo: 0, exhaust: 0 }), { stage: 0, stock: false, any: false });
  assert.deepEqual(turboOf(recipeOf(byKey('mx5')), { turbo: 2, exhaust: 0 }), { stage: 2, stock: false, any: true });
  assert.deepEqual(turboOf(recipeOf(byKey('r34')), { turbo: 0 }), { stage: 0, stock: true, any: true });
  assert.equal(turboOf(recipeOf(byKey('r34')), { turbo: 1 }).stock, false);
  assert.equal(whistle(0, 1).gain, 0);
  assert.ok(whistle(0.5, 1).hz > whistle(0.2, 1).hz && whistle(0.5, 1).gain > whistle(0.2, 1).gain);
  assert.ok(whistle(1, 2).hz < whistle(0.57, 1).hz, 'the big turbo sits lower');
  assert.ok(whistle(0.4, 0).gain < whistle(0.4, 1).gain, 'a factory turbo is quieter');
  let b = 0;
  for (let i = 0; i < 120; i++) b = stockBoost(b, 0.8, 1, 1 / 60);
  assert.ok(b > 0.38 && b <= 0.42);
  for (let i = 0; i < 30; i++) b = stockBoost(b, 0.8, 0, 1 / 60);
  assert.ok(b < 0.01);
  assert.equal(blowOff(0.05, true, false, false), 0);
  assert.equal(blowOff(0.6, true, true, false), 0);
  assert.ok(blowOff(0.6, true, false, false) > 0.5);
  assert.ok(blowOff(0.6, true, true, true) > 0.5);
});

test('overrun pops: only a straight pipe, a shut throttle and high revs', () => {
  assert.equal(overrunPop(0.8, 0, 1, 0.016, 0, 0.5), 0);
  assert.equal(overrunPop(0.8, 0.5, 2, 0.016, 0, 0.5), 0);
  assert.equal(overrunPop(0.3, 0, 2, 0.016, 0, 0.5), 0);
  assert.equal(overrunPop(0.8, 0, 2, 0.016, 0.9, 0.5), 0);
  const p = overrunPop(0.8, 0, 2, 0.016, 0.01, 0.5);
  assert.ok(p > 0.25 && p < 0.8);
});

test('tyres: scrub at small angles, squeal at the limit with a falling tone, howl far past it; quiet without load; wheelspin squeals at a standstill', () => {
  const four = (slipAngle, slipRatio = 0, load = 2600) => Array.from({ length: 4 }, () => ({ slipAngle, slipRatio, load }));
  const straight = tyreMix(four(0), 30), small = tyreMix(four(0.07), 30), limit = tyreMix(four(0.25), 30), big = tyreMix(four(0.9), 30);
  assert.deepEqual([straight.scrub, straight.squeal, straight.howl], [0, 0, 0]);
  assert.ok(small.scrub > 0.2 && small.squeal === 0 && small.howl === 0);
  assert.ok(limit.squeal > 0.3 && limit.scrub < small.scrub && limit.howl === 0);
  assert.ok(big.howl > 0.4 && big.squeal < limit.squeal && big.squeal > 0 && big.scrub === 0);
  assert.ok(big.squealHz < limit.squealHz - 200 && big.squealQ < limit.squealQ, 'a different tone at a large angle');
  assert.ok(tyreMix(four(0.25, 0, 500), 30).squeal < limit.squeal * 0.4, 'quieter at low load');
  assert.equal(tyreMix(four(0.25), 0).squeal, 0, 'a standing car does not squeal by angle');
  assert.ok(tyreMix(four(0, 0.6), 0).squeal > 0.2, 'but spinning wheels do');
  for (let a = 0, last = straight; a <= 1.4; a += 0.01) {
    const m = tyreMix(four(a), 25);
    for (const k of ['scrub', 'squeal', 'howl']) assert.ok(Math.abs(m[k] - last[k]) < 0.13, `${k} jumps at ${a}`);
    last = m;
  }
});

test('wind grows with the square of the speed; a hit thuds by its speed', () => {
  assert.equal(wind(0).gain, 0);
  assert.ok(Math.abs(wind(31).gain / wind(15.5).gain - 4) < 1e-9);
  assert.ok(wind(200).gain <= 0.24 && wind(50).hz > wind(10).hz);
  assert.equal(thud(1), 0);
  assert.ok(thud(2) >= 2 && thud(8) > thud(3) && thud(100) === 25);
});

test('the other cars: the nearest four in range, nearest first, quieter with distance, panned to their side', () => {
  const cars = [[0, -10], [30, 0], [-5, 0], [0, 200], [0, 60], [12, 3], [0, -40]].map(([x, z], id) => ({ id, x, z }));
  const near = nearestFour({ x: 0, z: 0, heading: 0 }, cars);
  assert.deepEqual(near.map((n) => n.car.id), [2, 0, 5, 1]);
  for (let i = 1; i < near.length; i++) assert.ok(near[i].gain < near[i - 1].gain);
  assert.ok(near.every((n) => n.gain > 0 && n.gain <= 1));
  assert.ok(near[0].pan < 0 && near[2].pan > 0 && Math.abs(near[1].pan) < 1e-9, 'left, right, ahead');
  // looking along +x (heading a quarter turn to the right): the car ahead at -z is now to the left
  const turned = nearestFour({ x: 0, z: 0, heading: Math.PI / 2 }, [{ id: 0, x: 0, z: -10 }, { id: 1, x: 0, z: 10 }]);
  assert.ok(turned.find((n) => n.car.id === 0).pan < 0 && turned.find((n) => n.car.id === 1).pan > 0);
  assert.deepEqual(nearestFour({ x: 0, z: 0 }, [{ id: 0, x: 0, z: 500 }]), []);
  assert.equal(nearestFour({ x: 0, z: 0 }, cars, 2).length, 2);
});
