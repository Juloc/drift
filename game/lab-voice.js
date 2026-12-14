// The pass's made sounds, checked by numbers instead of by ear (nobody hears a headless browser): each car's engine is rendered
// through the pipe's colour and the limiter at idle, 3000 and 6000 rpm and in a sweep with two gear changes and the limiter, and
// measured: peak (no clipping), the mean (no DC), NaN, the strongest spectral line as an engine order (it must be the firing
// order), and the largest step between two samples in the sweep (a click would show there). The recorded loops of the two cars
// of the study are measured too: the order of their strongest line at the revs they are labelled with, and the step at the seam.
import { cars } from './sakura/cars.js';
import { recipeOf, engineMix, cheapMix, limiterStutter, tyreMix, wind, whistle, firingHz } from './sakura/voice.js';
import { Rig } from './sakura/voicegraph.js';
import { pipeColour } from './sakura/exhaust.js';
import { seamless } from './view/sound.js';

const SR = 44100, LIMIT = 8200, PRE = 0.25;
const deep = (recipe) => (recipe.fire === 8 ? 2 : recipe.fire === 6 ? 3.5 : 5);

function stage(seconds) {
  const ctx = new OfflineAudioContext(1, Math.round(SR * seconds), SR);
  const noise = ctx.createBuffer(1, SR * 2, SR), d = noise.getChannelData(0);
  let seed = 1; for (let i = 0; i < d.length; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = seed / 2147483648 - 1; }
  const master = ctx.createGain(); master.gain.value = PRE;
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -14; limiter.knee.value = 9; limiter.ratio.value = 8; limiter.attack.value = 0.004; limiter.release.value = 0.22;
  master.connect(limiter); limiter.connect(ctx.destination);
  return { ctx, rig: new Rig(ctx, master, noise) };
}
const drive = (rig, recipe, rpm, load, revCut = false, shifting = false) => {
  rig.setCar(recipe);
  rig.setEngine(engineMix(recipe, rpm, revCut ? 0 : load, LIMIT), 1, limiterStutter(revCut), shifting ? 0.4 : 1);
  rig.setColour(pipeColour(0, load, rpm / LIMIT, 0, deep(recipe)));
};

// A plain radix-2 FFT (magnitudes of a Hann-windowed block).
function spectrum(x) {
  const n = x.length, re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = x[i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) {
      const c = Math.cos(ang * k), s = Math.sin(ang * k), a = i + k, b = a + len / 2;
      const xr = re[b] * c - im[b] * s, xi = re[b] * s + im[b] * c;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
  const mag = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]);
  return mag;
}
function measure(data, rpm, sr = SR) {
  const n = 32768, x = data.subarray(data.length - n), mag = spectrum(x);
  let best = 2; for (let i = 2; i < mag.length; i++) if (mag[i] > mag[best]) best = i;
  let peak = 0, sum = 0, nan = 0;
  for (const v of x) { if (!Number.isFinite(v)) nan++; peak = Math.max(peak, Math.abs(v)); sum += v; }
  const hz = (best * sr) / n;
  return { peak: +peak.toFixed(3), dc: +(sum / n).toFixed(5), nan, lineHz: +hz.toFixed(1), order: +(hz / (rpm / 60)).toFixed(2), step: step(x), mag, n };
}
/**
 * The revs a recording really sounds at, against its label: the firing frequency within 12 % of the label whose harmonics
 * gather the most of the spectrum. 1.00: in tune. Only a hint: a recording with strong lines between the firing harmonics
 * (a cross-plane V8) can fool it.
 */
function tuning(mag, n, sr, rpm, cylinders) {
  let best = 1, top = 0;
  for (let k = 0.88; k <= 1.12; k += 0.0025) {
    let sum = 0;
    for (let h = 1; h <= 10; h++) { const bin = ((rpm / 120) * cylinders * k * h * n) / sr, i = Math.floor(bin), f = bin - i; if (i + 1 < mag.length) sum += mag[i] * (1 - f) + mag[i + 1] * f; }
    if (sum > top) { top = sum; best = k; }
  }
  return +best.toFixed(4);
}
function step(d) { let m = 0; for (let i = 1; i < d.length; i++) m = Math.max(m, Math.abs(d[i] - d[i - 1])); return +m.toFixed(3); }

async function steady(recipe, rpm, load) {
  const { ctx, rig } = stage(1.6);
  drive(rig, recipe, rpm, load);
  const { mag, n, ...m } = measure((await ctx.startRendering()).getChannelData(0), rpm);
  return m;
}
// Four seconds: up through the revs on full load, two gear changes (a cut, the revs fall by a third), then the limiter.
async function sweep(recipe) {
  const { ctx, rig } = stage(4);
  const at = (t) => {
    const shifts = [1.2, 2.3], since = Math.min(...shifts.map((s) => (t >= s ? t - s : 9)));
    let rpm = 1500 + 5200 * (t / 1.2);
    if (t >= 1.2) rpm = 4400 + 3000 * ((t - 1.2) / 1.1);
    if (t >= 2.3) rpm = 5000 + 3600 * ((t - 2.3) / 1.0);
    const revCut = rpm >= LIMIT;
    return { rpm: Math.min(LIMIT, rpm) - (revCut ? 300 * ((t * 7) % 1) : 0), revCut, shifting: since < 0.082 };
  };
  for (let t = 0; t < 4; t += 1 / 60) {
    const s = at(t);
    if (t === 0) drive(rig, recipe, s.rpm, 1);
    else ctx.suspend(t).then(() => { drive(rig, recipe, s.rpm, s.shifting ? 0 : 1, s.revCut, s.shifting); ctx.resume(); });
  }
  const d = (await ctx.startRendering()).getChannelData(0);
  let peak = 0, nan = 0; for (const v of d) { if (!Number.isFinite(v)) nan++; peak = Math.max(peak, Math.abs(v)); }
  return { peak: +peak.toFixed(3), nan, step: step(d) };
}
async function cheap(recipe) {
  const { ctx, rig } = stage(1.6);
  rig.setOthers([{ id: 1, recipe, mix: cheapMix(recipe, 4000, 0.7, LIMIT), gain: 1, pan: 0 }]);
  const { mag, n, ...m } = measure((await ctx.startRendering()).getChannelData(0), 4000);
  return m;
}
// Tyres at the limit, wind at 40 m/s and a turbo at full boost together, without an engine: how loud the rest is.
async function rest() {
  const { ctx, rig } = stage(1.6);
  rig.setRoad(tyreMix(Array.from({ length: 4 }, () => ({ slipAngle: 0.3, slipRatio: 0.2, load: 2600 })), 30), wind(40));
  rig.setTurbo(whistle(0.57, 1));
  const m = measure((await ctx.startRendering()).getChannelData(0), 60);
  return { peak: m.peak, dc: m.dc, nan: m.nan, lineHz: m.lineHz };
}
async function recorded(name, cylinders) {
  try {
    const m = await (await fetch(`assets/sound/${name}-engine.json`)).json(), bytes = await (await fetch(`assets/sound/${name}-engine.ogg`)).arrayBuffer();
    const buf = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes), d = buf.getChannelData(0), sr = buf.sampleRate;
    return m.loops.map((l) => {
      const a = Math.round(l.start * sr), n = Math.round(l.seconds * sr), x = d.subarray(a, a + n);
      // the loop played twice in a row, as the game does: the step at the seam against the largest step inside
      const fixed = seamless(d.slice(a, a + n), d, a);
      const twice = new Float32Array(65536); for (let i = 0; i < twice.length; i++) twice[i] = x[i % n];
      const q = measure(twice, l.rpm, sr);
      return { layer: l.layer, rpm: l.rpm, order: q.order, expected: cylinders / 2, tune: tuning(q.mag, q.n, sr, l.rpm, cylinders), peak: q.peak, seam: +Math.abs(x[0] - x[n - 1]).toFixed(3), seamFixed: +Math.abs(fixed[0] - fixed[n - 1]).toFixed(3), inside: step(x) };
    });
  } catch (err) { return { error: String(err) }; }
}

const out = {};
try {
  for (const car of cars) {
    const recipe = recipeOf(car), expect = firingHz(60, car.cylinders);
    out[car.key] = {
      kind: recipe.kind, own: recipe.recorded ? 'recorded loop' : 'made', firingOrder: expect,
      idle: await steady(recipe, 950, 0), at3000: await steady(recipe, 3000, 1), at6000: await steady(recipe, 6000, 1), sweep: await sweep(recipe), cheap4000: await cheap(recipe)
    };
  }
  out.rest = await rest();
  out.loops = { ae86: await recorded('ae86', 4), v8: await recorded('v8', 8) };
  document.getElementById('state').textContent = 'done';
} catch (err) {
  out.error = String(err?.stack ?? err);
  document.getElementById('state').textContent = 'failed';
}
document.getElementById('out').textContent = JSON.stringify(out);
document.title = 'done';
// A headless run cannot wait for the rendering: with ?report the numbers are also posted to the page's own server.
if (new URLSearchParams(location.search).has('report')) fetch('report', { method: 'POST', body: JSON.stringify(out) }).catch(() => {});
