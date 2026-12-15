// The composer of the game's radio: three stations, each a set of rules (tempo, key, chords, drum patterns, a way to move its melody), no recordings and no
// tune taken from anywhere. Pure (GAME-02): a station, a bar number, an intensity (0 to 1) and a seed always give the same notes, so a bar can be tested
// and is heard the same on every device. The player of these notes is view/sound/radio.js.
//
// A note: { at, len } in sixteenths of the bar (at: 0 to below 16, swing included), voice, midi (0 for drums), vel (0 to 1).
// Density only grows with intensity: every possible note of a bar has a fixed threshold, and it sounds when the intensity has reached it.
import { mulberry32 } from './rng.js';

const MINOR = [0, 2, 3, 5, 7, 8, 10],
  DORIAN = [0, 2, 3, 5, 7, 9, 10],
  MAJOR = [0, 2, 4, 5, 7, 9, 11];

// Patterns are one character for each sixteenth: '.' never, '0' to '9' the intensity (in tenths) from which the note sounds.
export const STATIONS = [
  {
    id: 'night',
    name: 'Night Line',
    bpm: 152,
    swing: 0,
    root: 45,
    scale: MINOR,
    chords: [[0, 5, 2, 6], [3, 6, 0, 4]], // scale steps, one chord a bar; the two halves of sixteen bars
    tones: 3,
    drums: {
      kick: '0...0...0...0...',
      clap: '....2.......2...',
      hat: '..1...1...1...1.',
      tick: '5.6.5.6.5.6.5.66'
    },
    bass: { steps: '..0...0...0...0.', more: '...3...3...3...3', len: 1.5, jump: [0, 7], vel: 0.8 },
    pad: { at: 0.0, len: 15.5, vel: 0.5 },
    stab: { steps: '4..4..4...4..4..', len: 1.4, vel: 0.55 },
    arp: { steps: '6666666666666666', len: 0.9, vel: 0.4, octave: 2 },
    lead: { steps: '7..8..7.8.7..9.8', len: 2, vel: 0.6, octave: 2, leap: 3 },
    fill: 'clap'
  },
  {
    id: 'city',
    name: 'City Warm',
    bpm: 108,
    swing: 0.12,
    root: 40,
    scale: DORIAN,
    chords: [[0, 3, 0, 3], [5, 4, 1, 4]],
    tones: 4,
    drums: {
      kick: '0.....0...0..3..',
      clap: '....0.......0...',
      hat: '1.1.1.1.1.1.1.1.',
      tick: '.5.6.5.7.5.6.5.7'
    },
    bass: { steps: '0..0..1...0..2..', more: '.......4..4....4', len: 1.2, jump: [0, 7, 4, 2], vel: 0.95 },
    pad: { at: 0.2, len: 14, vel: 0.36 },
    stab: { steps: '..3...5...3..6..', len: 0.8, vel: 0.6 },
    arp: { steps: '7.8.7..87.8.7..8', len: 0.7, vel: 0.36, octave: 2 },
    lead: { steps: '6..7..6...8.6.9.', len: 1.6, vel: 0.5, octave: 2, leap: 2 },
    fill: 'tick'
  },
  {
    id: 'calm',
    name: 'Low Tide',
    bpm: 78,
    swing: 0.2,
    root: 41,
    scale: MAJOR,
    chords: [[3, 2, 1, 0], [5, 1, 3, 4]],
    tones: 4,
    drums: {
      kick: '1......3..2.....',
      clap: '....2.......2...',
      hat: '3.3.3.3.3.3.3.3.',
      tick: '.......7...8...7'
    },
    bass: { steps: '0.........1.....', more: '......5.......6.', len: 5, jump: [0, 4], vel: 0.8 },
    pad: { at: 0.0, len: 14.5, vel: 0.6 },
    stab: { steps: '......5......6..', len: 2, vel: 0.36 },
    arp: { steps: '..7...8...7...8.', len: 2, vel: 0.3, octave: 2 },
    lead: { steps: '0...4.0...5.2...', len: 3.4, vel: 0.46, octave: 2, leap: 1 },
    fill: 'hat'
  }
];

const clamp01 = (v) => Math.min(1, Math.max(0, v || 0));
/** The note of a scale step (steps past the seventh go on in the next octave). */
export const pitch = (st, step) => st.root + 12 * Math.floor(step / 7) + st.scale[((step % 7) + 7) % 7];
const random = (seed, station, bar, voice) => mulberry32((seed * 7919 + station * 104729 + bar * 1299709 + voice * 15485863) >>> 0);
export const chordOf = (st, bar) => st.chords[(bar >> 3) & 1][bar & 3];

/** The notes of one bar, sorted by their moment. */
export function composeBar(station, bar, intensity, seed = 1) {
  const st = STATIONS[station],
    x = clamp01(intensity),
    chord = chordOf(st, bar),
    notes = [];
  // the threshold of a step, or null; a note that has just joined is soft and comes forward as the intensity goes on rising
  const level = (c) => (c === '.' || c === undefined || x < c / 10 ? 0 : c === '0' ? 1 : 0.55 + 0.45 * clamp01((x - c / 10) * 6));
  const add = (step, len, voice, midi, vel) => notes.push({ at: step + (step % 2 ? st.swing * 2 : 0), len, voice, midi, vel: Math.min(1, vel) });

  let r = random(seed, station, bar, 1);
  for (const [voice, line] of Object.entries(st.drums))
    for (let i = 0; i < 16; i++) {
      const shade = 0.82 + 0.18 * r(),
        k = level(line[i]);
      if (k) add(i, 1, voice, 0, k * shade * (i % 4 ? 0.85 : 1));
    }
  if (bar % 8 === 7) for (let i = 13; i < 16; i++) if (level('4')) add(i, 1, st.fill, 0, level('4') * (0.35 + 0.12 * (i - 12))); // the small fill at the end of eight bars

  r = random(seed, station, bar & 3, 2);
  for (let i = 0; i < 16; i++) {
    const jump = st.bass.jump[i < 2 ? 0 : Math.floor(r() * st.bass.jump.length)],
      k = level(st.bass.steps[i]) || level(st.bass.more[i]);
    if (k) add(i, st.bass.len, 'bass', pitch(st, chord + jump) - (chord + jump > 6 ? 12 : 0), k * st.bass.vel);
  }

  const tones = Array.from({ length: st.tones }, (_, i) => pitch(st, chord + 2 * i + 7) - (chord > 3 ? 12 : 0));
  if (x >= st.pad.at) for (const m of tones) add(0, st.pad.len, 'pad', m, st.pad.vel);
  for (let i = 0; i < 16; i++) {
    const k = level(st.stab.steps[i]);
    if (k) for (const m of tones) add(i, st.stab.len, 'stab', m, k * st.stab.vel);
  }

  r = random(seed, station, bar & 1, 3);
  const turn = r() < 0.5 ? 1 : st.tones - 1;
  for (let i = 0; i < 16; i++) {
    const k = level(st.arp.steps[i]);
    if (k) add(i, st.arp.len, 'arp', pitch(st, chord + 2 * ((i * turn) % st.tones) + 7 * st.arp.octave), k * st.arp.vel * (i % 4 ? 0.75 : 1));
  }

  // The melody walks the scale in small steps and stands on a tone of the chord on every beat. Its motif is drawn for two bars and comes back inside the
  // eight, so it is heard as a tune; the next eight bars have another one.
  r = random(seed, station, (bar >> 3) * 2 + (bar & 1), 4);
  let step = 2 * Math.floor(r() * 3);
  for (let i = 0; i < 16; i++) {
    const move = Math.round((r() * 2 - 1) * st.lead.leap);
    step = Math.min(8, Math.max(-2, step + move));
    if (i % 4 === 0) step = 2 * Math.round(step / 2);
    const k = level(st.lead.steps[i]);
    if (k) add(i, st.lead.len, 'lead', pitch(st, chord + step + 7 * st.lead.octave) - (chord > 3 ? 12 : 0), k * st.lead.vel);
  }
  return notes.sort((a, b) => a.at - b.at);
}

/** How hard the driving is (0 to 1): speed in m/s, the car's angle to its way in radians, the combo, the metres to the nearest rival (Infinity alone). */
export function driveIntensity({ speed = 0, angle = 0, combo = 1, gap = Infinity }) {
  const pace = clamp01(speed / 42),
    drift = speed > 5 ? clamp01((Math.abs(angle) - 0.08) / 0.55) : 0,
    chain = clamp01((combo - 1) / 4),
    fight = speed > 5 ? clamp01((26 - gap) / 20) : 0;
  return clamp01(0.5 * pace + 0.32 * drift + 0.24 * chain + 0.2 * fight);
}
/** The slow level behind the moment: up within seconds, down much more slowly, so a straight between two corners does not empty the music. */
export const follow = (level, target, dt) => level + (target - level) * (1 - Math.exp(-dt / (target > level ? 1.6 : 6)));
/** What the next bar is played with: at most about one layer more or less than the bar before. */
export const nextBar = (played, level) => played + Math.min(0.14, Math.max(-0.1, clamp01(level) - played));
