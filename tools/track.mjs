// The Sakura pass as a track file for the server (docs/PLAN-SAKURA-ONLINE.md slice 1): the loop's length, 8 gates across the road, 8 grid slots,
// the bounds and the centre line, all taken from road.js. The server reads track.json as a RaceTrack (the fields of the old maps' files), so the
// laps it counts are laps of the road the page draws. Run it to write the file again after the road changed:
//   node tools/track.mjs
// track.test.mjs fails when the committed file is not what this script writes.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { frame, lengthM, roadWidth, route } from '../game/sim/road.js';

export const MAP_ID = 20, START_S = 23, GATES = 8, LAPS = 3;
const GATE_HALF = 12;          // half a gate, m: wider than the road (3.1 m each side), so a wide line through a corner still counts
const ROW_FIRST = 1.5, ROW_STEP = 7, SLOT_X = 1.55;   // the grid: rows of two behind the line, 7 m apart, one car on each lane
const CENTRE = 256, MARGIN = 30;   // the bounds: the road plus 30 m, inside the box of the pass's relay (PassEndpoint.Options)

const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000, r4 = (v) => Math.round(v * 10000) / 10000;

/** The road at `s`, flat: the point, the direction of travel and the right-hand side as unit vectors on the ground. */
function flat(s) {
  const f = frame(s), n = Math.hypot(f.f.x, f.f.z), fx = f.f.x / n, fz = f.f.z / n;
  return { x: f.p.x, z: f.p.z, fx, fz, rx: -fz, rz: fx };
}

export function build() {
  const gates = Array.from({ length: GATES }, (_, i) => {
    const s = START_S + (i * lengthM) / GATES, c = flat(s);
    return { s: r2(s), a: [r2(c.x - c.rx * GATE_HALF), r2(c.z - c.rz * GATE_HALF)], b: [r2(c.x + c.rx * GATE_HALF), r2(c.z + c.rz * GATE_HALF)], d: [r3(c.fx), r3(c.fz)] };
  });
  // slot 0 is the front right, 1 the front left, then row by row; `s` and `side` are what the page's place() takes, x, z, h what the wire carries (h = atan2(dx, dz))
  const grid = Array.from({ length: 8 }, (_, i) => {
    const s = START_S - ROW_FIRST - Math.floor(i / 2) * ROW_STEP, side = i % 2 ? -SLOT_X : SLOT_X, c = flat(s);
    return { x: r2(c.x + c.rx * side), z: r2(c.z + c.rz * side), h: r4(Math.atan2(c.fx, c.fz)), s: r2(s), side };
  });
  // the centre line starts half a step after the line, so no point of it lies on a gate
  const centre = Array.from({ length: CENTRE }, (_, i) => { const c = flat(START_S + ((i + 0.5) * lengthM) / CENTRE); return [r2(c.x), r2(c.z)]; });
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of route) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
  x0 = Math.floor(x0 - MARGIN); x1 = Math.ceil(x1 + MARGIN); z0 = Math.floor(z0 - MARGIN); z1 = Math.ceil(z1 + MARGIN);
  return {
    id: MAP_ID, name: 'Sakura pass', laps: LAPS, closed: true,
    loopLength: r2(lengthM), halfWidth: r3(roadWidth / 2), startS: START_S,
    bounds: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]],
    gates, grid, centre,
  };
}

/** The file's text: one gate, slot and row of centre points a line, so a change of the road is a readable diff. */
export function text() {
  const t = build(), rows = (a, per = 1) => {
    const o = [];
    for (let i = 0; i < a.length; i += per) o.push('    ' + a.slice(i, i + per).map((v) => JSON.stringify(v)).join(', '));
    return '[\n' + o.join(',\n') + '\n  ]';
  };
  const head = ['id', 'name', 'laps', 'closed', 'loopLength', 'halfWidth', 'startS', 'bounds'].map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(t[k])}`);
  return '{\n' + [...head, `  "gates": ${rows(t.gates)}`, `  "grid": ${rows(t.grid)}`, `  "centre": ${rows(t.centre, 8)}`].join(',\n') + '\n}\n';
}

export const FILE = fileURLToPath(new URL('../game/data/track.json', import.meta.url));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  writeFileSync(FILE, text());
  console.log('wrote ' + FILE);
}
