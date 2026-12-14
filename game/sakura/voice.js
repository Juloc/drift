// The engine voices of the pass, as plain numbers (no Web Audio here; the graph is voicegraph.js, the mix is exhaust.js).
//
// A four-stroke engine repeats every two crank turns, so everything it sounds is a multiple of the cycle frequency rpm / 120
// ("half orders"). Harmonic k of that cycle is engine order k / 2. A cylinder fires once a cycle, so the firing line is
// harmonic `cylinders` (a four: harmonic 4 = 2nd order; a six: harmonic 6 = 3rd order; a two-rotor Wankel fires twice a
// shaft turn like a four). What tells the engines apart is the fall of the firing harmonics and what sits between them:
// an even-firing inline engine has next to nothing there, a V6, a boxer with unequal pipes or a cross-plane V8 has a lot.

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const HARMONICS = 64; // own engine; at idle the highest is about 500 Hz, at the limiter about 4.4 kHz
export const CHEAP_HARMONICS = 24; // the other cars

/**
 * One recipe per engine kind.
 * fire: firing harmonic of the cycle;  on / off: fall of the firing harmonics on load and off load (amplitude n^-fall);
 * second: amplitude of the second firing harmonic (the first is 1);  between / idle: [harmonic, amplitude] lines between the firing
 * harmonics, on load and off load;  tone, open: the low-pass at rest and what full load at the limiter adds (Hz);
 * q: its resonance;  howl: dB of a peak that rides on `howlAt` times the firing frequency and grows with the revs;
 * intake: level of the induction noise;  level: overall.
 */
export const KINDS = {
  // inline four: buzzy, the 2nd order and its octave carry it, almost nothing between
  four: {
    fire: 4, on: 0.8, off: 1.35, second: 0.72, between: [[2, 0.12], [6, 0.07], [10, 0.05]], idle: [[2, 0.2], [6, 0.08]],
    tone: 1150, open: 3900, q: 1.3, howl: 2, howlAt: 2, intake: 0.5, level: 1
  },
  // straight six: perfectly balanced, smooth 3rd order, a howl that rises with the revs
  six: {
    fire: 6, on: 1.3, off: 1.7, second: 0.4, between: [[3, 0.04]], idle: [[3, 0.07]],
    tone: 950, open: 3300, q: 2.4, howl: 5.5, howlAt: 2, intake: 0.42, level: 1
  },
  // V6: 3rd order with the uneven banks' 1.5th order mixed in
  v6: {
    fire: 6, on: 1.05, off: 1.5, second: 0.45, between: [[3, 0.46], [9, 0.3], [15, 0.14], [1, 0.06]], idle: [[3, 0.5], [9, 0.2], [1, 0.1]],
    tone: 1000, open: 3500, q: 1.6, howl: 3, howlAt: 2, intake: 0.5, level: 1
  },
  // rotary: no valves, no half orders on load: a very even, bright buzz; off load and at idle it lopes ("brap")
  rotary: {
    fire: 4, on: 0.62, off: 1.0, second: 0.8, between: [], idle: [[1, 0.34], [2, 0.5], [3, 0.3], [6, 0.26]],
    tone: 1500, open: 4700, q: 1.1, howl: 3, howlAt: 3, intake: 0.36, level: 0.92
  },
  // flat six: 3rd order over the boxer's uneven low burble (half, first and 1.5th order)
  flat: {
    fire: 6, on: 1.15, off: 1.5, second: 0.42, between: [[1, 0.2], [2, 0.28], [3, 0.44], [5, 0.16], [9, 0.24]], idle: [[1, 0.3], [2, 0.36], [3, 0.5], [9, 0.2]],
    tone: 900, open: 3000, q: 1.5, howl: 2.5, howlAt: 2, intake: 0.55, level: 1
  },
  // cross-plane V8: only as the cheap voice of another car; your own V8 plays the recorded loop
  v8: {
    fire: 8, on: 1.15, off: 1.5, second: 0.4, between: [[4, 0.5], [2, 0.2], [6, 0.3], [12, 0.34]], idle: [[4, 0.55], [2, 0.3], [6, 0.3]],
    tone: 800, open: 2600, q: 1.2, howl: 1, howlAt: 2, intake: 0.5, level: 1
  }
};

const LABEL = { R4: 'four', R6: 'six', V6: 'v6', '2R': 'rotary', B6: 'flat', V8: 'v8' };
// What one car does differently from its kind.
const OWN = {
  nsx: { between: [[3, 0.16], [9, 0.1]], idle: [[3, 0.24]], on: 0.92, tone: 1250, open: 4600, howl: 5, q: 2 }, // high and clean
  '300zx': { tone: 900, open: 3000 }, // two turbos take the edge off
  mx5: { tone: 1250, open: 4200, level: 0.9 }, // small and bright
  e30: { second: 0.85, howl: 3.5, open: 4300 }, // the race four: harder
  r34: { howl: 6, open: 3500 }
};
// Cars that leave the factory with a turbo: they whistle a little without a turbo part.
const STOCK_TURBO = new Set(['s13', 'r34', 'rx7', '180sx', 'p930', 'sileighty', 'onevia', '300zx']);

/** The engine kind of a row of cars.js (by its engine label). */
export function kindOf(car) {
  return LABEL[car?.label] ?? 'four';
}

/**
 * The voice of a car: its kind's recipe with the car's own changes. `recorded` (the two packed cars of the study) keeps
 * the recorded loop of exhaust.js for your own car; the recipe is then only what others hear of it.
 */
export function recipeOf(car) {
  const kind = kindOf(car);
  return { kind, key: car?.key ?? kind, ...KINDS[kind], ...(OWN[car?.key] ?? {}), recorded: !!car?.packed, stockTurbo: STOCK_TURBO.has(car?.key) };
}

/** Firing frequency in Hz: one firing per cylinder every two crank turns. */
export function firingHz(rpm, cylinders) {
  return (rpm / 120) * cylinders;
}
/** The frequency of the whole engine cycle (two crank turns): what the oscillators run at. */
export function cycleHz(rpm) {
  return rpm / 120;
}

/**
 * The harmonic table of a recipe for a PeriodicWave: { real, imag } of length count + 1, index = harmonic of the cycle.
 * layer 'on' (load) or 'off' (overrun, idle). The phases are spread (fixed, by the harmonic's number) so the wave is not
 * a sawtooth with one sharp edge per cycle. The firing line is always the strongest.
 */
export function harmonics(recipe, layer = 'on', count = HARMONICS) {
  const amp = new Float64Array(count + 1);
  const fall = layer === 'on' ? recipe.on : recipe.off;
  for (let n = 1; n * recipe.fire <= count; n++) amp[n * recipe.fire] = n === 2 ? recipe.second * (layer === 'on' ? 1 : 0.7) : n ** -fall;
  for (const [k, a] of layer === 'on' ? recipe.between : recipe.idle) if (k <= count) amp[k] += a;
  const real = new Float32Array(count + 1), imag = new Float32Array(count + 1);
  for (let k = 1; k <= count; k++) {
    const phase = k * k * 0.61;
    real[k] = amp[k] * Math.cos(phase);
    imag[k] = amp[k] * Math.sin(phase);
  }
  return { real, imag };
}

/**
 * Everything the own engine's graph is set to in one frame. rpm, limit: revs and the limiter; load 0..1: the throttle that
 * really reaches the engine (0 during an ignition cut); exhaust 0..2: the pipe fitted.
 */
export function engineMix(recipe, rpm, load, limit = 8200) {
  const rev = clamp(rpm / limit), l = clamp(load);
  const fire = cycleHz(rpm) * recipe.fire;
  return {
    hz: cycleHz(rpm),
    fireHz: fire,
    on: Math.sqrt(l), // equal power between the two layers
    off: Math.sqrt(1 - l) * (0.62 + 0.2 * (1 - rev)),
    cutoff: recipe.tone + recipe.open * l * (0.35 + 0.65 * rev) + 500 * rev,
    q: recipe.q,
    howlHz: clamp(fire * recipe.howlAt, 120, 6000),
    howlDb: recipe.howl * smooth(0.3, 0.95, rev) * (0.4 + 0.6 * l),
    intake: recipe.intake * l * (0.25 + 0.75 * rev) * 0.16, // throttle open: air rushes in
    intakeHz: 380 + 1500 * rev,
    gain: recipe.level * (0.5 + 0.34 * l + 0.16 * rev)
  };
}

/** The cheap voice of another car: one oscillator, one filter. */
export function cheapMix(recipe, rpm, load, limit = 8200) {
  const rev = clamp(rpm / limit), l = clamp(load);
  return { hz: cycleHz(rpm), cutoff: recipe.tone * 0.9 + recipe.open * 0.7 * l * (0.35 + 0.65 * rev) + 300 * rev, gain: recipe.level * (0.45 + 0.4 * l + 0.15 * rev) };
}

/** The limiter's stutter: how deep the ignition cut bites into the level (0: none) and how fast it repeats. */
export function limiterStutter(revCut) {
  return revCut ? { depth: 0.4, hz: 15 } : { depth: 0, hz: 15 };
}

/** Revs of a car we only know the speed of (another player): a plain five-speed box, each gear to 86 % of the limiter. */
export function rpmFromSpeed(speed, limit = 8200, idle = 950, top = 56) {
  const v = Math.abs(speed), tops = [0.24, 0.42, 0.62, 0.82, 1].map((f) => f * top);
  const gear = tops.findIndex((t) => v <= t * 0.985), g = gear < 0 ? 4 : gear;
  return Math.max(idle, Math.min(limit, (v / tops[g]) * limit * 0.86));
}

// ---- turbo ---------------------------------------------------------------------------------------------------------------

/**
 * What is fitted, as the sound needs it: `turbo` 0 (none), 1, 2 (the bigger one), `exhaust` 0 (stock), 1, 2 (straight).
 * `stock`: the car has a factory turbo and no part: it whistles quietly.
 */
export function turboOf(recipe, parts) {
  const stage = parts?.turbo | 0;
  return { stage, stock: !stage && !!recipe.stockTurbo, any: stage > 0 || !!recipe.stockTurbo };
}

/** The boost a factory turbo would show (the physics has none without a part): only for the ear. */
export function stockBoost(previous, rev, throttle, dt) {
  const target = 0.42 * clamp((rev - 0.24) / 0.4) * clamp(throttle);
  return previous + (target - previous) * (1 - Math.exp(-dt * (target < previous ? 13 : 5)));
}

/** The spool whistle: pitch and level rise with the boost (bar); the big turbo sits lower and breathes more. */
export function whistle(boost, stage = 1) {
  const b = clamp(boost / (stage === 2 ? 1.08 : 0.57), 0, 1.2), big = stage === 2;
  return {
    hz: (big ? 1900 : 2600) + (big ? 2500 : 3300) * b,
    gain: b ** 1.7 * (stage ? 0.034 : 0.02),
    hiss: b ** 1.3 * (big ? 0.05 : 0.03),
    hissHz: (big ? 2200 : 3000) + 2600 * b
  };
}

/** Lifting or shifting under boost opens the blow-off valve: strength 0 (nothing) to 1. */
export function blowOff(boost, wasOn, isOn, shifted) {
  if (boost <= 0.1 || !((wasOn && !isOn) || shifted)) return 0;
  return clamp(boost / 1.08, 0.12, 1);
}

/**
 * Overrun pops of a straight exhaust: unburnt fuel lights in the pipe while the throttle is shut at high revs.
 * Returns the strength of a pop to play now, or 0. `chance` and `size` are two random numbers 0..1.
 */
export function overrunPop(rev, throttle, exhaust, dt, chance, size) {
  if (exhaust < 2 || throttle > 0.06 || rev < 0.42) return 0;
  const perSecond = 2 + 7 * clamp((rev - 0.42) / 0.5);
  return chance < perSecond * dt ? 0.25 + 0.5 * rev * size : 0;
}

// ---- tyres, wind, hits -----------------------------------------------------------------------------------------------------

/**
 * The tyres' three tones from the slip of each wheel ({ slipAngle rad, slipRatio, load N }) and the speed (m/s):
 * scrub (a dull rub at small angles), squeal (the sung tone of a tyre at its limit; its pitch falls as the angle
 * grows) and howl (the low tearing roar of a tyre far past it, or spinning hard). A wheel with little load is quiet.
 */
export function tyreMix(wheels, speed, nominal = 2600) {
  let scrub = 0, squeal = 0, howl = 0, angle = 0, weight = 0;
  const moving = clamp(Math.abs(speed) / 5);
  for (const w of wheels) {
    const a = Math.abs(w.slipAngle || 0), s = Math.abs(w.slipRatio || 0), on = clamp((w.load || 0) / nominal, 0, 1.4) ** 0.8;
    const sc = smooth(0.025, 0.085, a) * (1 - smooth(0.16, 0.3, a)) * moving;
    const sq = Math.max(smooth(0.1, 0.24, a) * (1 - 0.6 * smooth(0.42, 0.9, a)) * moving, smooth(0.12, 0.34, s) * (1 - 0.5 * smooth(0.6, 1.4, s)) * 0.8);
    const ho = Math.max(smooth(0.36, 0.8, a) * moving, smooth(0.5, 1.3, s) * 0.7);
    scrub += sc * on; squeal += sq * on; howl += ho * on;
    angle += a * (sq + ho) * on; weight += (sq + ho) * on;
  }
  const n = Math.max(1, wheels.length) / 1.3, mean = weight > 0 ? angle / weight : 0, v = Math.abs(speed);
  return {
    scrub: clamp(scrub / n) * 0.5,
    squeal: clamp(squeal / n) * 0.55,
    howl: clamp(howl / n) * 0.6,
    scrubHz: 340 + 5 * v,
    squealHz: 1180 - 520 * smooth(0.12, 0.8, mean) + 3 * v, // small angle: high and thin; large: lower and broader
    squealQ: 16 - 9 * smooth(0.2, 0.8, mean),
    howlHz: 210 + 3 * v
  };
}

/** Wind by speed (m/s): level with the square of it, the tone opening. */
export function wind(speed) {
  const v = clamp(Math.abs(speed) / 62);
  return { gain: v * v * 0.24, hz: 260 + 1500 * v };
}

/** A rail or a car is hit at `closing` m/s: the strength of the thud for SoundSystem.bump (0: too soft to hear). */
export function thud(closing) {
  return closing > 1.2 ? Math.min(25, 3.5 + closing * 2.3) : 0;
}

// ---- the other cars ----------------------------------------------------------------------------------------------------------

/**
 * Which other cars are heard: the nearest `max` within `range` metres, nearest first, each with a gain by distance and a
 * pan by side. Positions are the pass's ground plane (x, z); a heading h looks along (sin h, -cos h), so right is (cos h, sin h).
 */
export function nearestFour(listener, cars, max = 4, range = 85) {
  const h = listener.heading ?? 0, rx = Math.cos(h), rz = Math.sin(h);
  return cars
    .map((car) => {
      const dx = car.x - listener.x, dz = car.z - listener.z, d = Math.hypot(dx, dz);
      return { car, d, gain: d >= range ? 0 : (1 - d / range) / (1 + d / 9) ** 1.5, pan: clamp((dx * rx + dz * rz) / 22, -1, 1) };
    })
    .filter((v) => v.gain > 0.008)
    .sort((a, b) => a.d - b.d)
    .slice(0, max);
}
