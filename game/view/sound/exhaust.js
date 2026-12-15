import { SoundSystem } from './sound.js';
import { cars } from '../../sim/cars.js';
import { Rig } from './voicegraph.js';
import { recipeOf, engineMix, cheapMix, limiterStutter, rpmFromSpeed, turboOf, stockBoost, whistle, blowOff, overrunPop, tyreMix, wind, thud, nearestFour } from './voice.js';

// How the pass sounds:
// - your own engine: the car of the study (AE86 Black Limited) plays its recorded loop through view/sound.js;
//   every other car is made from its firing order (voice.js, voicegraph.js), so its pitch is the revs on the dial;
// - both go through the exhaust's colour (the pipe fitted), then with everything else into one limiter and the volume;
// - tyres: the recorded squeal of view/sound.js by the heat of the slide, plus scrub, a second squeal tone and a howl by
//   slip angle and slip ratio; wind; a thud by the speed of a hit;
// - the other cars (bots and other players): the nearest four, one cheap voice each, with side and distance.
const recipes = cars.map(recipeOf);
/** What is fitted, as the sound reads it: { turbo: 0 | 1 | 2, exhaust: 0 | 1 | 2 } (the workshop writes both into r.setup). */
export const partsOf = (r) => ({ turbo: r.setup?.turbo | 0, exhaust: r.setup?.pipe | 0 });
const bank = new SoundSystem({
  recorded: { 1: 'assets/sound/ae86-engine.json', 2: 'assets/sound/v8-engine.json' },
  squeal: 'assets/sound/squeal.json'
});
// The loudness before the limiter is fixed; the settings' slider sits behind it (`post`). In front of it the slider's upper
// half only pushed harder into the limiter and changed next to nothing.
const PRE = 0.25; // the engine alone on full load peaks near -16 dB in front of the limiter, under its knee
const loudness = (v) => v * v; // a slider is heard in steps of loudness, not of amplitude
let audio = null,
  post = null,
  wanted = false, // the game is running (not paused, not muted): the audio clock runs only then
  parked = 0,
  lastGas = 0,
  lastBoost = 0,
  gear = 0,
  lastTime = 0,
  factory = 0; // the boost a factory turbo would show
try {
  bank.muted = localStorage.getItem('sakura.mute') === '1';
  bank.volume = Number(localStorage.getItem('sakura.volume') ?? 0.56);
} catch {}
export function volume(v) {
  if (v !== undefined) {
    bank.volume = v;
    bank.muted = !v;
    try {
      localStorage.setItem('sakura.volume', v);
      localStorage.setItem('sakura.mute', v ? '0' : '1');
    } catch {}
  }
  return bank.muted ? 0 : bank.volume;
}
export function toggleMute() {
  bank.muted = !bank.muted;
  if (!bank.volume) bank.volume = 0.56;
  try {
    localStorage.setItem('sakura.mute', bank.muted ? '1' : '0');
  } catch {}
  return bank.muted;
}
const hidden = () => typeof document !== 'undefined' && document.hidden;
// The audio clock stops in pause, when muted and when the tab is hidden (the garage kept idling in a hidden tab), and runs on.
function run(on) {
  wanted = on;
  clearTimeout(parked);
  if (!audio) return;
  const ac = bank.ctx;
  // For a look from outside (a test page, the inspector): whether the sound runs and how many nodes the made graph holds.
  if (typeof document !== 'undefined') document.documentElement.dataset.sound = (on && !hidden() ? 'on ' : 'off ') + audio.rig.live;
  if (on && !hidden()) {
    if (ac.state === 'suspended') ac.resume();
  } else if (ac.state === 'running')
    parked = setTimeout(() => (!wanted || hidden()) && ac.suspend(), on ? 0 : 220); // after the fade-out
}
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => run(wanted));
  // The first click, touch or key anywhere wakes the sound (browsers allow it only then), so the garage is heard at once
  // and the recorded loops are loaded before the rev button is pressed.
  const first = () => {
    unlock();
    if (!audio) return;
    removeEventListener('pointerdown', first, true);
    removeEventListener('keydown', first, true);
  };
  addEventListener('pointerdown', first, true);
  addEventListener('keydown', first, true);
}
export function unlock() {
  if (audio) return;
  bank.unlock();
  const ac = bank.ctx;
  if (!ac || !bank.master) return;
  post = ac.createGain();
  post.gain.value = 0;
  const last = bank.limiter ?? bank.master;
  last.disconnect();
  last.connect(post).connect(ac.destination);
  bank.master.gain.cancelScheduledValues(0);
  bank.master.gain.value = PRE;
  if (bank.limiter) {
    // The engine alone stays under the threshold, so a squeal or a hit no longer makes its level pump.
    bank.limiter.threshold.value = -14;
    bank.limiter.knee.value = 9;
    bank.limiter.ratio.value = 8;
    bank.limiter.attack.value = 0.004;
    bank.limiter.release.value = 0.22;
  }
  const rig = new Rig(ac, bank.master, bank.noise);
  // The recorded exhaust takes the same way through the pipe's colour as the made one.
  bank.own.lowCut.frequency.value = 42;
  bank.own.gain.disconnect();
  bank.own.gain.connect(rig.colour.in);
  audio = { rig };
  run(wanted);
}

/**
 * One short car horn, level 0..1 (the meeting place calls it). It goes through the master, so the volume and mute hold.
 * False when nothing can sound (no gesture yet, muted).
 */
export function horn(level = 1) {
  if (!audio || bank.muted || !(level > 0)) return false;
  audio.rig.horn(level);
  return true;
}

/** The pipe's colour: 0 stock, 1 sport, 2 straight. `deep`: how much low end the engine has by itself. */
export function pipeColour(pipe, gas, rev, boost, deep) {
  return {
    low: deep + [0, 2.8, 1.4][pipe],
    midHz: [215, 308, 480][pipe],
    mid: [0.5, 2.2, 4][pipe] + boost * 1.7,
    drive: [1.32, 2.15, 3.2][pipe] * (1 + gas * 0.66 + boost * 0.38),
    top: [1850, 2950, 4100][pipe] + gas * (920 + rev * 1760),
    out: [0.71, 0.57, 0.46][pipe] * (0.77 + 0.23 * gas + rev * 0.18)
  };
}

// The recorded loop of view/sound.js for your own car (and its tyres, by the heat of the slide).
function voice(o, loop) {
  return {
    id: o.i,
    x: o.pos.x,
    z: -o.pos.z,
    car: loop,
    throttle: o.gas,
    rpm: o.motor.rpm * cars[o.model].pitch,
    speed: o.v,
    slide: Math.max(...o.rubber.map((t) => t.heatSlip)),
    top: 53
  };
}

/** Where the radio (radio.js) plays into: behind the engine's limiter, in front of the one volume and mute. Null before the first touch. */
export const musicOut = () => (audio ? { ctx: bank.ctx, out: post } : null);

/**
 * Every frame, and once at every change of state. r: your car; others: the bots; live: the game runs (or the garage is
 * open); preview: the garage (the car stands, only the engine is heard); remotes: the other players of net.js.
 */
export function mixSound(r, others, live, preview, remotes = []) {
  if (!audio) return;
  const now = bank.ctx.currentTime,
    { rig } = audio;
  const set = (p, v, t = 0.04) => p.setTargetAtTime(v, now, t);
  set(post.gain, live && !bank.muted ? loudness(bank.volume) : 0, 0.034);
  run(live && !bank.muted);
  if (!live || bank.muted) {
    lastGas = lastBoost = gear = factory = 0;
    r.thud = 0; // a hit just before the pause is not played after it
    return;
  }
  const dt = Math.min(0.1, Math.max(0, now - lastTime));
  lastTime = now;
  const e = r.motor,
    rev = e.rpm / e.spec.limit,
    recipe = recipes[r.model],
    parts = partsOf(r),
    pipe = parts.exhaust;
  const pedal = r.reverse && !preview ? r.brake : r.gas;
  const gas = e.cut > 0.055 ? 0 : pedal;
  const shifting = e.cut > 0.055;

  // your engine
  const loop = recipe.recorded ? cars[r.model].voice : bank.own.car > 0 ? bank.own.car : 1;
  const own = voice(r, loop);
  own.throttle = gas;
  if (preview) own.speed = own.slide = 0;
  bank.update(own, [], { x: own.x, z: own.z, heading: r.heading });
  set(bank.own.dip.gain, recipe.recorded ? 1 : 0, 0.012);
  rig.setCar(recipe);
  // The actual ignition cut affects combustion only, never the blow-off valve.
  rig.setEngine(engineMix(recipe, e.rpm, e.revCut ? 0 : gas, e.spec.limit), recipe.recorded ? 0 : 1, limiterStutter(e.revCut && !recipe.recorded), shifting ? 0.4 : 1);
  const colour = pipeColour(pipe, gas, rev, e.boost, recipe.fire === 8 ? 2 : recipe.fire === 6 ? 3.5 : 5);
  if (recipe.recorded) colour.out *= e.revCut ? 0.44 : shifting ? 0.33 : 1;
  rig.setColour(colour);

  // turbo: a part, or the car's own
  const turbo = turboOf(recipe, parts);
  factory = turbo.stock ? stockBoost(factory, rev, gas, dt) : 0;
  const boost = turbo.stage ? e.boost : factory;
  rig.setTurbo(turbo.any ? whistle(boost, turbo.stage) : null);
  const shift = gear && e.gear !== gear;
  const vent = turbo.any ? blowOff(lastBoost, lastGas > 0.46, pedal > 0.46, shift) : 0;
  if (vent) rig.blowOff(vent * (turbo.stock ? 0.5 : 1), turbo.stage === 2);

  // pops: at a lift or a shift with a sport or straight pipe, and on the overrun with the straight one
  if (((lastGas > 0.46 && pedal <= 0.46) || shift) && rev > 0.48 && pipe > 0) {
    bank.pop((0.45 + rev * 0.5) * (pipe === 2 ? 1 : 0.64));
    r.flash = 0.105;
  } else {
    const pop = overrunPop(rev, pedal, pipe, dt, Math.random(), Math.random());
    if (pop) {
      bank.pop(pop);
      r.flash = Math.max(r.flash, 0.06);
    }
  }

  // tyres, wind, hits
  const road = tyreMix(r.rubber, r.v);
  if (bank.recordedSqueal) road.squeal *= 0.45; // the recording carries the squeal; the made tone only colours it by the angle
  rig.setRoad(road, wind(r.v), preview ? 0 : 1);
  if (r.thud) {
    if (!preview) bank.bump(thud(r.thud));
    r.thud = 0;
  }

  // the other cars: bots and people, the nearest four
  const all = preview
    ? []
    : [
        ...others.filter((o) => !o.human).map((o) => ({ id: 'bot' + o.i, x: o.pos.x, z: o.pos.z, model: o.model, rpm: o.motor.rpm, load: o.gas })),
        ...remotes.map((p) => ({ id: 'net' + p.id, x: p.x, z: p.z, model: p.model, rpm: rpmFromSpeed(p.forward, e.spec.limit), load: 0.6 }))
      ];
  // The second player at this screen (coop.js) is heard wherever that car is, as loud as a near car and on its own side of the screen: it is
  // not one of the far cars of the first player. It takes one of the four places; the nearest others share the rest.
  const second = preview ? [] : others.filter((o) => o.human),
    side = document.getElementById('game')?.classList.contains('duo-stack') ? 0 : 0.45;
  for (const o of second)
    if (o.thud) {
      bank.bump(thud(o.thud)); // the second car's hits are heard too
      o.thud = 0;
    }
  rig.setOthers([
    ...second.map((o) => {
      const own = recipes[o.model] ?? recipes[0];
      return { id: 'two' + o.i, recipe: own, mix: cheapMix(own, o.motor.rpm, o.gas, o.motor.spec.limit), gain: 2.2, pan: side };
    }),
    ...nearestFour({ x: r.pos.x, z: r.pos.z, heading: r.heading }, all)
      .slice(0, 4 - second.length)
      .map((n) => {
        const other = recipes[n.car.model] ?? recipes[0];
        return { id: n.car.id, recipe: other, mix: cheapMix(other, n.car.rpm, n.car.load, e.spec.limit), gain: n.gain * 0.7, pan: n.pan };
      })
  ]);

  lastGas = pedal;
  lastBoost = boost;
  gear = e.gear;
}
