import { test } from 'node:test';
import assert from 'node:assert/strict';
import { catalogue } from '../data/parts.js';
import { apply, summary, sliders, fit, adjusted, migrate, clean, stockBuild, fitted } from './build.js';
import { garage } from './cars.js';
import { dynamics } from './dynamics.js';

const cars = garage(true),
  ae = cars[0],
  slots = catalogue.flatMap((c) => c.slots);
const built = (parts, tune = {}) => ({ v: 2, parts, tune });

test('the catalogue: every category has slots, every slot starts with its stock part, every part has a name and a line in both languages', () => {
  assert.deepEqual(
    catalogue.map((c) => c.id),
    ['engine', 'boost', 'exhaust', 'drivetrain', 'suspension', 'steering', 'brakes', 'tyres', 'wheels', 'weight', 'body', 'lights']
  );
  const ids = new Set();
  for (const slot of slots) {
    assert.ok(!ids.has(slot.id), slot.id);
    ids.add(slot.id);
    assert.equal(slot.parts[0].id, 'stock');
    assert.ok(!slot.parts[0].mul && !slot.parts[0].add && !slot.parts[0].set && !slot.parts[0].tune && !slot.parts[0].look, 'a stock part changes nothing: ' + slot.id);
    assert.ok(slot.parts.length >= 2);
    for (const part of slot.parts) for (const text of [part.name, part.text]) assert.ok(text.de && text.en, slot.id + '/' + part.id);
  }
});

test('a stock build changes nothing: the figures are the car table’s and the numbers the physics always used', () => {
  for (const car of cars) {
    const f = apply(car, stockBuild());
    assert.deepEqual(
      [f.mass, f.front, f.power, f.peak, f.final, f.fly],
      [car.mass, car.front, car.power, car.peak, car.final, car.fly ?? (0.195 * car.mass) / 1100]
    );
    const { mass, front, power, peak, final, fly, ...rest } = f;
    assert.deepEqual(rest, {
      clutch: 1.5, grip: 1, gripFront: 1.015, gripRear: 1, sideFront: 1, sideRear: 1, alongFront: 1, alongRear: 1,
      camberFront: 0, camberRear: 0, toe: 0, drop: 0, spring: 184, damper: 17.6, pressure: 3.02, spacer: 0, wide: false,
      lock: 38, rack: 3.85, quick: 14, fast: 0.37, ackermann: 1, wheel: 12, brakeFront: 0.395, brakeRear: 0.236, fade: 485,
      hand: 0.68, handRate: 22, diff: { power: 29, coast: 29, cap: 365 }, turbo: 0, boost: 0, spool: 0.52, lag: 6, pipe: 0
    });
    assert.deepEqual(sliders(car, stockBuild()), [], 'a stock car has no slider');
    const s = summary(car);
    assert.deepEqual([s.kw, s.nm, s.kg, s.lock], [car.power, car.peak, car.mass, 38]);
    assert.ok(Math.abs(s.ps - car.power * 1.36) < 1 && Math.abs(s.ratio - (car.power / car.mass) * 1000) < 1e-9);
  }
});

test('each part moves the right figure in the right direction', () => {
  const stock = apply(ae),
    f = (parts, tune) => apply(ae, built(parts, tune));
  // engine
  for (const id of ['filter', 'coldair']) assert.ok(f({ intake: id }).power > stock.power && f({ intake: id }).peak > stock.peak);
  assert.ok(f({ cams: 'race' }).power > f({ cams: 'road' }).power && f({ cams: 'race' }).peak < f({ cams: 'road' }).peak && f({ cams: 'road' }).peak < stock.peak);
  assert.ok(f({ ecu: 's3' }).power > f({ ecu: 's2' }).power && f({ ecu: 's2' }).power > f({ ecu: 's1' }).power && f({ ecu: 's1' }).power > stock.power);
  // forced induction, exhaust
  assert.deepEqual([f({ turbo: 'small' }).turbo, f({ turbo: 'small' }).boost, f({ turbo: 'big' }).turbo, f({ turbo: 'big' }).boost], [1, 0.57, 2, 1.08]);
  assert.ok(f({ turbo: 'big' }).spool > f({ turbo: 'small' }).spool && f({ turbo: 'big' }).lag < f({ turbo: 'small' }).lag, 'the big turbo comes later and slower');
  assert.deepEqual([f({ exhaust: 'catback' }).pipe, f({ exhaust: 'straight' }).pipe], [1, 2]);
  const s = (parts, tune) => summary(ae, built(parts, tune));
  assert.ok(s({ exhaust: 'straight' }).kw > s({ exhaust: 'catback' }).kw && s({ exhaust: 'catback' }).kw > s({}).kw);
  assert.ok(s({ turbo: 'big' }).nm > s({ turbo: 'small' }).nm && s({ turbo: 'small' }).nm > s({}).nm);
  // drivetrain
  assert.ok(f({ clutch: 'twin' }).clutch > f({ clutch: 'sport' }).clutch && f({ clutch: 'sport' }).clutch > stock.clutch);
  assert.ok(f({ clutch: 'twin' }).fly < f({ clutch: 'sport' }).fly && f({ clutch: 'sport' }).fly < stock.fly);
  assert.ok(s({ clutch: 'twin' }).holds > s({ turbo: 'big', ecu: 's3' }).nm, 'the race clutch holds a big turbo');
  assert.ok(f({ final: 'short' }).final > stock.final);
  assert.equal(f({ final: 'quick' }).final, stock.final);
  assert.deepEqual(f({ diff: 'open' }).diff, { power: 0, coast: 0, cap: 0 });
  const lsd15 = f({ diff: 'lsd15' }).diff,
    lsd2 = f({ diff: 'lsd2' }).diff,
    welded = f({ diff: 'welded' }).diff;
  assert.ok(lsd15.power > stock.diff.power && lsd15.coast < lsd15.power && lsd15.coast > stock.diff.coast, 'a 1.5-way locks less on overrun');
  assert.ok(lsd2.power === lsd2.coast && lsd2.power === lsd15.power && welded.power > lsd2.power && welded.cap > lsd2.cap);
  // suspension, steering
  const springs = f({ suspension: 'springs' }),
    coil = f({ suspension: 'coilovers' });
  assert.ok(springs.drop === 25 && springs.spring > stock.spring && coil.drop === 40 && coil.spring > springs.spring);
  assert.ok(coil.sideFront > 1 && coil.alongFront < 1 && coil.camberFront < 0, 'coilovers come with camber');
  const a1 = f({ steering: 'angle1' }),
    a2 = f({ steering: 'angle2' });
  assert.ok(a1.lock > stock.lock && a2.lock > a1.lock && a2.rack > a1.rack && a1.rack > stock.rack && a2.ackermann < a1.ackermann && a1.ackermann < 1);
  // brakes
  const pads = f({ brakes: 'pads' }),
    kit = f({ brakes: 'kit' });
  assert.ok(pads.brakeFront > stock.brakeFront && pads.fade > stock.fade && kit.brakeFront + kit.brakeRear > pads.brakeFront + pads.brakeRear && kit.fade > pads.fade);
  assert.ok(f({ handbrake: 'hydro' }).hand > stock.hand && f({ handbrake: 'hydro' }).handRate > stock.handRate);
  // tyres, wheels, weight, body
  assert.ok(f({ compound: 'semi' }).grip > f({ compound: 'sport' }).grip && f({ compound: 'sport' }).grip > 1);
  assert.ok(f({ width: 'rear' }).gripRear > 1 && f({ width: 'rear' }).gripFront === 1.015 && f({ width: 'all' }).gripFront > 1.015);
  assert.ok(s({ compound: 'semi', width: 'all' }).grip > s({}).grip);
  assert.deepEqual([f({ spacers: 's10' }).spacer, f({ spacers: 's20' }).spacer], [0.01, 0.02]);
  const strip = f({ weight: 'strip2' });
  assert.ok(strip.mass === ae.mass - 110 && f({ weight: 'strip1' }).mass === ae.mass - 45 && strip.front > ae.front);
  assert.ok(strip.spring > stock.spring && strip.brakeFront > stock.brakeFront, 'the same springs and brakes act more strongly on a lighter car');
  assert.ok(s({ weight: 'strip2' }).ratio > s({}).ratio && s({ weight: 'strip2' }).kw === s({}).kw);
  const wide = f({ body: 'wide' });
  assert.ok(wide.wide === true && wide.spacer === 0.075 && Math.abs(f({ body: 'wide', spacers: 's20' }).spacer - 0.095) < 1e-12);
});

test('every part of the catalogue gives finite figures on every car', () => {
  for (const car of cars)
    for (const slot of slots)
      for (const part of slot.parts) {
        const f = apply(car, built({ [slot.id]: part.id }));
        for (const [key, value] of Object.entries({ ...f, ...f.diff, diff: 0 })) assert.ok(typeof value === 'boolean' || Number.isFinite(value), `${car.key} ${slot.id}/${part.id}: ${key}`);
      }
});

test('fine tuning: a slider exists only with its part, moves its figure, and is ignored without the part', () => {
  const ids = (parts) => sliders(ae, built(parts)).map((s) => s.id);
  assert.deepEqual(ids({ suspension: 'coilovers' }), ['height', 'spring', 'damping', 'camberF', 'camberR', 'toe']);
  assert.deepEqual(ids({ suspension: 'springs' }), []);
  assert.deepEqual(ids({ turbo: 'big' }), [], 'boost is fixed without a controller');
  assert.deepEqual(ids({ turbo: 'big', boostctl: 'ebc' }), ['boost']);
  assert.deepEqual(ids({ diff: 'lsd15' }), ['lsd']);
  assert.deepEqual(ids({ diff: 'welded' }), []);
  assert.deepEqual(ids({ final: 'quick' }), ['ratio']);
  assert.deepEqual(ids({ steering: 'angle1' }), ['lock']);
  assert.deepEqual(ids({ compound: 'sport' }), ['pressure']);
  assert.deepEqual(ids({ brakes: 'kit' }), ['bias']);
  assert.deepEqual(ids({ brakes: 'pads' }), []);

  const tune = { height: -60, spring: 90, damping: 14, camberF: -3, camberR: -4.5, toe: -0.3, boost: 1.3, lsd: 100, ratio: 4.9, lock: 66, pressure: 1.6, bias: 70 };
  const all = { suspension: 'coilovers', turbo: 'big', boostctl: 'ebc', diff: 'lsd2', final: 'quick', steering: 'angle2', compound: 'semi', brakes: 'kit' };
  const base = apply(ae, built(all)),
    f = apply(ae, built(all, tune));
  assert.ok(f.drop === 60 && f.spring > base.spring && f.damper > base.damper);
  assert.ok(f.camberFront < base.camberFront && f.sideRear < base.sideRear && f.alongRear < base.alongRear, 'too much rear camber costs grip both ways');
  assert.ok(f.toe < 0 && f.boost === 1.3 && f.diff.power > base.diff.power && f.diff.coast === f.diff.power);
  assert.ok(f.final === 4.9 && f.lock === 66 && f.pressure < base.pressure && f.grip > base.grip);
  assert.ok(f.brakeFront > base.brakeFront && f.brakeRear < base.brakeRear);
  assert.ok(Math.abs(f.brakeFront + f.brakeRear - (base.brakeFront + base.brakeRear)) < 1e-12, 'bias moves the force, it does not add any');
  assert.ok(Math.abs(f.brakeFront / (f.brakeFront + f.brakeRear) - 0.7) < 1e-12);
  // the 1.5-way locks half as much on overrun
  const half = apply(ae, built({ ...all, diff: 'lsd15' }, tune)).diff;
  assert.ok(half.power === f.diff.power && half.coast < half.power);
  // the same slider values on a car without the parts: stock figures
  assert.deepEqual(apply(ae, built({}, tune)), apply(ae));
  assert.deepEqual(apply(ae, built({ turbo: 'big' }, tune)), apply(ae, built({ turbo: 'big' })));
  // out of range and off the step
  const odd = sliders(ae, built({ steering: 'angle2', compound: 'sport' }, { lock: 99, pressure: 1.93 }));
  assert.deepEqual(odd.map((s) => s.value), [68, 1.95]);
  // where a stock car stands on the track, and which part's slot brought the slider
  const coil = sliders(ae, built({ suspension: 'coilovers', turbo: 'big', boostctl: 'ebc' }));
  assert.deepEqual(coil.map((s) => [s.id, s.from, s.slot, s.stock]), [
    ['boost', 'turbo', 'boostctl', 1.08], ['height', 'suspension', 'suspension', 0], ['spring', 'suspension', 'suspension', coil[2].min],
    ['damping', 'suspension', 'suspension', 8], ['camberF', 'suspension', 'suspension', 0], ['camberR', 'suspension', 'suspension', 0], ['toe', 'suspension', 'suspension', 0]
  ]);
  assert.equal(sliders(ae, built({ steering: 'angle2' }))[0].stock, undefined, 'a stock car has no 60° of lock');
  // the boost range belongs to the turbo
  assert.deepEqual(sliders(ae, built({ turbo: 'small', boostctl: 'ebc' }, { boost: 1.3 })).map((s) => [s.slot, s.min, s.max, s.value]), [['boostctl', 0.3, 0.8, 0.8]]);
});

test('the spring slider is in N/mm for this car and starts above the stock rate; the final drive starts at the car’s own', () => {
  for (const car of cars) {
    const [, spring] = sliders(car, built({ suspension: 'coilovers' }));
    const rate = (184 * car.mass * car.front) / 2000;
    assert.ok(spring.unit === 'N/mm' && spring.min === Math.round(rate) && spring.start > spring.min && spring.max > spring.start);
    assert.ok(Math.abs(apply(car, built({ suspension: 'coilovers' }, { spring: spring.min })).spring - 184) < 2);
    const [ratio] = sliders(car, built({ final: 'quick' }));
    assert.ok(ratio.value === car.final && ratio.min <= car.final && ratio.max >= car.final);
  }
});

test('fitting: a part goes into its slot, stock takes it out, a boost controller leaves with its turbo, slider values are kept', () => {
  let b = fit(stockBuild(), 'turbo', 'big');
  b = fit(b, 'boostctl', 'ebc');
  b = adjusted(b, 'boost', 1.2);
  assert.deepEqual(b, { v: 2, parts: { turbo: 'big', boostctl: 'ebc' }, tune: { boost: 1.2 } });
  assert.equal(apply(ae, b).boost, 1.2);
  b = fit(b, 'turbo', 'stock');
  assert.deepEqual(b.parts, {});
  assert.deepEqual(apply(ae, b), apply(ae));
  assert.deepEqual(fit(stockBuild(), 'boostctl', 'ebc').parts, {}, 'no controller without a turbo');
  assert.equal(fitted(b, slots.find((s) => s.id === 'turbo')).id, 'stock');
});

test('an old setup migrates: the drift kit, the body, the exhaust, the turbo and the lowering come back as parts with the same figures', () => {
  assert.deepEqual(migrate({ drift: false, wide: false, drop: 0, pipe: 0, turbo: 0 }, ae), stockBuild());
  const old = { drift: true, wide: true, drop: 40, pipe: 2, turbo: 1 };
  const b = clean(old, ae);
  assert.deepEqual(b.parts, { steering: 'angle2', body: 'wide', exhaust: 'straight', turbo: 'small', suspension: 'coilovers' });
  const f = apply(ae, b);
  // what the old physics read from these five values
  assert.deepEqual([f.lock, f.rack, f.quick, f.fast, f.ackermann, f.wheel], [60, 6.55, 22, 0.53, 0.28, 8]);
  assert.deepEqual([f.wide, f.spacer, f.pipe, f.turbo, f.boost, f.spool, f.lag, f.drop], [true, 0.075, 2, 1, 0.57, 0.36, 6, 40]);
  assert.ok(Math.abs(f.spring - (184 + 1.6 * 40)) / 248 < 0.012, 'spring rate to the slider step: ' + f.spring);
  assert.ok(Math.abs(f.damper - (17.6 + 0.054 * 40)) / 19.76 < 0.03, 'damping to the click: ' + f.damper);
  assert.deepEqual([f.sideFront, f.alongRear, f.toe, f.mass, f.power, f.grip], [1, 1, 0, ae.mass, ae.power, 1]);
  for (const car of cars)
    for (const drop of [5, 25, 65]) {
      const g = apply(car, migrate({ drop }, car));
      assert.ok(g.drop === drop && Math.abs(g.spring - (184 + 1.6 * drop)) < 3.5 && Math.abs(g.damper - (17.6 + 0.054 * drop)) < 0.5, car.key + ' ' + drop);
    }
  // a migrated build is a build: cleaning it again changes nothing
  assert.deepEqual(clean(b, ae), b);
});

test('whatever was stored becomes a valid build', () => {
  for (const raw of [null, 7, 'x', [], {}]) assert.deepEqual(clean(raw, ae), stockBuild());
  assert.deepEqual(clean({ v: 2, parts: { turbo: 'huge', ecu: 's2', nothing: 'x', intake: 'stock' }, tune: { lock: 'wide', boost: 1, x: 3 } }, ae), {
    v: 2,
    parts: { ecu: 's2' },
    tune: { boost: 1 }
  });
  assert.deepEqual(clean({ drift: 'yes', drop: 900, pipe: 9, turbo: -1 }, ae).parts, { exhaust: 'straight', suspension: 'coilovers' });
});

test('in the physics: the stat bars’ grip is the chassis grip, and a build reaches the car that drives', () => {
  const session = { model: 0, assist: true, automatic: true };
  const { driver, place, retune, integrate } = dynamics(session, [], () => {});
  for (let id = 0; id < cars.length && id < 4; id++) {
    session.model = id;
    place(driver, 23, 1.35, 0);
    // (the garage of this run may leave cars out; compare with the row the physics used)
    const row = cars.find((car) => car.mass === driver.cfg.mass && car.power * 1000 === driver.cfg.power);
    assert.ok(row && Math.abs(summary(row).grip - driver.cfg.grip * 1.0075) < 1e-9);
  }
  session.model = 0;
  place(driver, 23, 1.35, 0);
  const stock = { ...driver.cfg },
    rpm = (driver.motor.rpm = 5000);
  retune(driver, apply(ae, built({ weight: 'strip2', compound: 'semi', ecu: 's3', final: 'short', body: 'wide', clutch: 'twin' })));
  const c = driver.cfg;
  assert.ok(c.mass === stock.mass - 110 && c.inertia < stock.inertia && c.grip > stock.grip && c.power > stock.power && c.spacer === 0.075 && c.half > stock.half);
  assert.ok(driver.motor.spec.final > ae.final && driver.motor.spec.peak > ae.peak && driver.motor.spec.fly < 0.195);
  assert.equal(driver.motor.rpm, rpm, 'the engine keeps running while a part is fitted');
  assert.ok(Math.abs(driver.rubber[1].b - (c.track / 2 + 0.075)) < 1e-12);
  for (let i = 0; i < 200; i++) integrate(driver, { steer: 0.4, gas: 1, brake: 0, hand: 0 }, 1 / 180);
  assert.ok(Number.isFinite(driver.v) && driver.v > 0.5);
});

test('in the physics: more steering lock turns the front wheels further, toe points them inwards, a welded axle turns as one', () => {
  const session = { model: 0, assist: false, automatic: true };
  const { driver, place, retune, integrate } = dynamics(session, [], () => {});
  const run = (parts, tune, input, steps = 240) => {
    place(driver, 23, 0, 8);
    retune(driver, apply(ae, built(parts, tune)));
    for (let i = 0; i < steps; i++) integrate(driver, input, 1 / 180);
    return driver;
  };
  const turn = { steer: 1, gas: 0.2, brake: 0, hand: 0 };
  const stock = Math.abs(run({}, {}, turn).rubber[0].angle),
    kit = Math.abs(run({ steering: 'angle2' }, { lock: 68 }, turn).rubber[0].angle);
  assert.ok(kit > stock * 1.2, `${kit} > ${stock}`);
  const straight = { steer: 0, gas: 0.3, brake: 0, hand: 0 };
  const toed = run({ suspension: 'coilovers' }, { toe: 0.5 }, straight, 30).rubber;
  assert.ok(toed[0].angle > 0.008 && toed[1].angle < -0.008, 'left wheel points right, right wheel left');
  const spin = (parts) => {
    const r = run(parts, {}, { steer: 1, gas: 1, brake: 0, hand: 0 }, 400).rubber;
    return Math.abs(r[2].omega - r[3].omega);
  };
  assert.ok(spin({ diff: 'welded' }) < spin({ diff: 'open' }), 'a welded axle lets the rear wheels differ less than an open one');
});
