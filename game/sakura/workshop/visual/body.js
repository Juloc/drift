// The body kit: front lip, side skirts, rear diffuser, three rear wings and the bolt-on arches. Pure shapes
// (shape.js) in the body's own measure: x to the right, y up, z to the tail, 0 on the ground between the axles.
// Every part is sized from the car's row of anchors.js, so it sits on that body; nothing here knows a model.
// A part comes back as { paint, trim }: the points that take the car's paint (or black, as the player chose)
// and those that are always black.
import { Shape, tone } from './shape.js';

const { PI, sin, cos, abs, max, min, hypot } = Math;
const BLACK = tone(0x121216),
  DARK = tone(0x1c1c22),
  ALU = tone(0x8f8f98),
  WHITE = [1, 1, 1]; // paint takes its colour from the material
export const LOW = 0.088; // nothing of the kit hangs lower than this on a stock car: at the lowest ride height it still clears the road

const part = () => ({ paint: new Shape(), trim: new Shape() });

// Front lip: a splitter under the bumper that follows the nose round its corners.
//   nose: [z of the bumper's front, y of its lower edge, half width at the corners, how far back the corners lie]
export function lip(anchor) {
  const [z0, y0, half, sweep] = anchor.nose,
    out = part(),
    rows = [],
    N = 14,
    y = max(LOW + 0.034, y0);
  const at = (t) => [half * t, z0 + sweep * abs(t) ** 2.5];
  for (let i = 0; i <= N; i++) {
    const t = -1 + (2 * i) / N,
      [x, z] = at(t),
      [xa, za] = at(max(-1, t - 0.02)),
      [xb, zb] = at(min(1, t + 0.02)),
      len = hypot(xb - xa, zb - za),
      ox = (zb - za) / len, // outwards: ahead of the nose, sideways at the corners
      oz = -(xb - xa) / len,
      edge = 0.6 + 0.4 * (1 - abs(t) ** 4), // the blade is thinner where it ends
      p = (d, h) => [x + ox * d, y + h, z + oz * d];
    rows.push([p(-0.03, 0.012), p(0.03 * edge, 0.004), p(0.048 * edge, -0.016), p(0.046 * edge, -0.03), p(-0.03, -0.034)]);
  }
  out.paint.skin(rows, WHITE, { closed: true });
  out.paint.face(rows[0].slice().reverse(), WHITE).face(rows[N], WHITE);
  return out;
}

// Side skirts: a blade under each sill between the arches.
//   sill: [y of the sill's lower edge, half width behind the front wheel, half width before the rear wheel]
export function skirts(anchor) {
  const [y0, xf, xr] = anchor.sill,
    out = part(),
    { z } = anchor.wheel,
    from = z[0] + anchor.arch.r[0] + 0.035,
    to = z[1] - anchor.arch.r[1] - 0.035,
    y = max(LOW + 0.03, y0);
  for (const side of [-1, 1]) {
    const rows = [];
    for (const [t, grow] of [
      [0, 0.45],
      [0.12, 1],
      [0.8, 1],
      [1, 0.8]
    ]) {
      const zz = from + (to - from) * t,
        x = xf + (xr - xf) * t,
        lift = t === 1 ? 0.012 : 0;
      rows.push(
        [
          [x - 0.025, y + 0.06],
          [x + 0.012 * grow, y + 0.052],
          [x + 0.04 * grow, y + 0.004 + lift],
          [x + 0.036 * grow, y - 0.026 + lift],
          [x - 0.03, y - 0.03 + lift]
        ].map(([px, py]) => [side * px, py, zz])
      );
    }
    out.paint.skin(rows, WHITE, { closed: true });
    out.paint.face(rows[0].slice().reverse(), WHITE).face(rows[rows.length - 1], WHITE);
  }
  return out;
}

// Rear diffuser: a plate rising to the tail under the bumper, with four fins. Always black.
//   tail: [z of the bumper's rear, y of its lower edge, half width]
export function diffuser(anchor) {
  const [z1, y1, half] = anchor.tail,
    out = part(),
    w = half * 0.66,
    z0 = z1 - 0.46,
    yb = max(LOW + 0.012, y1 - 0.02), // the plate's rear edge
    ya = max(LOW, yb - 0.085); // and its front, lower
  out.trim.prism(
    [
      [
        [-w, ya, z0],
        [w, ya, z0],
        [w, ya + 0.012, z0],
        [-w, ya + 0.012, z0]
      ],
      [
        [-w, yb, z1 + 0.03],
        [w, yb, z1 + 0.03],
        [w, yb + 0.012, z1 + 0.03],
        [-w, yb + 0.012, z1 + 0.03]
      ]
    ],
    BLACK
  );
  for (const k of [-1, -0.36, 0.36, 1]) {
    const x = k * (w - 0.006),
      t = 0.006,
      low = max(LOW - 0.004, ya - 0.004),
      ring = (dx) => [
        [x + dx, ya + 0.002, z0 + 0.03],
        [x + dx, yb + 0.004, z1 + 0.04],
        [x + dx, low, z1 + 0.045],
        [x + dx, low, z0 + 0.2]
      ];
    out.trim.prism([ring(-t), ring(t)], DARK);
  }
  return out;
}

// A wing's blade: an aerofoil across the car, its trailing edge at (y, z), leaning by `pitch`.
function blade(shape, c, { span, chord, thick, y, z, pitch, bow = 0 }) {
  const section = [
      [0, 0],
      [-0.25, 0.42],
      [-0.62, 0.5],
      [-0.92, 0.28],
      [-1, 0],
      [-0.9, -0.2],
      [-0.5, -0.32],
      [-0.15, -0.14]
    ],
    rows = [];
  for (const k of [-1, -0.5, 0, 0.5, 1])
    rows.push(
      section.map(([u, v]) => {
        const a = u * chord,
          b = v * thick;
        return [(k * span) / 2, y + b * cos(pitch) - a * sin(pitch) - bow * k * k, z + a * cos(pitch) + b * sin(pitch)];
      })
    );
  shape.skin(rows, c, { closed: true });
  shape.face(rows[0].slice().reverse(), c).face(rows[4], c);
}
// The rear wings.
//   deck: [z of the lid's rear edge, y there, half width of the lid, slope: how much the lid rises per metre towards the front]
export function wing(kind, anchor) {
  const [z, y, half, slope] = anchor.deck,
    out = part(),
    top = (dz) => y - slope * dz; // the lid's height dz behind its edge (negative: before it)
  if (kind === 'duck') {
    // a lip that grows out of the lid and kicks up over its edge
    const rows = [];
    for (const k of [-1, -0.82, -0.4, 0, 0.4, 0.82, 1]) {
      const fall = 0.02 * k * k * k * k,
        tall = 1 - 0.35 * k * k * k * k;
      rows.push(
        [
          [-0.2, top(-0.2) + 0.002],
          [-0.06, top(-0.06) + 0.034 * tall],
          [0.036, y + 0.074 * tall],
          [0.05, y + 0.062 * tall],
          [0.012, y - 0.012],
          [-0.1, top(-0.1) - 0.014]
        ].map(([dz, py]) => [k * half, py - fall, z + dz])
      );
    }
    out.paint.skin(rows, WHITE, { closed: true });
    out.paint.face(rows[0].slice().reverse(), WHITE).face(rows[6], WHITE);
    return out;
  }
  if (kind !== 'mid' && kind !== 'gt') throw new Error('unknown wing: ' + kind);
  const gt = kind === 'gt',
    rise = gt ? 0.3 : 0.125,
    chord = gt ? 0.27 : 0.19,
    span = gt ? 2 * min(anchor.body.half - 0.02, half + 0.14) : 2 * half * 0.94,
    edge = z + (gt ? 0.06 : 0.0),
    bladeY = y + rise;
  blade(out.paint, WHITE, { span, chord, thick: gt ? 0.05 : 0.04, y: bladeY, z: edge, pitch: gt ? 0.16 : 0.1 });
  // two stands on the lid
  for (const side of [-1, 1]) {
    const x = side * half * (gt ? 0.5 : 0.62),
      t = gt ? 0.006 : 0.012,
      foot = gt ? 0.17 : 0.1,
      back = gt ? -0.05 : -0.035, // the foot's rear end, before the lid's edge
      ring = (dx) => [
        [x + dx, top(back) - 0.006, z + back],
        [x + dx, top(back - foot) - 0.006, z + back - foot],
        [x + dx, bladeY - 0.012, edge - chord * 0.72],
        [x + dx, bladeY - 0.02, edge - chord * 0.28]
      ];
    out.trim.prism([ring(-t), ring(t)], gt ? ALU : BLACK);
    // end plates
    const xe = (side * span) / 2,
      h = gt ? 0.17 : 0.06,
      plate = (dx) => [
        [xe + dx, bladeY + (gt ? 0.05 : 0.03), edge + 0.012],
        [xe + dx, bladeY + (gt ? 0.05 : 0.03) + chord * 0.12, edge - chord * 1.04],
        [xe + dx, bladeY + 0.03 - h * 0.6, edge - chord * 1.04],
        [xe + dx, bladeY + 0.03 - h, edge - chord * 0.5],
        [xe + dx, bladeY + 0.03 - h, edge + 0.012]
      ];
    out.trim.prism([plate(-0.004), plate(0.004)], BLACK);
  }
  return out;
}

// Bolt-on arches: a band over each wheel opening, widest at the top, fading into the wing at its ends.
//   edges: [front, rear] x of the arch's outer edge (stance.js: it covers the tyre)
export function arches(anchor, edges) {
  const out = part(),
    N = 16;
  anchor.wheel.z.forEach((z0, i) => {
    const wingX = anchor.arch.x[i],
      r = anchor.arch.r[i],
      reach = max(0.02, edges[i] - wingX),
      y0 = anchor.wheel.radius;
    for (const side of [-1, 1]) {
      const rows = [];
      for (let k = 0; k <= N; k++) {
        const a = -0.3 + ((PI + 0.6) * k) / N,
          s = sin(a),
          c = cos(a),
          grow = 0.3 + 0.7 * max(0, s) ** 0.6, // the band stands out most over the wheel's top
          x = wingX + reach * grow,
          p = (inset, dr) => [side * (x + inset), y0 + s * (r + dr), z0 + c * (r + dr)];
        rows.push([p(-reach * grow - 0.03, 0.1), p(-0.045 * grow, 0.088), p(-0.014, 0.058), p(0, 0.02), p(-0.006, -0.004), p(-reach * grow - 0.02, -0.004)]);
      }
      out.paint.skin(rows, WHITE);
      // five bolts along the band
      for (let k = 2; k <= N - 2; k += 3) {
        const p = rows[k][2],
          b = 0.011;
        out.trim.box(p[0] + side * 0.004, p[1], p[2], b, b, b, ALU);
      }
    }
  });
  return out;
}
