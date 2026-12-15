import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cars } from '../../sim/cars.js';
import { recipeOf, engineMix, cheapMix, limiterStutter, tyreMix, wind, whistle } from './voice.js';
import { Rig, OTHERS } from './voicegraph.js';
import { horn } from './exhaust.js';

/** A fake AudioContext that counts every node made, every connection alive, and every source running. */
function fakeAudio() {
  const stat = { made: 0, waves: 0, running: 0, nodes: [] };
  const ctx = { currentTime: 0, sampleRate: 8000, destination: { name: 'out' } };
  const param = (v = 0) => ({ value: v, events: 0, setTargetAtTime(x, t, c) { assert.ok(Number.isFinite(x) && Number.isFinite(t) && c > 0, 'a finite target'); this.value = x; this.events++; }, linearRampToValueAtTime(x) { this.value = x; }, exponentialRampToValueAtTime(x) { this.value = x; }, cancelScheduledValues() {} });
  const node = (kind, more = {}) => {
    const n = { kind, to: new Set(), connect(d) { this.to.add(d); return d; }, disconnect() { this.to.clear(); this.off = true; }, ...more };
    stat.made++; stat.nodes.push(n);
    return n;
  };
  const source = (kind, more) => node(kind, { started: false, stopped: false, start() { assert.equal(this.started, false); this.started = true; stat.running++; }, stop(when) { if (when > ctx.currentTime) return; if (this.started && !this.stopped) { this.stopped = true; stat.running--; this.onended?.(); } }, ...more });
  Object.assign(ctx, {
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('filter', { type: '', frequency: param(), Q: param(), gain: param() }),
    createOscillator: () => source('osc', { type: '', frequency: param(), setPeriodicWave(w) { assert.ok(w.wave); this.wave = w; } }),
    createBufferSource: () => source('src', { buffer: null, loop: false }),
    createWaveShaper: () => node('shaper', {}),
    createStereoPanner: () => node('pan', { pan: param() }),
    createPeriodicWave: (real, imag) => { assert.equal(real.length, imag.length); stat.waves++; return { wave: true, real, imag }; }
  });
  const connected = () => stat.nodes.filter((n) => n.to.size).length;
  return { ctx, stat, connected };
}
const recipes = cars.map(recipeOf);
const frame = (rig, i, model = i % cars.length) => {
  const r = recipes[model];
  rig.setCar(r);
  rig.setEngine(engineMix(r, 1000 + (i * 137) % 7000, (i % 5) / 4), 1, limiterStutter(i % 7 === 0), 1);
  rig.setColour({ low: 5, midHz: 215, mid: 0.5, drive: 1.3, top: 1850, out: 0.7 });
  rig.setTurbo(i % 3 ? whistle(0.4, 1) : null);
  rig.setRoad(tyreMix(Array.from({ length: 4 }, () => ({ slipAngle: (i % 9) / 10, slipRatio: 0.1, load: 2500 })), 20), wind(20));
};

test('the whole graph is made once: switching cars, frames and other cars coming and going make no node', () => {
  const { ctx, stat, connected } = fakeAudio(), out = ctx.createGain();
  const rig = new Rig(ctx, out, {});
  const made = stat.made, live = rig.live, wired = connected(), running = stat.running;
  assert.equal(live, made - 1, 'every node of the rig is counted (all but the output of the test)');
  assert.equal(rig.fixed, live);
  // every way through the graph ends at the output: from each source, following the connections (a param counts as an end)
  const reaches = (n, seen = new Set()) => n === out || (!seen.has(n) && (seen.add(n), [...(n.to ?? [])].some((d) => reaches(d, seen))));
  for (const key of ['on', 'off']) assert.ok(reaches(rig.engine[key]), `the engine's ${key} layer reaches the output`);
  assert.ok(reaches(rig.air) && reaches(rig.turbo.tone) && rig.others.every((v) => reaches(v.osc)));
  for (let i = 0; i < 600; i++) {
    ctx.currentTime += 1 / 60;
    frame(rig, i, Math.floor(i / 4) % cars.length);
    rig.setOthers(Array.from({ length: (i % 6) }, (_, k) => ({ id: (i >> 3) + k, recipe: recipes[(i + k) % cars.length], mix: cheapMix(recipes[k], 3000, 0.5), gain: 0.5, pan: 0 })).slice(0, OTHERS));
    assert.ok(rig.heard <= OTHERS);
  }
  assert.equal(stat.made, made, 'no node was created after the constructor');
  assert.equal(rig.live, live);
  assert.equal(connected(), wired);
  assert.equal(stat.running, running);
  assert.ok(stat.waves <= cars.length * 3, 'one wave per car and layer, kept');
});

test('a blow-off makes three nodes and takes them apart when it has ended', () => {
  const { ctx, stat, connected } = fakeAudio(), rig = new Rig(ctx, ctx.createGain(), {});
  const made = stat.made, wired = connected(), running = stat.running;
  rig.blowOff(0);
  assert.equal(stat.made, made);
  for (let i = 0; i < 50; i++) rig.blowOff(0.7, i % 2 === 0);
  assert.equal(stat.made, made + 150);
  assert.equal(rig.live, rig.fixed + 150);
  for (const n of stat.nodes) if (n.kind === 'src' && !n.loop && n.started) n.stop(); // they end
  assert.equal(rig.live, rig.fixed);
  assert.equal(connected(), wired);
  assert.equal(stat.running, running);
});

test('dispose stops every source and disconnects every node', () => {
  const { ctx, stat, connected } = fakeAudio(), rig = new Rig(ctx, ctx.createGain(), {});
  for (let i = 0; i < 30; i++) { ctx.currentTime += 0.02; frame(rig, i); }
  rig.blowOff(1);
  rig.dispose();
  assert.equal(stat.running, 0);
  assert.equal(connected(), 0);
  assert.equal(rig.live, 0);
  assert.ok(stat.nodes.slice(1).every((n) => n.off));
});

test('a car switch silences the engine first and swaps the waves only then; others keep their voice while heard', () => {
  const { ctx } = fakeAudio(), rig = new Rig(ctx, ctx.createGain(), {});
  const a = recipes[2], b = recipes[3];
  rig.setCar(a); rig.setEngine(engineMix(a, 3000, 1), 1, limiterStutter(false));
  const wave = rig.engine.on.wave;
  assert.ok(wave && rig.engine.level.gain.value > 0);
  rig.setCar(b);
  assert.equal(rig.engine.level.gain.value, 0);
  rig.setEngine(engineMix(b, 3000, 1), 1, limiterStutter(false));
  assert.equal(rig.engine.on.wave, wave, 'not yet');
  assert.equal(rig.engine.level.gain.value, 0);
  ctx.currentTime += 0.05;
  rig.setCar(b); rig.setEngine(engineMix(b, 3000, 1), 1, limiterStutter(false));
  assert.notEqual(rig.engine.on.wave, wave);
  assert.ok(rig.engine.level.gain.value > 0);

  const other = (id, model) => ({ id, recipe: recipes[model], mix: cheapMix(recipes[model], 4000, 0.6), gain: 0.4, pan: -0.3 });
  rig.setOthers([other(7, 2), other(8, 3)]);
  const slot = rig.others.find((v) => v.id === 7);
  const left = rig.others.find((v) => v.id === 8);
  rig.setOthers([other(7, 2)]);
  assert.equal(left.id, null);
  assert.equal(left.gain.gain.value, 0, 'the voice of the car that left is silent');
  rig.setOthers([other(9, 4), other(7, 2)]);
  assert.equal(rig.others.find((v) => v.id === 7), slot);
  assert.equal(rig.heard, 2);
  rig.silence();
  assert.equal(rig.heard, 0);
  assert.ok(rig.others.every((v) => v.gain.gain.value === 0));
});

test('the horn: two tones through the output, gone when they have ended; silent before the first gesture', () => {
  assert.equal(horn(1), false, 'no audio yet: nothing happens and nothing fails');
  const { ctx, stat, connected } = fakeAudio(), rig = new Rig(ctx, ctx.createGain(), {});
  const made = stat.made, wired = connected(), running = stat.running;
  rig.horn(0);
  assert.equal(stat.made, made);
  rig.horn(0.8);
  assert.equal(stat.made, made + 4);
  assert.equal(stat.running, running + 2);
  const level = stat.nodes.at(-3);
  assert.ok(level.kind === 'gain' && level.gain.value === 0, 'it ends at silence');
  ctx.currentTime += 1;
  for (const n of stat.nodes.slice(made)) n.stop?.();
  assert.equal(rig.live, rig.fixed);
  assert.equal(connected(), wired);
  assert.equal(stat.running, running);
});
