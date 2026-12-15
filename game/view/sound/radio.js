// The player of the game's radio: turns the notes of sim/radio.js into sound with the browser's own oscillators and noise. It schedules a little ahead on the
// audio clock, so a slow frame is not heard, and asks for the next bar only when that bar is due: the driving changes the music on the bar line, never inside it.
// It plays into the game's one volume (exhaust.js), and as that clock stands still in pause, when muted and in a hidden tab, so does the music.
import { STATIONS, composeBar, nextBar } from '../../sim/radio.js';

const AHEAD = 0.4; // seconds scheduled in front of the clock
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
// The sound of a station: the waves of its voices, how bright each is (Hz), the tone of everything, the echo, how far the kick pushes the chords down, the level.
const TONE = {
  night: { bass: ['sawtooth', 900], pad: ['sawtooth', 1500], stab: ['sawtooth', 3400], arp: ['square', 3000], lead: ['sawtooth', 5200], all: 15000, echo: 0.3, duck: 0.45, kick: 1, gain: 0.5 },
  city: { bass: ['sawtooth', 620], pad: ['triangle', 1800], stab: ['square', 2100], arp: ['triangle', 4200], lead: ['square', 2500], all: 12000, echo: 0.18, duck: 0.8, kick: 0.85, gain: 0.62 },
  calm: { bass: ['sine', 500], pad: ['triangle', 950], stab: ['triangle', 1400], arp: ['sine', 2600], lead: ['triangle', 1700], all: 3400, echo: 0.34, duck: 0.85, kick: 0.7, gain: 0.8 }
};

/** One station on one audio context (a live one, or an offline one for a test). Call schedule() again and again; stop() fades it out. */
export class Station {
  constructor(ctx, out, index, { seed = 1, level = 0, start = ctx.currentTime + 0.1 } = {}) {
    const st = STATIONS[index],
      tone = TONE[st.id],
      make = (type, set = {}) => {
        const n = ctx['create' + type]();
        for (const [k, v] of Object.entries(set)) n[k].value = v;
        return n;
      };
    Object.assign(this, { ctx, index, seed, tone, played: level, bar: 0, barAt: start, step: 60 / st.bpm / 4, queue: [] });
    this.end = make('Gain', { gain: tone.gain });
    const limit = make('DynamicsCompressor', { threshold: -15, knee: 8, ratio: 8, attack: 0.004, release: 0.16 }),
      all = make('BiquadFilter', { frequency: tone.all });
    this.mix = make('Gain', { gain: 0.5 });
    this.mix.connect(all).connect(limit).connect(this.end).connect(out);
    this.soft = make('Gain'); // chords and bass: the kick pushes them down for a moment
    this.soft.connect(this.mix);
    this.send = make('Gain', { gain: tone.echo }); // an echo of three sixteenths
    const echo = ctx.createDelay(1),
      back = make('Gain', { gain: 0.34 });
    echo.delayTime.value = this.step * 3;
    this.send.connect(echo).connect(this.mix);
    echo.connect(back).connect(echo);
    this.noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    let a = 1;
    for (let i = 0; i < d.length; i++) d[i] = ((a = Math.imul(a, 48271) >>> 0) / 2147483648) - 1;
  }
  /** Plans everything up to `until` (seconds of the audio clock); level: the intensity the next bars move to. */
  schedule(until, level) {
    for (;;) {
      if (!this.queue.length) {
        if (this.barAt > until) return;
        this.played = nextBar(this.played, level);
        this.queue = composeBar(this.index, this.bar++, this.played, this.seed).map((n) => ({ ...n, time: this.barAt + n.at * this.step }));
        this.barAt += 16 * this.step;
      }
      while (this.queue.length && this.queue[0].time <= until) {
        const n = this.queue.shift();
        if (n.time >= this.ctx.currentTime) this.play(n); // a note that is already over (the page was held up) is left out, the beat stays
      }
      if (this.queue.length) return;
    }
  }
  play(n) {
    if (n.midi) this.tune(n);
    else this.drum(n);
  }
  envelope(t, peak, rise, hold, fall) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + rise);
    g.gain.setValueAtTime(peak, t + rise + hold);
    g.gain.exponentialRampToValueAtTime(0.0008, t + rise + hold + fall);
    g.gain.linearRampToValueAtTime(0, t + rise + hold + fall + 0.01);
    return g;
  }
  tune({ time: t, len, voice, midi, vel }) {
    const { ctx, tone } = this,
      [wave, bright] = tone[voice],
      long = len * this.step,
      slow = voice === 'pad',
      rise = slow ? Math.min(0.25, long * 0.2) : 0.006,
      hold = Math.max(0, slow ? long * 0.6 : long * 0.35),
      fall = slow ? long * 0.3 : Math.max(0.08, long * 0.75),
      peak = vel * { bass: 0.62, pad: 0.13, stab: 0.17, arp: 0.24, lead: 0.34 }[voice],
      f = ctx.createBiquadFilter(),
      g = this.envelope(t, peak, rise, hold, fall);
    f.frequency.setValueAtTime(bright * (0.7 + 0.6 * vel), t);
    if (!slow) f.frequency.exponentialRampToValueAtTime(Math.max(180, bright * 0.4), t + rise + hold + fall);
    f.Q.value = voice === 'bass' ? 3 : 1;
    for (const cents of slow || voice === 'lead' ? [-6, 6] : [0]) {
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.value = hz(midi);
      o.detune.value = cents;
      o.connect(f);
      o.start(t);
      o.stop(t + rise + hold + fall + 0.02);
    }
    f.connect(g).connect(voice === 'bass' || slow || voice === 'stab' ? this.soft : this.mix);
    if (voice === 'lead' || voice === 'arp') g.connect(this.send);
  }
  drum({ time: t, voice, vel }) {
    const { ctx, tone } = this;
    if (voice === 'kick') {
      const o = ctx.createOscillator();
      o.frequency.setValueAtTime(150, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.09);
      o.connect(this.envelope(t, vel * tone.kick, 0.002, 0.03, 0.2)).connect(this.mix);
      o.start(t);
      o.stop(t + 0.26);
      this.soft.gain.setValueAtTime(tone.duck, t);
      this.soft.gain.linearRampToValueAtTime(1, t + this.step * 1.9);
      return;
    }
    const s = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      [type, freq, peak, fall] = { clap: ['bandpass', 1700, 0.75, 0.15], hat: ['highpass', 7000, 0.22, 0.06], tick: ['highpass', 8500, 0.14, 0.03] }[voice];
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = 0.8;
    const g = this.envelope(t, vel * peak, 0.001, 0.004, fall);
    s.connect(f).connect(g).connect(this.mix);
    s.start(t, (this.bar * 0.037 + vel * 0.11) % 0.25, fall + 0.05);
  }
  stop() {
    const t = this.ctx.currentTime;
    this.end.gain.setTargetAtTime(0, t, 0.08);
    setTimeout(() => this.end.disconnect(), 900);
  }
}

/** The radio of the page. out(): { ctx, out } of the game's sound, or null before the player has touched the page. */
export function radio(out, { seed = 1 } = {}) {
  let wish = 0, // 0 off, 1 to 3 a station
    level = 0,
    playing = null,
    timer = 0;
  function tick() {
    const to = out();
    if (!to || !wish || to.ctx.state !== 'running') return;
    playing ??= new Station(to.ctx, to.out, wish - 1, { seed, level });
    playing.schedule(to.ctx.currentTime + AHEAD, level);
  }
  return {
    /** Switches to a station (0: off). */
    tune(n) {
      if (n === wish) return;
      wish = n;
      playing?.stop();
      playing = null;
      clearInterval(timer);
      if (wish) timer = setInterval(tick, 80);
    },
    /** The intensity the driving asks for (0 to 1). */
    level(v) {
      level = v;
    },
    get station() { return wish; }
  };
}
