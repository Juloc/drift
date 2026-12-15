// The meeting place as a picture: a paved car park on the mountain beside the pass, in the pass's own style
// and from the pass's own parts (its asphalt, guard rail, lamps, trees, rocks, glow and colours). What stands
// where comes from meet.json through meet-plan.js; nothing here decides how a car drives.
import { valley } from './valley.js';
import {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  max,
  min,
  clamp,
  mix,
  scene,
  camera,
  renderer,
  Batch,
  unlit,
  terrain,
  pavement,
  trunk,
  plant,
  scatter,
  glow,
  railProfile,
  railPost,
  railLamp
} from './world.js';

// The place's own dice, so building it does not move the pass's.
function dice(seed) {
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return { next, range: (a, b) => a + (b - a) * next(), pick: (list) => list[Math.floor(next() * list.length)] };
}
const paint = new T.MeshBasicMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1
});
// The pass's colours: its rail, kerb, lamps, chevron boards and rock.
const WHITE = 0xffebdc,
  CREAM = 0xffe6d0,
  PEACH = 0xffcbab,
  PINK = 0xff6d90,
  BLUSH = 0xff958b,
  ROSE = 0xd99097,
  WALL = 0xf3b5ab,
  DUSK = 0x9e7a97,
  SLATE = 0x716985,
  STONE = 0x75657c,
  PLUM = 0x512d45,
  DARK = 0x382636,
  NIGHT = 0x1d1322,
  AMBER = 0xffb237,
  GOLD = 0xffd564,
  TEAL = 0x4ab783,
  ROCK = [0x827694, 0xa47887, 0x957889, 0x716689, 0x926b84],
  GREEN = [0x90b84d, 0x83b85b, 0x78ae55, 0x8bbc53],
  RAIL = 0.24;

// Every sign of the place on one sheet, so all of them are one drawing. The words are drawn, never parsed.
const SHEET = 1024,
  regions = {
    gate: [0, 0, 1024, 188],
    board: [0, 196, 600, 408],
    garage: [608, 196, 416, 100],
    parking: [608, 304, 128, 128],
    v0: [744, 304, 90, 128],
    v1: [840, 304, 90, 128],
    v2: [934, 304, 90, 128],
    name: [0, 612, 720, 203]
  };
function sheet(words) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SHEET;
  const g = cv.getContext('2d');
  const panel = ([x, y, w, h], fill, edge) => {
    g.fillStyle = fill;
    g.fillRect(x, y, w, h);
    if (edge) {
      g.strokeStyle = edge;
      g.lineWidth = 8;
      g.strokeRect(x + 9, y + 9, w - 18, h - 18);
    }
  };
  const text = (s, x, y, px, fill, align = 'center', width) => {
    g.font = `700 ${px}px system-ui, "Segoe UI", sans-serif`;
    g.fillStyle = fill;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y, width);
  };
  // An arrow head pointing up, as on the pass's chevron boards.
  const chevron = (x, y, size, fill) => {
    g.fillStyle = fill;
    g.beginPath();
    for (const [dx, dy] of [
      [0, -0.5],
      [0.62, 0.12],
      [0.62, 0.5],
      [0, -0.1],
      [-0.62, 0.5],
      [-0.62, 0.12]
    ])
      g.lineTo(x + dx * size, y + dy * size);
    g.fill();
  };
  let [x, y, w, h] = regions.gate;
  panel(regions.gate, '#512d45', '#ff6d90');
  for (const side of [-1, 1]) for (let i = 0; i < 3; i++) chevron(x + w / 2 + side * (330 + i * 66), y + h / 2 + 4, 92, i === 0 ? '#ffe6d0' : '#ff6d90');
  text(words.toPass, x + w / 2, y + h / 2 + 6, 104, '#ffe6d0', 'center', 520);

  [x, y, w, h] = regions.board;
  panel(regions.board, '#3d2244', '#ff8fab');
  text(words.from, x + 44, y + 66, 46, '#ff9fbe', 'left', w - 88);
  g.fillStyle = '#ff8fab66';
  g.fillRect(x + 44, y + 102, w - 88, 4);
  words.rows.forEach(([title, note], i) => {
    const line = y + 158 + i * 86;
    chevron(x + 70, line, 40, '#ff6d90');
    text(title, x + 118, line, 54, '#ffe6d0', 'left', 300);
    text(note, x + w - 44, line + 4, 30, '#e9b7c9', 'right', 180);
  });

  panel(regions.garage, '#512d45');
  [x, y, w, h] = regions.garage;
  text(words.garage, x + w / 2, y + h / 2 + 4, 66, '#ffe6d0', 'center', w - 40);

  [x, y, w, h] = regions.parking;
  panel(regions.parking, '#ff6d90', '#ffe6d0');
  text('P', x + w / 2, y + h / 2 + 6, 96, '#ffe6d0');

  // The fronts of the vending machines: a lit window with two shelves of cans.
  [
    ['v0', '#ff6d90', ['#ff9fbe', '#ffd564', '#ffe6d0', '#ff6d90']],
    ['v1', '#ffb237', ['#ff958b', '#4ab783', '#ffd564', '#9e7a97']],
    ['v2', '#4ab783', ['#ffe6d0', '#80dca0', '#ff8fab', '#ffb237']]
  ].forEach(([id, tint, cans]) => {
    [x, y, w, h] = regions[id];
    panel(regions[id], '#fff6ec');
    g.fillStyle = tint;
    g.fillRect(x, y, w, 20);
    for (let row = 0; row < 2; row++)
      for (let i = 0; i < 4; i++) {
        g.fillStyle = cans[(i + row) % 4];
        g.fillRect(x + 9 + i * 19, y + 30 + row * 36, 13, 26);
        g.fillStyle = '#d9c2c4';
        g.fillRect(x + 6, y + 58 + row * 36, w - 12, 3);
      }
    g.fillStyle = '#382636';
    g.fillRect(x + 12, y + 104, w - 24, 16);
  });

  [x, y, w, h] = regions.name;
  panel(regions.name, '#ffe6d0', '#512d45');
  text('Sakura Pass', x + w / 2, y + 82, 92, '#512d45', 'center', w - 70);
  text(words.name, x + w / 2, y + 152, 42, '#d2456f', 'center', w - 70);

  const map = new T.CanvasTexture(cv);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy());
  return map;
}

/**
 * Builds the place and puts it into the scene. `p` is the plan of meet-plan.js, `words` the texts of the signs in the page's language.
 * Returns the root, `frame` (the line the camera, the sun and the petals follow), `stream` (full trees near the camera) and `far`.
 */
export function buildPlace(p, words) {
  const file = p.file,
    o = file.origin,
    L = file.level,
    f = new V(sin(file.yaw), 0, -cos(file.yaw)),
    r = new V(-f.z, 0, f.x),
    root = new T.Group(),
    { half, north: N0, south: S0, gate } = p,
    lane0 = file.ground.from,
    { range, pick, next } = dice(52817);
  // A point of the place: x across, s along, h above it.
  const at = (x, s, h = 0) => new V(o.x + r.x * x + f.x * s, L + h, o.z + r.z * x + f.z * s);
  // The world direction of a turn, and of its right-hand side.
  const ahead = (turn) => r.clone().multiplyScalar(sin(turn)).addScaledVector(f, cos(turn));
  const beside = (turn) => r.clone().multiplyScalar(cos(turn)).addScaledVector(f, -sin(turn));
  const rad = (deg) => (deg * PI) / 180;

  // Four parts, so the picture only draws the parts the camera sees: west and east, north and south.
  const middle = (N0 + S0) / 2,
    chunks = [0, 1, 2, 3].map((i) => ({
      solid: new Batch(),
      flat: new Batch(),
      group: new T.Group(),
      centre: at(i % 2 ? half / 2 : -half / 2, i < 2 ? (N0 + middle) / 2 : (middle + S0) / 2)
    })),
    part = (x, s) => chunks[(x < 0 ? 0 : 1) + (s < middle ? 0 : 2)];

  // ---- The asphalt: the pass's own surface, in lanes that mirror each other so no painted line of the
  // road's texture shows (as on the practice ground).
  const road = new Batch();
  const pave = (x0, x1, s0, s1, lanes) => {
    const wide = (x1 - x0) / lanes;
    for (let i = 0; i < lanes; i++) {
      const a = at(x0 + i * wide, s0),
        b = at(x0 + (i + 1) * wide, s0),
        c = at(x0 + (i + 1) * wide, s1),
        d = at(x0 + i * wide, s1),
        [u0, u1] = i % 2 ? [0.48, 0.2] : [0.2, 0.48],
        [v0, v1] = [s0 / 18, s1 / 18];
      road.tri(a, b, d, 0xffffff, [u0, v0, u1, v0, u0, v1]);
      road.tri(b, c, d, 0xffffff, [u1, v0, u1, v1, u0, v1]);
    }
  };
  const tunnel = N0 - 18;
  pave(-half, half, N0, S0, 16);
  pave(gate.from, gate.to, tunnel - 9, N0, 2);
  road.make(root, pavement);

  // ---- Paint on the asphalt.
  const lines = new Batch(),
    H = 0.012;
  const stroke = (x0, s0, x1, s1, wide, k) => {
    const n = Math.hypot(x1 - x0, s1 - s0);
    if (n < 1e-6) return; // a line of no length paints nothing (and would have no direction)
    const px = (-(s1 - s0) / n) * (wide / 2),
      ps = ((x1 - x0) / n) * (wide / 2);
    lines.quad(at(x0 - px, s0 - ps, H), at(x0 + px, s0 + ps, H), at(x1 + px, s1 + ps, H), at(x1 - px, s1 - ps, H), k);
  };
  const dashed = (x0, s0, x1, s1, wide, k, on = 1.6, off = 1.4) => {
    const n = Math.hypot(x1 - x0, s1 - s0);
    for (let d = 0; d < n; d += on + off) {
      const a = d / n,
        b = min(1, (d + on) / n);
      stroke(mix(x0, x1, a), mix(s0, s1, a), mix(x0, x1, b), mix(s0, s1, b), wide, k);
    }
  };
  const ring = (cx, cs, radius, wide, k, n = 72, every = 1) => {
    for (let i = 0; i < n; i++) {
      if (i % every) continue;
      const a = (i * TAU) / n,
        b = ((i + 1) * TAU) / n,
        q = (t, rr) => at(cx + rr * cos(t), cs + rr * sin(t), H);
      lines.quad(q(a, radius - wide / 2), q(a, radius + wide / 2), q(b, radius + wide / 2), q(b, radius - wide / 2), k);
    }
  };
  // An arrow on the ground, pointing along `turn`.
  const arrow = (x, s, turn, k, size = 1) => {
    const d = [sin(turn), cos(turn)],
      e = [cos(turn), -sin(turn)],
      q = (along, across) => at(x + d[0] * along * size + e[0] * across * size, s + d[1] * along * size + e[1] * across * size, H);
    lines.quad(q(-1.6, -0.16), q(-1.6, 0.16), q(0.5, 0.16), q(0.5, -0.16), k);
    lines.tri(q(0.4, -0.62), q(0.4, 0.62), q(1.6, 0), k);
  };

  // ---- Small builders for what stands on the place. A box looks along `turn`: `wide` across, `deep` along.
  const boxAt = (b, x, s, turn, wide, deep, h0, h1, k, top = k) => {
    const d = [sin(turn), cos(turn)],
      e = [cos(turn), -sin(turn)],
      c = (i, j, h) => at(x + (e[0] * wide * i + d[0] * deep * j) / 2, s + (e[1] * wide * i + d[1] * deep * j) / 2, h);
    b.quad(c(-1, -1, h0), c(1, -1, h0), c(1, -1, h1), c(-1, -1, h1), k);
    b.quad(c(1, -1, h0), c(1, 1, h0), c(1, 1, h1), c(1, -1, h1), k);
    b.quad(c(1, 1, h0), c(-1, 1, h0), c(-1, 1, h1), c(1, 1, h1), k);
    b.quad(c(-1, 1, h0), c(-1, -1, h0), c(-1, -1, h1), c(-1, 1, h1), k);
    b.quad(c(-1, -1, h1), c(1, -1, h1), c(1, 1, h1), c(-1, 1, h1), top);
  };
  // A flat piece on the front of something that looks along `turn`: `out` in front of (x, s), from u0 to u1 across.
  const face = (b, x, s, turn, out, u0, u1, h0, h1, k) => {
    const d = [sin(turn), cos(turn)],
      e = [cos(turn), -sin(turn)],
      q = (u, h) => at(x + d[0] * out + e[0] * u, s + d[1] * out + e[1] * u, h);
    b.quad(q(u0, h0), q(u1, h0), q(u1, h1), q(u0, h1), k);
  };
  const up = (x, s, h) => at(x, s, h);
  // The signs: one mesh with the sheet as its picture.
  const signPos = [],
    signUv = [];
  const sign = (id, x, s, turn, out, wide, h0, h1) => {
    const [rx, ry, rw, rh] = regions[id],
      d = [sin(turn), cos(turn)],
      e = [-cos(turn), sin(turn)], // the reader's right
      q = (u, h) => at(x + d[0] * out + e[0] * u, s + d[1] * out + e[1] * u, h),
      [u0, u1, v0, v1] = [rx / SHEET, (rx + rw) / SHEET, 1 - (ry + rh) / SHEET, 1 - ry / SHEET],
      a = q(-wide / 2, h0),
      b = q(wide / 2, h0),
      c = q(wide / 2, h1),
      e2 = q(-wide / 2, h1);
    for (const [v, u, w] of [
      [a, u0, v0],
      [b, u1, v0],
      [e2, u0, v1],
      [b, u1, v0],
      [c, u1, v1],
      [e2, u0, v1]
    ]) {
      signPos.push(v.x, v.y, v.z);
      signUv.push(u, w);
    }
  };

  // A tall lamp leaning over the place, as on the practice ground.
  const lamp = (x, s, turn, reach = 1.8) => {
    const c = part(x, s),
      tip = (h) => at(x + sin(turn) * reach, s + cos(turn) * reach, h);
    trunk(c.solid, up(x, s, -0.05), up(x, s, 0.3), 0.2, 0.14, STONE, 7);
    trunk(c.solid, up(x, s, 0.3), up(x, s, 5.4), 0.085, 0.06, SLATE, 7);
    trunk(c.solid, up(x, s, 5.4), tip(5.9), 0.05, 0.04, SLATE, 6);
    trunk(c.flat, tip(5.92), tip(5.7), 0.24, 0.3, GOLD, 6);
    glow(c.group, tip(5.66), 4.2, 0xffa24a, 0.7);
  };

  // ---- The bays: lines, a wheel stop each.
  for (const row of file.rows) {
    const turn = rad(row.turn),
      d = [sin(turn), cos(turn)],
      e = [cos(turn), -sin(turn)],
      { wide, long } = file.bay,
      step = [row.dx, row.ds],
      // the bays lie side by side along `step`; their lines run along the cars
      line = (n) => {
        const cx = row.x + step[0] * (n - 0.5),
          cs = row.s + step[1] * (n - 0.5);
        stroke(cx - (d[0] * long) / 2, cs - (d[1] * long) / 2, cx + (d[0] * long) / 2, cs + (d[1] * long) / 2, 0.13, WHITE);
        // a short bar across the open end
        const ox = cx - (d[0] * long) / 2,
          os = cs - (d[1] * long) / 2;
        stroke(ox - e[0] * 0.45, os - e[1] * 0.45, ox + e[0] * 0.45, os + e[1] * 0.45, 0.13, WHITE);
      };
    for (let n = 0; n <= row.count; n++) line(n);
    for (let n = 0; n < row.count; n++) {
      const x = row.x + step[0] * n,
        s = row.s + step[1] * n;
      boxAt(part(x, s).solid, x + d[0] * 2.5, s + d[1] * 2.5, turn, 1.9, 0.24, 0, 0.13, n % 2 ? CREAM : BLUSH);
    }
    void wide;
  }
  // The driving lane in front of the viewpoint row.
  const row0 = file.rows[0];
  dashed(-half + 4, row0.s - 6.4, half - 12, row0.s - 6.4, 0.14, GOLD, 2.2, 2.6);

  // ---- The drift square: a painted square with two rings round the lamp post in its middle.
  const sq = file.square,
    q0 = sq.size / 2;
  for (const [a, b] of [
    [-1, -1, 1, -1],
    [1, -1, 1, 1],
    [1, 1, -1, 1],
    [-1, 1, -1, -1]
  ].map(([x0, s0, x1, s1]) => [
    [sq.x + x0 * q0, sq.s + s0 * q0],
    [sq.x + x1 * q0, sq.s + s1 * q0]
  ]))
    dashed(...a, ...b, 0.2, PINK, 2, 1.2);
  for (const sx of [-1, 1])
    for (const ss of [-1, 1]) {
      const cx = sq.x + sx * q0,
        cs = sq.s + ss * q0;
      stroke(cx, cs, cx - sx * 3.2, cs, 0.24, WHITE);
      stroke(cx, cs, cx, cs - ss * 3.2, 0.24, WHITE);
    }
  ring(sq.x, sq.s, sq.rings[0], 0.24, PINK);
  ring(sq.x, sq.s, sq.rings[1], 0.2, WHITE, 72, 2);
  for (let i = 0; i < 8; i++) {
    const a = (i * TAU) / 8;
    stroke(sq.x + 1.3 * cos(a), sq.s + 1.3 * sin(a), sq.x + 2.3 * cos(a), sq.s + 2.3 * sin(a), 0.16, GOLD);
  }
  {
    // the post: a striped foot, a tall pole, two lamps
    const c = part(sq.x, sq.s),
      { x, s } = sq;
    trunk(c.solid, up(x, s, -0.05), up(x, s, 0.3), sq.post, sq.post - 0.06, STONE, 10);
    [PINK, CREAM, PINK, CREAM, PINK].forEach((k, i) => trunk(c.solid, up(x, s, 0.3 + i * 0.3), up(x, s, 0.6 + i * 0.3), 0.17, 0.17, k, 8));
    trunk(c.solid, up(x, s, 1.8), up(x, s, 7), 0.1, 0.07, SLATE, 8);
    for (const side of [-1, 1]) {
      const tip = (h) => at(x + side * 1.7, s, h);
      trunk(c.solid, up(x, s, 6.9), tip(7.3), 0.05, 0.04, SLATE, 6);
      trunk(c.flat, tip(7.32), tip(7.08), 0.26, 0.33, GOLD, 6);
      glow(c.group, tip(7.04), 5, 0xffa24a, 0.75);
    }
  }

  // ---- The gate in the north edge, its lane, and the cutting that leads the lane into the hill.
  const mid = (gate.from + gate.to) / 2;
  {
    const c = part(mid, N0);
    for (const x of [gate.from - 0.3, gate.to + 0.3]) {
      boxAt(c.solid, x, N0, 0, 0.5, 0.5, 0, 5.2, SLATE);
      boxAt(c.solid, x, N0, 0, 0.56, 0.56, 0.9, 1.2, PINK);
      boxAt(c.flat, x, N0, 0, 0.6, 0.6, 5.2, 5.5, GOLD);
      glow(c.group, up(x, N0, 5.5), 3.4, 0xffa24a, 0.66);
    }
    boxAt(c.solid, mid, N0, 0, gate.to - gate.from + 1.1, 0.46, 4.55, 5.15, PLUM, DUSK);
    boxAt(c.solid, mid, N0, 0, 6.3, 0.12, 3.38, 4.56, PLUM);
    sign('gate', mid, N0, 0, 0.075, 6.1, 3.42, 4.54);
    stroke(gate.from + 0.2, tunnel - 9, gate.from + 0.2, N0 + 0.4, 0.14, WHITE);
    stroke(gate.to - 0.2, tunnel - 9, gate.to - 0.2, N0 + 0.4, 0.14, WHITE);
    dashed(mid, tunnel - 9, mid, N0 + 9, 0.13, GOLD, 1.8, 1.8);
    arrow(mid - 2, N0 + 5.5, PI, PINK, 1.15);
    arrow(mid + 2, N0 + 5.5, 0, WHITE, 1.15);
    // inside the hill: dark walls, a dark end and a row of lights on each side
    const deep = tunnel - 9,
      high = 3.9;
    for (const x of [gate.from, gate.to]) {
      c.flat.quad(at(x, tunnel, 0), at(x, deep, 0), at(x, deep, high), at(x, tunnel, high), 0x2a1830);
      for (let i = 0; i < 3; i++) {
        const s = tunnel - 1.6 - i * 2.6,
          xi = x + (x < mid ? 0.04 : -0.04);
        c.flat.quad(at(xi, s, 2.5), at(xi, s - 0.7, 2.5), at(xi, s - 0.7, 2.68), at(xi, s, 2.68), i ? AMBER : GOLD);
      }
    }
    c.flat.quad(at(gate.from, tunnel, high), at(gate.to, tunnel, high), at(gate.to, deep, high), at(gate.from, deep, high), NIGHT);
    c.flat.quad(at(gate.from, deep, 0), at(gate.to, deep, 0), at(gate.to, deep, high), at(gate.from, deep, high), 0x160f1f);
    glow(c.group, at(mid, tunnel - 3, 2.6), 6, 0xff9a4a, 0.34);
  }

  // ---- The board beside the gate: what one can start from here.
  {
    const b = gate.board,
      turn = rad(b.turn),
      c = part(b.x, b.s),
      e = [cos(turn), -sin(turn)];
    for (const side of [-1, 1]) boxAt(c.solid, b.x + e[0] * side * 1.25, b.s + e[1] * side * 1.25, turn, 0.14, 0.14, 0, 2.9, SLATE);
    boxAt(c.solid, b.x, b.s, turn, 3, 0.12, 0.85, 2.87, PLUM);
    boxAt(c.solid, b.x, b.s, turn, 3.3, 0.5, 2.87, 2.99, PINK, BLUSH);
    sign('board', b.x, b.s, turn, 0.075, 2.86, 0.9, 2.84);
    glow(c.group, up(b.x + sin(turn) * 0.5, b.s + cos(turn) * 0.5, 3.1), 3, 0xffa24a, 0.5);
  }

  // ---- The garage front and the roofed stand on the west edge, the vending machines beside them.
  {
    const b = file.building,
      east = PI / 2,
      front = b.x + b.deep / 2,
      [g0, g1] = b.garage,
      [t0, t1] = b.stand,
      gs = (g0 + g1) / 2,
      c = part(b.x, gs),
      high = 3.7;
    boxAt(c.solid, b.x, gs, east, g1 - g0, b.deep, 0, high, WALL);
    boxAt(c.solid, b.x, gs, east, g1 - g0 + 0.08, b.deep + 0.08, 0, 0.42, STONE);
    boxAt(c.solid, b.x + 0.35, gs, east, g1 - g0 + 0.9, b.deep + 1.3, high, high + 0.26, PLUM, DUSK);
    // two roller doors: one shut, one half open with the light on inside
    const door = (s0, s1, open) => {
      const u0 = gs - s1,
        u1 = gs - s0; // across the front, the box looks east
      const from = open ? 2.25 : 0.05;
      for (let i = 0; from + i * 0.3 < 2.95; i++) face(c.solid, b.x, gs, east, b.deep / 2 + 0.03, u0, u1, from + i * 0.3, min(2.95, from + (i + 1) * 0.3), i % 2 ? 0xe9cfc4 : 0xffe6d0);
      face(c.solid, b.x, gs, east, b.deep / 2 + 0.05, u0 - 0.14, u0, 0, 3.05, DUSK);
      face(c.solid, b.x, gs, east, b.deep / 2 + 0.05, u1, u1 + 0.14, 0, 3.05, DUSK);
      face(c.solid, b.x, gs, east, b.deep / 2 + 0.05, u0 - 0.14, u1 + 0.14, 2.95, 3.09, DUSK);
      if (!open) return;
      face(c.flat, b.x, gs, east, b.deep / 2 + 0.02, u0, u1, 0.02, 2.25, 0x2a1830);
      face(c.flat, b.x, gs, east, b.deep / 2 + 0.025, u0 + 0.5, u1 - 0.5, 0.02, 0.5, 0x4a3147);
      face(c.flat, b.x, gs, east, b.deep / 2 + 0.025, u0 + 0.7, u1 - 0.7, 1.95, 2.07, GOLD);
      glow(c.group, up(front + 0.2, (s0 + s1) / 2, 1.9), 4.4, 0xffa24a, 0.42);
    };
    door(g0 + 0.9, g0 + 5.1, false);
    door(g0 + 5.9, g0 + 10.1, true);
    sign('garage', b.x, gs, east, b.deep / 2 + 0.06, 2.7, 3.06, 3.7);

    // the stand: a small kiosk with a counter under a striped roof, lanterns along its edge
    const ks = (t0 + t1) / 2,
      kx = b.x - b.deep / 2 + b.kiosk / 2,
      k = part(kx, ks);
    boxAt(k.solid, kx, ks, east, t1 - t0, b.kiosk, 0, 2.6, CREAM);
    boxAt(k.solid, kx, ks, east, t1 - t0 + 0.06, b.kiosk + 0.06, 0, 0.42, STONE);
    face(k.flat, kx, ks, east, b.kiosk / 2 + 0.02, -2.4, 2.4, 1.08, 2.15, 0x2a1830);
    face(k.flat, kx, ks, east, b.kiosk / 2 + 0.025, -2.1, 2.1, 1.95, 2.06, GOLD);
    for (const [u, tint] of [
      [-1.5, PINK],
      [0, GOLD],
      [1.5, TEAL]
    ])
      face(k.flat, kx, ks, east, b.kiosk / 2 + 0.025, u - 0.45, u + 0.45, 1.2, 1.62, tint);
    boxAt(k.solid, kx + b.kiosk / 2 + 0.3, ks, east, t1 - t0 - 1, 0.7, 0.95, 1.06, PEACH, WHITE);
    const back = b.x - b.deep / 2,
      edge = b.posts[0][0] + 0.5,
      stripes = 7,
      wide = (t1 - t0 + 0.6) / stripes;
    for (let i = 0; i < stripes; i++) {
      const s0 = t0 - 0.3 + i * wide,
        s1 = s0 + wide,
        tint = i % 2 ? CREAM : PINK;
      k.solid.quad(at(back, s0, 3.35), at(edge, s0, 2.78), at(edge, s1, 2.78), at(back, s1, 3.35), tint);
      k.solid.quad(at(edge, s0, 2.78), at(edge, s1, 2.78), at(edge, s1, 2.5), at(edge, s0, 2.5), tint);
    }
    for (const [x, s] of b.posts) trunk(k.solid, up(x, s, 0), up(x, s, 2.8), 0.07, 0.06, SLATE, 6);
    for (let i = 0; i < 4; i++) {
      const s = t0 + 0.9 + i * ((t1 - t0 - 1.8) / 3),
        x = edge - 0.12;
      trunk(k.flat, up(x, s, 2.42), up(x, s, 2.3), 0.07, 0.19, i % 2 ? GOLD : 0xff8fab, 6);
      trunk(k.flat, up(x, s, 2.3), up(x, s, 2.04), 0.19, 0.19, i % 2 ? GOLD : 0xff8fab, 6);
      trunk(k.flat, up(x, s, 2.04), up(x, s, 1.94), 0.19, 0.07, i % 2 ? AMBER : PINK, 6);
    }
    glow(k.group, up(edge - 0.12, t0 + 1.6, 2.2), 3, 0xff8a6a, 0.5);
    glow(k.group, up(edge - 0.12, t1 - 1.6, 2.2), 3, 0xff8a6a, 0.5);
    glow(k.group, up(kx + b.kiosk / 2 + 0.3, ks, 1.7), 3.6, 0xffa24a, 0.36);
  }
  file.vending.forEach((v, i) => {
    const c = part(v.x, v.s),
      turn = rad(v.turn),
      tint = { pink: PINK, cream: CREAM, teal: TEAL }[v.tint] ?? CREAM;
    boxAt(c.solid, v.x, v.s, turn, 1.2, 0.8, 0, 1.92, tint, WHITE);
    boxAt(c.solid, v.x, v.s, turn, 1.24, 0.84, 0, 0.12, STONE);
    sign('v' + (i % 3), v.x, v.s, turn, 0.41, 1.02, 0.3, 1.78);
    glow(c.group, up(v.x + sin(turn) * 0.6, v.s + cos(turn) * 0.6, 1.25), 2.5, [0xff8fab, 0xffd59a, 0x8de0b4][i % 3], 0.42);
  });

  // ---- Benches at the viewpoint, the name of the place, a parking sign.
  for (const b of file.benches) {
    const c = part(b.x, b.s),
      turn = rad(b.turn),
      d = [sin(turn), cos(turn)],
      e = [cos(turn), -sin(turn)];
    boxAt(c.solid, b.x, b.s, turn, 1.7, 0.46, 0.36, 0.45, ROSE, PEACH);
    boxAt(c.solid, b.x - d[0] * 0.24, b.s - d[1] * 0.24, turn, 1.7, 0.07, 0.45, 0.92, ROSE);
    for (const side of [-1, 1]) boxAt(c.solid, b.x + e[0] * side * 0.7, b.s + e[1] * side * 0.7, turn, 0.08, 0.4, 0, 0.36, STONE);
  }
  {
    const n = file.signs.name,
      turn = rad(n.turn),
      c = part(n.x, n.s),
      e = [cos(turn), -sin(turn)];
    for (const side of [-1, 1]) boxAt(c.solid, n.x + e[0] * side * 1.45, n.s + e[1] * side * 1.45, turn, 0.12, 0.12, 0, 2.05, SLATE);
    boxAt(c.solid, n.x, n.s, turn, 3.3, 0.1, 1.05, 2.02, PLUM);
    sign('name', n.x, n.s, turn, 0.065, 3.2, 1.08, 1.99);
    const k = file.signs.parking,
      kt = rad(k.turn),
      kc = part(k.x, k.s);
    trunk(kc.solid, up(k.x, k.s, 0), up(k.x, k.s, 2.5), 0.05, 0.045, SLATE, 6);
    boxAt(kc.solid, k.x, k.s, kt, 0.78, 0.06, 2.3, 3.08, PLUM);
    sign('parking', k.x, k.s, kt, 0.045, 0.74, 2.32, 3.06);
  }
  for (const l of file.lamps) lamp(l.x, l.s, rad(l.turn));

  // ---- The island with the big cherry tree.
  {
    const { x, s, r: radius } = file.island,
      c = part(x, s);
    trunk(c.solid, up(x, s, 0), up(x, s, 0.2), radius, radius - 0.05, CREAM, 28);
    trunk(c.solid, up(x, s, 0.2), up(x, s, 0.201), radius - 0.05, radius - 0.34, BLUSH, 28);
    trunk(c.solid, up(x, s, 0.201), up(x, s, 0.32), radius - 0.34, 0.01, 0x8dbd4a, 28);
    plant(c.solid, 'cherry', up(x - 0.4, s, 0.5), 8.8, 8.8, 8.8, 0.7);
    for (let i = 0; i < 5; i++) {
      const a = 0.6 + (i * TAU) / 5,
        w = range(0.7, 1.1);
      plant(c.solid, 'shrub', up(x + 1.9 * cos(a), s + 1.9 * sin(a), 0.3), w, range(0.5, 0.8), w, range(0, TAU));
      plant(c.solid, 'verge', up(x + 2.5 * cos(a + 0.6), s + 2.5 * sin(a + 0.6), 0.3), 0.92, range(0.7, 1.1), 1.26, range(0, TAU));
    }
  }

  // ---- The edge, walked once around the wall's line a metre at a time (the practice ground's way). Each
  // point has the way out (n) and, for what lies inside the wall, the way into the corner (m).
  const rim = [],
    corners = [
      [-half, N0, 0, 1, -1, 0, S0 - N0], // west, towards the mountain
      [-half, S0, 1, 0, 0, 1, 2 * half], // south: the viewpoint
      [half, S0, 0, -1, 1, 0, S0 - N0], // east, towards the pass
      [half, N0, -1, 0, 0, -1, 2 * half] // north, with the gate
    ];
  corners.forEach(([x, s, dx, ds, nx, ns, length], k) => {
    const [, , , , ox, os] = corners[(k + 1) % 4],
      [, , , , px, ps] = corners[(k + 3) % 4];
    for (let i = 0; i <= length; i++) {
      const first = i === 0,
        last = i === length;
      rim.push({
        x: x + dx * i,
        s: s + ds * i,
        nx,
        ns,
        mx: nx + (first ? px : last ? ox : 0),
        ms: ns + (first ? ps : last ? os : 0),
        side: k,
        i,
        dx,
        ds,
        straight: !first && !last
      });
    }
    for (let j = 1; j < 4; j++) {
      const a = (j * PI) / 8;
      rim.push({
        x: x + dx * length,
        s: s + ds * length,
        nx: nx * cos(a) + ox * sin(a),
        ns: ns * cos(a) + os * sin(a),
        mx: nx + ox,
        ms: ns + os,
        side: k,
        i: -1,
        dx,
        ds,
        straight: false
      });
    }
  });
  const total = rim.length,
    point = (j) => rim[((j % total) + total) % total];
  const out = (q, d, h = 0) => (d < 0 ? at(q.x + q.mx * d, q.s + q.ms * d, h) : at(q.x + q.nx * d, q.s + q.ns * d, h));
  // The gate: no edge there. Behind the building: nothing one would see.
  const gap = (q) => q.side === 3 && q.i >= 0 && q.x >= gate.from && q.x <= gate.to,
    hidden = (q) => q.side === 0 && q.i >= 0 && q.s > file.building.garage[0] && q.s < file.building.stand[1];
  // How high the land stands behind the rail: the mountain in the west and north, a lower bank towards the
  // pass, and none at the viewpoint, where it falls away.
  const hill = (j) => {
    const q = point(j),
      t = (TAU * j) / total,
      wild = 1.2 * sin(3 * t + 1.1) + 0.9 * sin(7 * t + 0.4) + 0.5 * sin(13 * t + 2);
    if (q.side === 0) return 5.6 + wild;
    if (q.side === 3) return mix(3.6, 5.8, clamp((half - q.x) / 8)) + 0.4 * wild;
    if (q.side === 2) return mix(3.4 + 0.5 * wild, 1.3, clamp((q.s - 58) / 14));
    return 0;
  };
  const hilly = (q) => (q.side === 1 ? 0 : q.side === 3 ? 1 : clamp((S0 - 1 - q.s) / 9));
  const REACH = [8.21, 17, 30];
  const heights = (j) => {
    const q = point(j),
      k = hilly(q),
      top = hill(j),
      land = q.side === 3 ? [top, top - 0.5, top - 9] : [top, top - 6, top - 13];
    return [mix(-3.4, land[0], k), mix(-10, land[1], k), mix(-21, land[2], k)];
  };
  // The land behind the rail, d metres out from rim point j.
  const behind = (j, d) => {
    if (d < 1.81) return 0.043 - (0.173 * (d + 0.11)) / 1.92;
    const h = heights(j);
    let d0 = 1.81,
      h0 = -0.13;
    for (let i = 0; i < 3; i++) {
      if (d <= REACH[i]) return mix(h0, h[i], (d - d0) / (REACH[i] - d0));
      d0 = REACH[i];
      h0 = h[i];
    }
    return h0;
  };
  const slope = valley(T, total);
  const foot = rim.map((q, j) => slope.row((d, y) => out(q, REACH[2] + d, y), heights(j)[2], j));
  for (let j = 0; j < total; j++) {
    slope.link(foot[j], foot[(j + 1) % total]);
    const q = rim[j],
      e = rim[(j + 1) % total],
      c = part(q.x, q.s),
      { solid, flat, group } = c,
      a = heights(j),
      b = heights(j + 1),
      open = gap(q) && gap(e),
      along = at(q.dx, q.ds).sub(at(0, 0));
    const strip = (batch, d1, h1, d2, h2, k, g1 = h1, g2 = h2) => batch.quad(out(q, d1, h1), out(q, d2, h2), out(e, d2, g2), out(e, d1, g1), k);
    // The far land goes on over the gate's lane (the lane runs into the hill there).
    // Towards the pass the slope is seen from the road: meadow in changing greens, as the pass's own banks.
    strip(solid, REACH[1], a[1], REACH[2], a[2], q.side === 2 ? pick(GREEN) : 0x507360, b[1], b[2]);
    if (open) {
      strip(solid, 18, behind(j, 18), REACH[1], a[1], pick(GREEN), behind(j + 1, 18), b[1]);
      continue;
    }
    strip(solid, 1.81, -0.13, REACH[0], a[0], pick(GREEN), -0.13, b[0]);
    strip(solid, REACH[0], a[0], REACH[1], a[1], q.side === 0 && hilly(q) > 0.5 ? 0x507360 : pick(GREEN), b[0], b[1]);
    strip(solid, -0.11, 0.043, 1.81, -0.13, 0x8dbd4a);
    if (hidden(q) && hidden(e)) continue;
    strip(solid, -0.64, 0.012, -0.11, 0.045, Math.floor(j / 2) % 2 ? BLUSH : CREAM);
    if (j % 4 === 0) strip(flat, -0.95, 0.02, -0.88, 0.02, 0xffe6d3);
    for (const [y1, d1, y2, d2, k] of railProfile) strip(solid, RAIL - d1, y1, RAIL - d2, y2, k);
    if (q.i % 3 === 0 || gap(q) !== gap(e)) railPost(solid, (d, h) => out(q, RAIL + d, h));
    if (q.straight && (q.i + 5) % 16 === 0) {
      const lampAt = (o2, h, t = 0) => out(q, RAIL + o2, h).addScaledVector(along, t);
      railLamp(flat, lampAt);
      glow(group, lampAt(-0.19, 1.005, -0.1), 1.13, 0xff9125, 0.62);
    }
    // What grows behind the rail, as beside the pass. The gate's lane is kept clear, and at the viewpoint
    // nothing tall stands between the cars and the sun.
    const top = hill(j),
      lane = q.side === 3 && q.x > gate.from - 3 && q.x < gate.to + 3,
      vista = q.side === 1 || (q.i < 0 && (q.side === 0 || q.side === 1)) || hilly(q) < 0.3;
    if (j % 2 === 0 || next() < 0.48) plant(solid, 'verge', out(q, RAIL + range(0.2, 0.85), -0.025), 0.92, range(0.69, 1.11), 1.26, range(0, TAU));
    if (j % 2 === 0 && next() < 0.65) {
      const w = range(0.48, 1.21);
      plant(solid, 'shrub', out(q, RAIL + range(0.93, 1.6), -0.07), w, range(0.43, 0.98), w * 0.92, range(0, TAU));
    }
    if (lane) continue;
    if (top > 1.3 && j % 3 === 0) {
      const t = range(1.08, 4.7);
      plant(solid, 'shrub', out(q, 1.81 + t, behind(j, 1.81 + t) - 0.33), 1.45, range(0.55, 1.26), 1.08, range(0, TAU));
    }
    if (j % 4 === 0 && next() < 0.58) plant(solid, 'rock', out(q, RAIL + range(0.8, 1.4), -0.11), 0.47, range(0.19, 0.74), 0.52, range(0, TAU));
    if (j % 5 === 0 && top > 2.2 && !vista) {
      const h = top * range(0.5, 0.95);
      plant(solid, 'rock', out(q, range(6, 7.6), h * 0.28), range(3.3, 4.7), h, range(3.5, 6.1), range(0, TAU));
    }
    if (vista) {
      // a few trees below the edge, away from the middle of the view
      if (q.side === 1 && q.i >= 0 && j % 5 === 0 && (q.x < -17 || q.x > 20)) {
        const off = range(5, 9),
          cherry = next() < 0.6,
          h = cherry ? range(5.4, 7.2) : range(6, 8.5);
        plant(solid, cherry ? 'cherry' : 'pine', out(q, off, behind(j, off) - (cherry ? 0.45 : 1.25)), h, h, h, range(0, TAU));
      }
      continue;
    }
    const pink = q.side === 2 ? 0.8 : q.side === 3 ? 0.55 : 0.42;
    // The slope that falls to the pass carries trees, rocks and bushes all the way down: it is what one sees from the road.
    const down = q.side === 2 && q.i >= 0;
    if (down && j % 4 === 1) {
      const off = range(11, 24),
        w = range(1.2, 2.6);
      plant(solid, 'shrub', out(q, off, behind(j, off) - 0.3), w, range(0.7, 1.5), w * 0.9, range(0, TAU));
    }
    if (down && j % 7 === 3) {
      const off = range(12, 22),
        h = range(1.6, 3.4);
      plant(solid, 'rock', out(q, off, behind(j, off) - h * 0.3), range(2.6, 4.4), h, range(2.8, 4.8), range(0, TAU));
    }
    for (const [every, shift, near, far, share] of [
      [6, 0, 3, 5.6, pink],
      [6, 3, 6.4, 9.4, pink * 0.6],
      ...(down
        ? [
            [7, 2, 11.5, 15.5, 0.5],
            [8, 5, 18, 25, 0.3]
          ]
        : [])
    ]) {
      if ((j + shift) % every) continue;
      const off = range(near, far),
        cherry = next() < share,
        h = cherry ? range(5.1, 8.2) : range(5, 10.8);
      plant(solid, cherry ? 'cherry' : 'pine', out(q, off, behind(j, off) - (cherry ? 0.45 : 1.25)), h, h, h, range(0, TAU));
    }
  }
  // The cutting: rock walls along the lane, rising with the hill, and the mouth of the tunnel.
  {
    const c = part(mid, N0),
      high = 3.9;
    for (const [x, j] of [
      [gate.to, rim.findIndex((q) => q.side === 3 && q.x === gate.to)],
      [gate.from, rim.findIndex((q) => q.side === 3 && q.x === gate.from)]
    ]) {
      const top = (d) => max(0.9, behind(j, d) + 0.25);
      for (let d = 0; d < 18; d++) c.solid.quad(at(x, N0 - d, 0), at(x, N0 - d - 1, 0), at(x, N0 - d - 1, top(d + 1)), at(x, N0 - d, top(d)), pick(ROCK));
      // the wall's cap, so it reads as built
      for (let d = 0; d < 18; d += 3) c.solid.quad(at(x, N0 - d, top(d)), at(x, N0 - d - 3, top(d + 3)), at(x, N0 - d - 3, top(d + 3) + 0.12), at(x, N0 - d, top(d) + 0.12), PEACH);
    }
    const j0 = rim.findIndex((q) => q.side === 3 && q.x === gate.to);
    for (let i = 0; i < gate.to - gate.from; i++) {
      const x0 = gate.to - i,
        x1 = x0 - 1;
      c.solid.quad(at(x0, tunnel, high), at(x1, tunnel, high), at(x1, tunnel, behind(j0 + i + 1, 18) + 0.3), at(x0, tunnel, behind(j0 + i, 18) + 0.3), pick(ROCK));
    }
    c.solid.quad(at(gate.from - 0.02, tunnel + 0.06, high), at(gate.to + 0.02, tunnel + 0.06, high), at(gate.to + 0.02, tunnel + 0.06, high + 0.34), at(gate.from - 0.02, tunnel + 0.06, high + 0.34), PEACH);
  }

  // ---- Tyre stacks: three high, the top one painted, as on the practice ground. Two drawings for all.
  const stacks = [[], []];
  file.stacks.forEach(([x, s], i) => stacks[i % 2].push(at(x, s)));
  for (const [k, places] of stacks.entries()) {
    const b = new Batch(),
      y = (h) => new V(0, h, 0);
    for (let i = 0; i < 3; i++) {
      const top = i === 2 ? (k ? WHITE : PINK) : 0x33223a;
      trunk(b, y(i * 0.25), y(i * 0.25 + 0.05), 0.24, 0.31, 0x241729, 7);
      trunk(b, y(i * 0.25 + 0.05), y(i * 0.25 + 0.2), 0.31, 0.31, top, 7);
      trunk(b, y(i * 0.25 + 0.2), y(i * 0.25 + 0.25), 0.31, 0.24, 0x3d2a44, 7);
    }
    trunk(b, y(0.75), y(0.72), 0.24, 0.01, 0x1d1322, 7);
    const mesh = new T.InstancedMesh(b.make(new T.Group(), terrain).geometry, terrain, places.length);
    places.forEach((at2, i) => mesh.setMatrixAt(i, new T.Matrix4().makeRotationY(i * 1.3).setPosition(at2)));
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }

  // ---- Put it together.
  slope.addTo(root);
  lines.make(root, paint);
  for (const c of chunks) {
    const land = c.solid.make(c.group, terrain);
    if (land) land.castShadow = land.receiveShadow = true;
    c.flat.make(c.group, unlit);
    scatter(c.solid, c.group);
    root.add(c.group);
  }
  const signs = new T.BufferGeometry();
  signs.setAttribute('position', new T.Float32BufferAttribute(signPos, 3));
  signs.setAttribute('uv', new T.Float32BufferAttribute(signUv, 2));
  root.add(new T.Mesh(signs, new T.MeshBasicMaterial({ map: sheet(words), side: T.DoubleSide })));
  // The far clipping plane used to slice the gate and then the car park
  // into a floating island. Retire the entire hill beyond the online range.
  const hillView = new T.LOD();
  hillView.position.copy(at(0, middle));
  root.position.copy(hillView.position).negate();
  hillView.addLevel(root, 0);
  hillView.addLevel(new T.Group(), 202, 0.03);
  scene.add(hillView);

  const view = {
    root,
    at,
    // The line the camera, the sun and the petals follow: along the place, through `x` across it.
    frame(s, x = 0, yaw = file.yaw) {
      return { p: at(x, s), f, r, yaw, slope: 0, at: (dx = 0, h = 0, ds = 0) => at(x + dx, s + ds, h) };
    },
    // Full trees near the camera, light ones further off, as on the pass.
    stream() {
      for (const c of chunks) {
        const near = c.centre.distanceTo(camera.position) < 62;
        c.group.userData.near.visible = near;
        c.group.userData.far.visible = !near;
      }
    },
    // Seen from the pass: the light trees only.
    far() {
      for (const c of chunks) {
        c.group.userData.near.visible = false;
        c.group.userData.far.visible = true;
      }
    }
  };
  view.far();
  void ahead;
  void beside;
  void abs;
  return view;
}
