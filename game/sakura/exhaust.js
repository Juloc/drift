import { SoundSystem } from '../view/sound.js';
import { cars } from './cars.js';
const bank = new SoundSystem({
  recorded: { 1: 'assets/sound/ae86-engine.json', 2: 'assets/sound/v8-engine.json' },
  squeal: 'assets/sound/squeal.json'
});
// The loudness before the limiter is fixed; the settings' slider sits behind it (`post`). In front of it the slider's upper
// half only pushed harder into the limiter and changed next to nothing.
const PRE = 0.5;
const loudness = (v) => v * v; // a slider is heard in steps of loudness, not of amplitude
let audio = null,
  post = null,
  wanted = false, // the game is running (not paused, not muted): the audio clock runs only then
  parked = 0,
  lastGas = 0,
  lastBoost = 0,
  gear = 0,
  impact = 0;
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
  // Colour the recorded exhaust itself. Only the engine goes through this chain.
  const eq = (type, frequency, q) => {
    const node = ac.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    return node;
  };
  const low = eq('lowshelf', 185, 0.7);
  const mid = eq('peaking', 390, 0.84);
  const top = eq('lowpass', 4800, 0.56);
  const drive = ac.createGain(),
    clip = ac.createWaveShaper(),
    output = ac.createGain();
  clip.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i - 1024) / 512));
  clip.oversample = '2x';
  bank.own.lowCut.frequency.value = 42;
  bank.own.gain.disconnect();
  bank.own.gain
    .connect(low)
    .connect(mid)
    .connect(drive)
    .connect(clip)
    .connect(top)
    .connect(output)
    .connect(bank.own.pan ?? bank.master);
  audio = { low, mid, drive, top, output, eq };
}

// A short pressure release. No continuous whistle between shifts.
function release(boost, turbo, now) {
  const ac = bank.ctx,
    src = ac.createBufferSource(),
    gain = ac.createGain();
  const vent = audio.eq('bandpass', turbo === 2 ? 2700 : 3600, 0.88);
  src.buffer = bank.noise;
  src.connect(vent).connect(gain).connect(bank.master);
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(boost * 0.25, now + 0.009);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (turbo === 2 ? 0.44 : 0.27));
  vent.frequency.exponentialRampToValueAtTime(780, now + 0.22);
  src.start(now, Math.random());
  src.stop(now + 0.46);
}

function voice(o) {
  return {
    id: o.i,
    x: o.pos.x,
    z: -o.pos.z,
    car: cars[o.model].voice,
    throttle: o.gas,
    rpm: o.motor.rpm * cars[o.model].pitch,
    speed: o.v,
    slide: Math.max(...o.rubber.map((t) => t.heatSlip)),
    top: 53
  };
}

export function mixSound(r, others, live, preview) {
  if (!audio) return;
  const now = bank.ctx.currentTime;
  const set = (p, v, t = 0.04) => p.setTargetAtTime(v, now, t);
  set(post.gain, live && !bank.muted ? loudness(bank.volume) : 0, 0.034);
  run(live && !bank.muted);
  if (!live || bank.muted) {
    lastGas = lastBoost = gear = impact = 0;
    return;
  }
  const e = r.motor,
    rev = e.rpm / e.spec.limit,
    pipe = r.setup.pipe;
  const pedal = r.reverse && !preview ? r.brake : r.gas;
  const gas = e.cut > 0.055 ? 0 : pedal;
  const own = voice(r);
  own.throttle = gas;
  if (preview) own.speed = own.slide = 0;
  const near = preview
    ? []
    : others
        .map(voice)
        .map((o) => ({
          ...o,
          distance: Math.hypot(o.x - own.x, o.z - own.z),
          level: 0.45
        }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2);
  bank.update(own, near, { x: own.x, z: own.z, heading: r.heading });
  const { low, mid, drive, top, output } = audio;
  const v8 = own.car === 2;
  set(low.gain, (v8 ? 2 : 5) + [0, 2.8, 1.4][pipe]);
  set(mid.frequency, [215, 308, 480][pipe]);
  set(mid.gain, [0.5, 2.2, 4][pipe] + e.boost * 1.7);
  set(drive.gain, [1.32, 2.15, 3.2][pipe] * (1 + gas * 0.66 + e.boost * 0.38));
  set(top.frequency, [1850, 2950, 4100][pipe] + gas * (920 + rev * 1760));
  // The actual ignition cut affects combustion only, never the blow-off valve.
  const load = 0.77 + 0.23 * gas + rev * 0.18;
  set(output.gain, [0.71, 0.57, 0.46][pipe] * load * (e.revCut ? 0.44 : e.cut > 0.055 ? 0.33 : 1), 0.012);
  const shift = gear && e.gear !== gear;
  if ((lastGas > 0.46 && pedal <= 0.46) || shift) {
    if (rev > 0.48 && pipe > 0) {
      bank.pop((0.45 + rev * 0.5) * (pipe === 2 ? 1 : 0.64));
      r.flash = 0.105;
    }
    if (lastBoost > 0.1 && r.setup.turbo) release(lastBoost, r.setup.turbo, now);
  }
  if (r.impact > impact + 0.2 && !preview) bank.bump(Math.min(14, r.v * 0.45));
  lastGas = pedal;
  lastBoost = e.boost;
  gear = e.gear;
  impact = r.impact;
}
