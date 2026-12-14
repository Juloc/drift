// The workshop's own wheels: six rim designs, a tyre round them, and the brake behind the spokes. Pure shapes
// (shape.js), in the wheel's own measure: the axle is x and points out of the car, the wheel's middle is 0.
// A left wheel is the same shape mirrored by its mesh (mesh.js). Metres.
import { Shape, tone, roll } from './shape.js';

const { PI, sin, cos, min, max } = Math;
const INCH = 0.0127; // a rim's size in inches is its diameter: this is the radius of one inch

export const designs = ['spoke5', 'spoke6', 'multi', 'mesh', 'dish', 'turbine'];
export const sizes = [15, 16, 17, 18, 19];
export const paints = {
  silver: 0xc9c9d2,
  gunmetal: 0x4d4e58,
  black: 0x17171b,
  white: 0xeeeef0,
  gold: 0xc8a046,
  bronze: 0x8a5a34,
  red: 0xb8141f,
  blue: 0x1f4fc0
};
const STEEL = 0x9c9ca6,
  HAT = 0x3b3b43,
  NUT = 0x2a2a30,
  POLISHED = 0xdcdce4,
  RUBBER = 0x17161b,
  TREAD = 0x111014,
  GROOVE = 0x050506;
export const calipers = [0x5a5a63, 0xd9a514, 0xc8102a]; // stock, sport pads, big kit

const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// The rim's radius a size gives on a wheel of this tyre radius: the size wished, but never so big that less
// than 38 mm of tyre wall stay, and never smaller than a brake needs. Size 0 is the fitting one (about 76 %).
export function rimRadius(tyreRadius, inches = 0) {
  const wished = inches ? inches * INCH : tyreRadius * 0.76;
  return max(0.15, min(wished, tyreRadius - 0.05));
}

// Where a design's spokes stand: [angle at the hub, angle at the rim, width at the hub, width at the rim,
// thickness, how far the hub lies behind the rim's face, twist]. `k` scales a 16 inch drawing to the rim.
function spokes(design, k) {
  const list = [],
    ring = (n, f) => {
      for (let i = 0; i < n; i++) f((2 * PI * i) / n);
    };
  if (design === 'spoke5') ring(5, (a) => list.push([a, a, 0.062 * k, 0.044 * k, 0.03, 0.032, 0]));
  if (design === 'spoke6') ring(6, (a) => list.push([a, a, 0.036 * k, 0.05 * k, 0.026, 0.022, 0]));
  if (design === 'multi') ring(10, (a) => list.push([a, a, 0.022 * k, 0.03 * k, 0.022, 0.036, 0]));
  if (design === 'mesh')
    ring(10, (a) => {
      list.push([a, a + 0.47, 0.016 * k, 0.016 * k, 0.018, 0.014, 0]);
      list.push([a, a - 0.47, 0.016 * k, 0.016 * k, 0.018, 0.014, 0]);
    });
  if (design === 'dish') ring(5, (a) => list.push([a, a, 0.07 * k, 0.05 * k, 0.03, 0.004, 0]));
  if (design === 'turbine') ring(14, (a) => list.push([a, a + 0.4, 0.04 * k, 0.05 * k, 0.012, 0.022, 0.45]));
  return list;
}
// How far a design's face lies behind the rim's outer edge (the dish is the deep one).
export const depth = (design, width) => (design === 'dish' ? min(0.085, width * 0.42) : design === 'mesh' ? 0.03 : 0.014);

// The rim: outer lip, the barrel seen between the spokes, the spokes, the hub with its nuts.
//   radius: the rim's radius;  width: the wheel's width;  paint: 0xrrggbb
export function rim(design, { radius: R, width, paint = paints.silver }) {
  if (!designs.includes(design)) throw new Error('unknown rim design: ' + design);
  const s = new Shape(),
    h = width / 2,
    c = tone(paint),
    lip = design === 'dish' || design === 'mesh' ? tone(POLISHED) : c,
    face = h - depth(design, width),
    k = R / (16 * INCH);
  // lip and barrel (the far end is in the wheel's shade)
  s.turn(
    [
      [R + 0.013, h - 0.014, lip],
      [R + 0.013, h, lip],
      [R + 0.013, h, lip],
      [R - 0.009, h + 0.003, lip],
      [R - 0.009, h + 0.003, lip],
      [R - 0.02, face + 0.004, lip],
      [R - 0.02, face + 0.004, shade(c, 0.75)],
      [R - 0.026, face - 0.03, shade(c, 0.45)],
      [R - 0.03, -h + 0.01, shade(c, 0.16)],
      [R - 0.03, -h + 0.01, shade(c, 0.16)],
      [R + 0.013, -h, shade(c, 0.16)]
    ],
    24,
    c
  );
  // spokes: three cross-sections from the hub to the barrel, the middle one a little hollow
  const hub = 0.058 * max(1, k * 0.95),
    rimEnd = R - 0.017;
  for (const [a0, a1, w0, w1, thick, sink, twist] of spokes(design, k)) {
    const rings = [];
    for (const t of [0, 0.5, 1]) {
      const r = hub + (rimEnd - hub) * t,
        a = a0 + (a1 - a0) * t,
        w = (w0 + (w1 - w0) * t) / 2,
        x = face - sink * (1 - t) * (1 - t) - (t === 0.5 ? 0.003 : 0),
        lean = twist * w;
      rings.push(
        [
          [x + lean, r, -w],
          [x - lean, r, w],
          [x - lean - thick, r, w],
          [x + lean - thick, r, -w]
        ].map((p) => roll(p, a))
      );
    }
    s.prism(rings, c, { lids: false });
  }
  // hub, centre cap, five nuts
  const xh = face - (spokes(design, k)[0]?.[5] ?? 0.02);
  s.turn(
    [
      [0, xh + 0.016, lip],
      [0.026 * k, xh + 0.016, lip],
      [0.032 * k, xh + 0.006, c],
      [hub + 0.012, xh + 0.002, c],
      [hub + 0.012, xh + 0.002, c],
      [hub + 0.012, xh - 0.034, shade(c, 0.5)]
    ],
    15,
    c
  );
  for (let i = 0; i < 5; i++) {
    const a = (2 * PI * (i + 0.5)) / 5,
      ring = (x) => [0, 1, 2, 3, 4, 5].map((j) => roll([x, 0.047 * k + 0.0085 * cos((j * PI) / 3), 0.0085 * sin((j * PI) / 3)], a));
    s.prism([ring(xh), ring(xh + 0.014)], tone(NUT));
  }
  return s;
}

// The tyre: bead, wall, shoulder, tread with two grooves.
//   radius: the tyre's outer radius;  rim: the rim's radius;  width: the tread's width
export function tyre({ radius: R, rim: r, width }) {
  const s = new Shape(),
    h = width / 2,
    wall = R - r,
    bulge = min(0.014, wall * 0.2),
    side = tone(RUBBER),
    tread = tone(TREAD),
    groove = tone(GROOVE),
    half = (m) => [
      [r + 0.01, m * (h - 0.008), side],
      [r + wall * 0.5, m * (h + bulge), side],
      [R - min(0.02, wall * 0.3), m * (h + bulge * 0.4), side],
      [R - 0.003, m * (h - 0.016), tread],
      [R, m * (h - 0.03), tread],
      [R, m * 0.04, tread],
      [R - 0.006, m * 0.033, groove],
      [R, m * 0.026, tread]
    ];
  s.turn([...half(1), ...half(-1).reverse()], 24, tread);
  return s;
}

// How big the disc of a brake stage is behind a rim (stage 0 stock, 1 sport pads, 2 big kit).
export const discRadius = (stage, rimR, front = true) => (rimR - 0.036) * [0.72, 0.8, 0.96][stage] * (front ? 1 : 0.93);

// The brake: `disc` turns with the wheel, `caliper` does not.
//   rim: the rim's radius;  x: where the disc's middle lies on the axle;  front: a front wheel
export function brake(stage, { rim: rimR, x = 0, front = true }) {
  const R = discRadius(stage, rimR, front),
    disc = new Shape(),
    caliper = new Shape(),
    steel = tone(STEEL),
    hat = tone(HAT),
    t = 0.009 + stage * 0.002;
  disc.turn(
    [
      [0, x + 0.03, hat],
      [R * 0.42, x + 0.03, hat],
      [R * 0.42, x + 0.03, hat],
      [R * 0.46, x + t, hat],
      [R * 0.46, x + t, steel],
      [R, x + t, steel],
      [R, x + t, steel],
      [R, x - t, shade(steel, 0.6)],
      [R, x - t, shade(steel, 0.4)],
      [R * 0.46, x - t, shade(steel, 0.4)]
    ],
    24,
    steel
  );
  // slots in the sport and the big disc: dark strokes a hair above the face
  if (stage)
    for (let i = 0; i < 8; i++) {
      const a = (2 * PI * i) / 8,
        w = 0.004,
        p = (r, d) => roll([x + t + 0.0008, r, d], a + (r > R * 0.7 ? 0.22 : 0));
      disc.face([p(R * 0.52, -w), p(R * 0.52, w), p(R * 0.95, w), p(R * 0.95, -w)], tone(GROOVE));
    }
  // the caliper: a piece of a ring over the disc's edge, behind the axle at the front and before it at the rear
  const arc = [0.72, 0.84, 1.18][stage],
    mid = front ? PI / 2 : -PI / 2,
    low = R - [0.05, 0.055, 0.07][stage],
    high = min(R + 0.016, rimR - 0.022),
    out = x + t + 0.03,
    back = x - t - 0.026,
    paint = tone(calipers[stage]),
    section = [
      [low, out],
      [high - 0.008, out],
      [high, out - 0.008],
      [high, back],
      [low, back]
    ];
  caliper.turn([...section.flatMap((p) => [p, p]), section[0]], 5, paint, { from: mid - arc / 2, to: mid + arc / 2 });
  for (const a of [mid - arc / 2, mid + arc / 2]) caliper.face(section.map(([r, u]) => roll([u, r, 0], a)), paint);
  if (stage === 2) {
    const p = (r, a) => roll([out + 0.0008, r, 0], mid + a);
    caliper.face([p(low + 0.022, -0.3), p(low + 0.036, -0.3), p(low + 0.036, 0.3), p(low + 0.022, 0.3)], tone(0xf2f2f2));
  }
  return { disc, caliper, radius: R };
}

// The widest a wheel's parts reach from the axle and along it: for the tests and for the stance.
export function reach(shape) {
  let r = 0,
    x0 = Infinity,
    x1 = -Infinity;
  for (let i = 0; i < shape.position.length; i += 3) {
    r = max(r, Math.hypot(shape.position[i + 1], shape.position[i + 2]));
    x0 = min(x0, shape.position[i]);
    x1 = max(x1, shape.position[i]);
  }
  return { radius: r, inner: x0, outer: x1 };
}
