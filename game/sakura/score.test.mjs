// The score of the pass is the module score.js. These tests prove that it gives the numbers the page gave while the formula stood inline in
// race.js, and they keep tests/vectors/pass-score.json, which the server's C# test (PassScoreTests) reads too.
// To write the vector file again (new cases, or a new recording after the cars changed): node game/sakura/score.test.mjs --write
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { dynamics } from './dynamics.js';
import { newScore, scoreStep, chainEnded, drifting, GRACE, MAX_COMBO } from './score.js';

const FILE = new URL('../../tests/vectors/pass-score.json', import.meta.url);
const PAGE_DT = 1 / 180; // race.js steps the cars 180 times a second
const POSE_DT = 1 / 15; // the server sees a pose 15 times a second

/**
 * The formula as it stood inline in raceStep() of race.js before score.js existed, copied unchanged (only `driver.` is gone from the names);
 * the reset on a hit is the callback race.js hands to dynamics(). Never tidy this up: it is the measure for "the same number as before".
 * A step is [slip, v, forward, impact, skidding, hit]; the answer is the state after every step.
 */
function oldInline(steps, dt) {
  const { abs, min, max } = Math;
  let score = 0, chain = 0, grace = 0, combo = 1;
  const out = [];
  for (const [slip, v, forward, impact, skidding, hit] of steps) {
    if (hit) {
      combo = 1;
      chain = grace = 0;
    }
    let drifting = abs(slip) > 0.188 && abs(slip) < 1.36 && v > 7 && forward > 3 && impact <= 0 && skidding > 2.3;
    if (drifting) {
      chain += dt * abs(slip);
      grace = 1.36;
      combo = min(5, 1 + chain * 0.94);
      score += dt * v * abs(slip) * combo * 27;
    } else {
      grace = max(0, grace - dt);
      if (grace === 0) {
        chain = 0;
        combo = 1;
      }
    }
    out.push({ score, chain, combo, grace });
  }
  return out;
}

/** The same steps through the module, the way race.js uses it. */
function viaModule(steps, dt) {
  let st = newScore();
  return steps.map(([slip, v, forward, impact, skidding, hit]) => {
    if (hit) st = chainEnded(st);
    return (st = scoreStep(st, { slip, v, forward, impact, skidding }, dt));
  });
}

/**
 * Drives the player's car of the pass with the real dynamics and gives every physics step as the formula saw it in raceStep(): after the
 * contacts, with a 1 where the hit callback fired. 'line' follows the road like the other cars do (clean slides), 'flat' keeps the throttle
 * down and pulls the handbrake every four seconds (slides, spins and barrier hits).
 */
function drive(mode, seconds) {
  let hit = 0;
  const { driver, place, integrate, pilot, contacts } = dynamics({ model: 1, assist: true, automatic: true }, [], () => (hit = 1));
  place(driver, 23, 0, 0);
  driver.i = 0;
  driver.lane = 0;
  const steps = [];
  for (let i = 0, t = 0; i < seconds * 180; i++, t += PAGE_DT) {
    const c = pilot(driver, PAGE_DT);
    if (mode === 'flat') Object.assign(c, { gas: 1, brake: 0, hand: t % 4 < 0.5 && driver.v > 12 ? 1 : 0 });
    hit = 0;
    integrate(driver, c, PAGE_DT);
    contacts();
    steps.push([driver.slip, driver.v, driver.forward, driver.impact, driver.skidding, hit]);
  }
  return steps;
}

const same = (a, b, what) => a.forEach((x, i) => assert.deepEqual(x, b[i], `${what}, step ${i}`));

test('a driven minute of the pass gives the same score as the old inline formula at every step, to the last bit', () => {
  for (const mode of ['line', 'flat']) {
    const steps = drive(mode, 60);
    const before = oldInline(steps, PAGE_DT), now = viaModule(steps, PAGE_DT);
    same(now, before, mode);
    assert.equal(Math.round(now.at(-1).score), Math.round(before.at(-1).score));
    // the run is worth something as a proof: the car really drifted and scored
    assert.ok(steps.filter(([slip, v, forward, impact, skidding]) => drifting({ slip, v, forward, impact, skidding })).length > 500, mode);
    assert.ok(now.at(-1).score > 1000, mode);
  }
});

test('200 000 made-up steps around every threshold give the same numbers too', () => {
  let seed = 20;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const steps = [];
  let slip = 0, v = 20;
  for (let i = 0; i < 200000; i++) {
    slip = Math.max(-1.6, Math.min(1.6, slip + (rnd() - 0.5) * 0.05));
    v = Math.max(0, Math.min(45, v + (rnd() - 0.5) * 0.6));
    const hit = rnd() < 0.0005 ? 1 : 0;
    steps.push([rnd() < 0.01 ? 0 : slip, v, v * Math.cos(slip) - (rnd() < 0.02 ? 30 : 0), rnd() < 0.01 ? 0.5 : 0, rnd() * 6, hit]);
  }
  for (const dt of [PAGE_DT, POSE_DT]) same(viaModule(steps, dt), oldInline(steps, dt), 'dt ' + dt);
});

if (process.argv.includes('--write')) {
  writeFileSync(FILE, JSON.stringify(build()) + '\n');
  console.log('wrote', FILE.pathname);
}
const vectors = JSON.parse(readFileSync(FILE, 'utf8'));

test('the shared vectors (the server\'s C# test reads the same file): old formula, module and file agree', () => {
  assert.ok(Object.keys(vectors.cases).length >= 6);
  for (const [name, c] of Object.entries(vectors.cases)) {
    const before = oldInline(c.steps, c.dt), now = viaModule(c.steps, c.dt);
    same(now, before, name);
    for (const t of c.trace) assert.deepEqual(now[t.step], { score: t.score, chain: t.chain, combo: t.combo, grace: t.grace }, `${name}, step ${t.step}`);
    assert.equal(now.at(-1).score, c.score, name);
  }
});

test('the recorded stretch in the vectors holds a slide and a barrier hit', () => {
  const c = Object.entries(vectors.cases).find(([name]) => name.includes('recorded'))[1];
  const now = viaModule(c.steps, c.dt), at = c.steps.findIndex((s) => s[5]);
  assert.ok(at > 0 && now[at - 1].chain > 0 && now[at - 1].combo > 1, 'the car was in a chain');
  assert.deepEqual(now[at], { score: now[at - 1].score, chain: 0, combo: 1, grace: 0 });
  assert.ok(c.score > 0);
});

test('a hit ends the chain at once and keeps the score', () => {
  const slide = Array.from({ length: 45 }, () => [0.5, 22, 19.3, 0, 4, 0]);
  const now = viaModule([...slide, [0.5, 22, 19.3, 0.81, 4, 1], [0.5, 22, 19.3, 0, 4, 0]], POSE_DT);
  assert.ok(now[44].chain > 1.4 && now[44].combo > 2.3 && now[44].grace === GRACE);
  assert.deepEqual(now[45], { score: now[44].score, chain: 0, combo: 1, grace: 0 });
  assert.ok(now[46].combo < 1.1 && now[46].score > now[45].score, 'the next slide starts a new chain');
  assert.deepEqual(chainEnded({ score: 7, chain: 3, combo: 3.82, grace: 1 }), { score: 7, chain: 0, combo: 1, grace: 0 });
});

test('the chain lives 1.36 s without a drift, the combo stops at 5, and each condition alone stops the scoring', () => {
  const D = [0.9, 24, 14.9, 0, 4, 0], straight = [0.02, 24, 24, 0, 4, 0];
  const rep = (n, s) => Array.from({ length: n }, () => s);
  const long = viaModule(rep(100, D), POSE_DT).at(-1);
  assert.equal(long.combo, MAX_COMBO);
  const kept = viaModule([...rep(30, D), ...rep(20, straight)], POSE_DT).at(-1), ended = viaModule([...rep(30, D), ...rep(21, straight)], POSE_DT).at(-1);
  assert.ok(kept.chain > 0 && kept.combo > 1 && kept.grace > 0);
  assert.deepEqual(ended, { score: ended.score, chain: 0, combo: 1, grace: 0 });
  const car = { slip: 0.6, v: 25, forward: 20.6, impact: 0, skidding: 4 };
  assert.ok(drifting(car) && drifting({ ...car, slip: -0.6 }));
  for (const off of [{ slip: 0.188 }, { slip: 1.36 }, { slip: -1.4 }, { v: 7 }, { forward: 3 }, { forward: -20 }, { impact: 0.01 }, { skidding: 2.3 }])
    assert.equal(drifting({ ...car, ...off }), false, JSON.stringify(off));
});

// ---- writing the vector file ----
function build() {
  const rep = (n, s) => Array.from({ length: n }, () => s);
  const r5 = (x) => +x.toFixed(5);
  const D = (slip, v, o = {}) => [slip, v, o.forward ?? r5(v * Math.cos(slip)), o.impact ?? 0, o.skidding ?? 4, o.hit ?? 0];
  const flat = drive('flat', 60);
  // the recorded stretch: from 3 s before the first barrier hit that ends a chain to 1 s after it
  const chains = viaModule(flat, PAGE_DT), at = flat.findIndex((s, i) => s[5] && i > 540 && chains[i - 1].combo > 1.2);
  if (at < 0) throw new Error('the flat-out run has no hit inside a chain: choose another run for the recording');
  const cases = {
    'a clean slide lifts the combo to its top of 5': [POSE_DT, [...rep(15, D(0.02, 25)), ...rep(100, D(0.9, 24)), ...rep(30, D(0.02, 25))]],
    'two slides linked within 1.36 s are one chain': [POSE_DT, [...rep(30, D(0.5, 20)), ...rep(18, D(0.05, 20)), ...rep(30, D(-0.5, 20)), ...rep(30, D(0, 20))]],
    'a pause longer than 1.36 s ends the chain': [POSE_DT, [...rep(30, D(0.5, 20)), ...rep(22, D(0.05, 20)), ...rep(30, D(-0.5, 20)), ...rep(30, D(0, 20))]],
    'a hit ends the chain at once': [
      POSE_DT,
      [...rep(45, D(0.5, 22)), ...Array.from({ length: 13 }, (_, i) => D(0.5, 22, { impact: r5(0.81 - i * POSE_DT), hit: i ? 0 : 1 })), ...rep(30, D(0.5, 22)), ...rep(25, D(0, 22))]
    ],
    'each condition alone stops the scoring': [
      POSE_DT,
      [
        ...rep(20, D(0.6, 25)),
        ...[{ slip: 0.18 }, { slip: 0.188 }, { slip: 1.36 }, { slip: -1.4 }, { v: 6.9 }, { v: 7 }, { forward: 2.9 }, { forward: 3 }, { forward: -20 }, { impact: 0.3 }, { skidding: 2.2 }, { skidding: 2.3 }].flatMap((o) => [
          ...rep(6, D(o.slip ?? 0.6, o.v ?? 25, o)),
          ...rep(6, D(0.6, 25))
        ])
      ]
    ],
    'the page\'s rhythm of 180 steps a second': [PAGE_DT, [...rep(60, D(0.03, 30)), ...rep(400, D(-0.7, 27)), ...rep(260, D(0.03, 30))]],
    'a stretch of the pass recorded from the page\'s dynamics, with a barrier hit (inputs rounded to 5 places)': [PAGE_DT, flat.slice(at - 540, at + 180).map((s) => s.map(r5))]
  };
  const out = { about: 'The score of the Sakura pass: read by game/sakura/score.test.mjs and tests/Drift.Tests/PassScoreTests.cs. Written by node game/sakura/score.test.mjs --write', fields: ['slip', 'v', 'forward', 'impact', 'skidding', 'hit'], cases: {} };
  for (const [name, [dt, steps]] of Object.entries(cases)) {
    const run = oldInline(steps, dt);
    out.cases[name] = { dt, steps, trace: run.map((st, step) => ({ step, ...st })).filter((t) => t.step % 10 === 9 || t.step === steps.length - 1), score: run.at(-1).score };
  }
  return out;
}
