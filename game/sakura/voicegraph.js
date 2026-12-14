// The Web Audio graph of the pass's made sounds (the numbers are voice.js, the mix per frame is exhaust.js):
// your own engine (two phase-locked oscillators with the on-load and off-load harmonic tables, induction noise chopped at the
// firing frequency, a low-pass that opens with the load, a peak that howls with the revs, the limiter's stutter), the colour of
// the exhaust pipe, the turbo (whistle, hiss, blow-off), the tyres (scrub, squeal, howl), the wind, and four cheap voices for
// the other cars (one oscillator, one filter, one pan each).
//
// Everything is created once in the constructor; switching the car only swaps the oscillators' waves, so nothing piles up.
// The only nodes made later are the blow-off's three, and they are taken apart when it has ended. `live` counts what exists.
import { harmonics, HARMONICS, CHEAP_HARMONICS } from './voice.js';

export const OTHERS = 4;

export class Rig {
  /** ctx: an AudioContext; out: where everything goes (the master gain); noise: a looping white-noise buffer. */
  constructor(ctx, out, noise) {
    this.ctx = ctx; this.out = out; this.noiseBuffer = noise;
    this.nodes = new Set(); this.sources = new Set(); this.waves = new Map();
    const N = (node, source = false) => { this.nodes.add(node); if (source) this.sources.add(node); return node; };
    this.N = N;
    const gain = (v) => { const g = N(ctx.createGain()); g.gain.value = v; return g; };
    const filter = (type, f, q = 0.7) => { const n = N(ctx.createBiquadFilter()); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const osc = (type, f) => { const o = N(ctx.createOscillator(), true); o.type = type; o.frequency.value = f; return o; };
    this.make = { gain, filter, osc };

    // one noise source for everything that hisses
    const air = (this.air = N(ctx.createBufferSource(), true)); air.buffer = noise; air.loop = true;

    // ---- the exhaust's colour: both the made engine and the recorded loop (exhaust.js) go through it
    const c = (this.colour = { in: gain(1), low: filter('lowshelf', 185, 0.7), mid: filter('peaking', 390, 0.84), drive: gain(1.3), clip: N(ctx.createWaveShaper()), top: filter('lowpass', 4800, 0.56), dc: filter('highpass', 22, 0.7), output: gain(0) });
    c.clip.curve = Float32Array.from({ length: 2049 }, (_, i) => Math.tanh((i - 1024) / 512));
    c.clip.oversample = '2x';
    c.in.connect(c.low); c.low.connect(c.mid); c.mid.connect(c.drive); c.drive.connect(c.clip); c.clip.connect(c.top); c.top.connect(c.dc); c.dc.connect(c.output); c.output.connect(out); // (dc: the clipper leaves a little DC on an uneven wave)

    // ---- your own engine
    const e = (this.engine = {
      on: osc('sine', 10), off: osc('sine', 10), onGain: gain(0), offGain: gain(0), cut: gain(1), howl: filter('peaking', 600, 1.4), tone: filter('lowpass', 1200, 1.2),
      dc: filter('highpass', 20, 0.7), level: gain(0),
      intake: filter('bandpass', 600, 0.9), chop: gain(0.55), pulse: osc('sine', 40), pulseDepth: gain(0.45), breath: gain(0),
      stutter: osc('square', 15), soft: filter('lowpass', 55, 0.5), stutterDepth: gain(0)
    });
    e.on.connect(e.onGain); e.off.connect(e.offGain); e.onGain.connect(e.cut); e.offGain.connect(e.cut);
    e.cut.connect(e.howl); e.howl.connect(e.tone); e.tone.connect(e.dc); e.dc.connect(e.level); e.level.connect(c.in);
    air.connect(e.intake); e.intake.connect(e.chop); e.chop.connect(e.breath); e.breath.connect(e.cut);
    e.pulse.connect(e.pulseDepth); e.pulseDepth.connect(e.chop.gain); // the air is drawn in once per firing
    e.stutter.connect(e.soft); e.soft.connect(e.stutterDepth); e.stutterDepth.connect(e.cut.gain); // soft edges: a stutter, not clicks

    // ---- turbo
    const t = (this.turbo = { tone: osc('sine', 2600), toneGain: gain(0), hiss: filter('bandpass', 3000, 2.2), hissGain: gain(0) });
    t.tone.connect(t.toneGain); t.toneGain.connect(out); air.connect(t.hiss); t.hiss.connect(t.hissGain); t.hissGain.connect(out);

    // ---- tyres and wind
    const y = (this.tyres = {
      scrub: filter('bandpass', 360, 1.1), scrubGain: gain(0), squeal: filter('bandpass', 1100, 14), squealUp: filter('bandpass', 1650, 16), squealGain: gain(0), upGain: gain(0),
      howl: filter('bandpass', 230, 2.2), howlGain: gain(0), wobble: osc('sine', 6.3), wobbleDepth: gain(0), top: filter('lowpass', 3400, 0.7), bus: gain(0.9)
    });
    for (const [f, g] of [[y.scrub, y.scrubGain], [y.squeal, y.squealGain], [y.squealUp, y.upGain], [y.howl, y.howlGain]]) { air.connect(f); f.connect(g); g.connect(y.top); }
    y.wobble.connect(y.wobbleDepth); y.wobbleDepth.connect(y.squeal.frequency); // a held squeal wavers a little
    y.top.connect(y.bus); y.bus.connect(out);
    const w = (this.wind = { tone: filter('lowpass', 300, 0.6), gain: gain(0) });
    air.connect(w.tone); w.tone.connect(w.gain); w.gain.connect(out);

    // ---- the other cars
    this.others = [];
    for (let i = 0; i < OTHERS; i++) {
      const v = { osc: osc('sine', 10), tone: filter('lowpass', 900, 1), gain: gain(0), pan: ctx.createStereoPanner ? N(ctx.createStereoPanner()) : null, id: null, key: null };
      v.osc.connect(v.tone); v.tone.connect(v.gain);
      if (v.pan) { v.gain.connect(v.pan); v.pan.connect(out); } else v.gain.connect(out);
      this.others.push(v);
    }
    this.fixed = this.nodes.size;
    for (const s of this.sources) s.start();
    this.key = null; this.pending = null;
  }
  /** How many audio nodes of this rig exist now (the fixed graph plus blow-offs still sounding). */
  get live() { return this.nodes.size; }

  wave(recipe, layer, count) {
    const id = recipe.key + ':' + layer + ':' + count;
    if (!this.waves.has(id)) { const { real, imag } = harmonics(recipe, layer, count); this.waves.set(id, this.ctx.createPeriodicWave(real, imag)); }
    return this.waves.get(id);
  }
  /**
   * Your car changed: the two oscillators take its tables. No node is made. A sounding engine first drops to silence
   * (30 ms), then the waves are swapped (setEngine does it), so the change of waveform is never heard as a click.
   */
  setCar(recipe) {
    if ((this.pending ?? this).key === recipe.key) return;
    if (this.key === null) return this.take(recipe);
    this.pending = recipe;
    this.swapAt = this.ctx.currentTime + 0.03;
    this.engine.level.gain.setTargetAtTime(0, this.ctx.currentTime, 0.006);
  }
  take(recipe) {
    this.key = recipe.key; this.pending = null;
    this.engine.on.setPeriodicWave(this.wave(recipe, 'on', HARMONICS));
    this.engine.off.setPeriodicWave(this.wave(recipe, 'off', HARMONICS));
  }
  /** Your own engine for this frame: m from voice.engineMix, level 0 (a recorded car, or silence) to 1, stutter from voice.limiterStutter, dip: the shift's cut 0..1. */
  setEngine(m, level, stutter, dip = 1) {
    const e = this.engine, now = this.ctx.currentTime, set = (p, v, t = 0.03) => p.setTargetAtTime(v, now, t);
    if (this.pending) {
      if (now < this.swapAt) return;
      this.take(this.pending);
    }
    set(e.on.frequency, m.hz); set(e.off.frequency, m.hz); set(e.pulse.frequency, m.fireHz);
    set(e.onGain.gain, m.on, 0.025); set(e.offGain.gain, m.off, 0.025);
    set(e.tone.frequency, m.cutoff, 0.05); set(e.tone.Q, m.q, 0.1);
    set(e.howl.frequency, m.howlHz, 0.05); set(e.howl.gain, m.howlDb, 0.08);
    set(e.intake.frequency, m.intakeHz, 0.06); set(e.breath.gain, m.intake, 0.04);
    set(e.stutter.frequency, stutter.hz, 0.05); set(e.stutterDepth.gain, stutter.depth, 0.012); set(e.cut.gain, (1 - stutter.depth) * dip, 0.012);
    set(e.level.gain, m.gain * level * 0.17, 0.04);
  }
  /** The pipe: p = { low, midHz, mid, drive, top, out } (exhaust.js knows the three pipes). */
  setColour(p) {
    const c = this.colour, now = this.ctx.currentTime, set = (q, v, t = 0.04) => q.setTargetAtTime(v, now, t);
    set(c.low.gain, p.low); set(c.mid.frequency, p.midHz); set(c.mid.gain, p.mid); set(c.drive.gain, p.drive); set(c.top.frequency, p.top); set(c.output.gain, p.out, 0.012);
  }
  /** w from voice.whistle (or null: no turbo). */
  setTurbo(w) {
    const t = this.turbo, now = this.ctx.currentTime;
    t.toneGain.gain.setTargetAtTime(w ? w.gain : 0, now, 0.06); t.hissGain.gain.setTargetAtTime(w ? w.hiss : 0, now, 0.06);
    if (w) { t.tone.frequency.setTargetAtTime(w.hz, now, 0.08); t.hiss.frequency.setTargetAtTime(w.hissHz, now, 0.08); }
  }
  /** The blow-off valve: a short breath of noise that falls in pitch. Its nodes go when it has ended. */
  blowOff(strength, big = false) {
    if (!(strength > 0)) return;
    const ctx = this.ctx, now = ctx.currentTime, N = this.N;
    const src = N(ctx.createBufferSource(), true), vent = N(ctx.createBiquadFilter()), g = N(ctx.createGain());
    src.buffer = this.noiseBuffer; vent.type = 'bandpass'; vent.Q.value = 0.9; vent.frequency.value = big ? 2700 : 3600;
    src.connect(vent); vent.connect(g); g.connect(this.out);
    g.gain.value = 0;
    g.gain.linearRampToValueAtTime(strength * 0.25, now + 0.009);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (big ? 0.44 : 0.27));
    vent.frequency.exponentialRampToValueAtTime(780, now + 0.22);
    src.onended = () => { this.sources.delete(src); for (const n of [src, vent, g]) { n.disconnect(); this.nodes.delete(n); } };
    src.start(now, Math.random()); src.stop(now + 0.46);
  }
  /** One short car horn (two tones a third apart), level 0..1. Its nodes go when it has ended. */
  horn(level = 1) {
    const l = Math.min(1, Math.max(0, level));
    if (!l) return;
    const ctx = this.ctx, now = ctx.currentTime, N = this.N, made = [];
    const tone = N(ctx.createBiquadFilter()), g = N(ctx.createGain());
    tone.type = 'lowpass'; tone.frequency.value = 2400; tone.Q.value = 0.7;
    tone.connect(g); g.connect(this.out);
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.11 * l, now, 0.008); g.gain.setTargetAtTime(0, now + 0.32, 0.02); // soft edges, a third of a second
    for (const hz of [415, 523]) {
      const o = N(ctx.createOscillator(), true); o.type = 'sawtooth'; o.frequency.value = hz;
      o.connect(tone); made.push(o);
    }
    made[0].onended = () => { for (const n of [...made, tone, g]) { n.disconnect(); this.nodes.delete(n); this.sources.delete(n); } };
    for (const o of made) { o.start(now); o.stop(now + 0.5); }
  }
  /** m from voice.tyreMix, w from voice.wind; level scales both (0 in the garage). */
  setRoad(m, w, level = 1) {
    const y = this.tyres, now = this.ctx.currentTime, set = (p, v, t = 0.05) => p.setTargetAtTime(v, now, t);
    set(y.scrubGain.gain, m.scrub * level); set(y.scrub.frequency, m.scrubHz, 0.08);
    set(y.squealGain.gain, m.squeal * 2 * level, 0.04); set(y.upGain.gain, m.squeal * 0.8 * level, 0.04); // (a narrow band lets little through)
    set(y.squeal.frequency, m.squealHz, 0.07); set(y.squealUp.frequency, m.squealHz * 1.5, 0.07); set(y.squeal.Q, m.squealQ, 0.1);
    set(y.wobbleDepth.gain, m.squealHz * 0.02, 0.1);
    set(y.howlGain.gain, m.howl * level, 0.07); set(y.howl.frequency, m.howlHz, 0.08);
    set(this.wind.gain.gain, w.gain * level, 0.15); set(this.wind.tone.frequency, w.hz, 0.15);
  }
  /**
   * The other cars heard now: list of { id, recipe, mix (voice.cheapMix), gain, pan }, at most OTHERS. A car keeps its voice
   * while it is in the list; a voice whose car left fades out and is free for the next.
   */
  setOthers(list) {
    const now = this.ctx.currentTime, keep = new Set(list.map((o) => o.id));
    for (const v of this.others) if (v.id !== null && !keep.has(v.id)) { v.id = null; v.gain.gain.setTargetAtTime(0, now, 0.05); }
    for (const o of list.slice(0, OTHERS)) {
      let v = this.others.find((x) => x.id === o.id);
      if (!v) { v = this.others.find((x) => x.id === null); if (!v) continue; v.id = o.id; }
      if (v.key !== o.recipe.key) { v.key = o.recipe.key; v.osc.setPeriodicWave(this.wave(o.recipe, 'on', CHEAP_HARMONICS)); }
      v.osc.frequency.setTargetAtTime(o.mix.hz, now, 0.04); v.tone.frequency.setTargetAtTime(o.mix.cutoff, now, 0.06);
      v.gain.gain.setTargetAtTime(o.mix.gain * o.gain * 0.3, now, 0.06);
      if (v.pan) v.pan.pan.setTargetAtTime(o.pan, now, 0.1);
    }
  }
  get heard() { return this.others.filter((v) => v.id !== null).length; }
  /** Everything made here falls silent (pause, mute); the graph stays. */
  silence() {
    const now = this.ctx.currentTime, z = (p) => p.setTargetAtTime(0, now, 0.03), y = this.tyres;
    for (const p of [this.engine.level.gain, this.engine.breath.gain, this.turbo.toneGain.gain, this.turbo.hissGain.gain, y.scrubGain.gain, y.squealGain.gain, y.upGain.gain, y.howlGain.gain, this.wind.gain.gain]) z(p);
    this.setOthers([]);
  }
  /** Takes the whole graph apart. */
  dispose() {
    for (const s of this.sources) { try { s.stop(); } catch { /* never started */ } }
    for (const n of this.nodes) n.disconnect();
    this.nodes.clear(); this.sources.clear(); this.waves.clear(); this.others = [];
  }
}
