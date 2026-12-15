// The drift practice ground as a picture: a paved ground in the mountains with a drift course and
// an open pad, in the pass's own style and from the pass's own parts (its asphalt, guard rail,
// lamps, trees, rocks and colours). What stands where comes from drills.js; nothing here decides
// how a car drives.
import {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  max,
  clamp,
  atan2,
  scene,
  camera,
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
import { polar } from '../sim/drills.js';

// The ground's own dice, so building it does not move the pass's.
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
const WHITE = 0xffebdc,
  PINK = 0xff6d90,
  AMBER = 0xffd5a0,
  DARK = 0x382636,
  ORANGE = 0xff7a3c,
  CREAM = 0xfff0e2,
  RAIL = 0.24;
const y = (h) => new V(0, h, 0);
// One shape from a batch, to be drawn many times.
const shape = (b) => b.make(new T.Group(), terrain).geometry;
function disc(b, h, radius, k, n = 8) {
  for (let i = 0; i < n; i++) {
    const c = (j) => new V(radius * cos((j * TAU) / n), h, radius * sin((j * TAU) / n));
    b.tri(y(h), c(i + 1), c(i), k);
  }
}
// The things a car can knock over, each standing at the origin, facing along z.
const shapes = {
  cone() {
    const b = new Batch();
    trunk(b, y(0), y(0.035), 0.25, 0.25, 0x3a2638, 4);
    b.quad(new V(0.25, 0.035, 0), new V(0, 0.035, 0.25), new V(-0.25, 0.035, 0), new V(0, 0.035, -0.25), 0x4a3147);
    trunk(b, y(0.035), y(0.2), 0.135, 0.095, ORANGE, 8);
    trunk(b, y(0.2), y(0.33), 0.095, 0.064, CREAM, 8);
    trunk(b, y(0.33), y(0.54), 0.064, 0.02, ORANGE, 8);
    return shape(b);
  },
  pole() {
    const b = new Batch();
    trunk(b, y(0), y(0.07), 0.24, 0.2, 0x3a2638, 8);
    disc(b, 0.07, 0.2, 0x4a3147);
    for (let i = 0; i < 5; i++) trunk(b, y(0.07 + i * 0.33), y(0.4 + i * 0.33), 0.05, 0.05, i % 2 ? CREAM : PINK, 6);
    b.tri(new V(0, 1.72, 0), new V(0, 1.36, 0), new V(0, 1.54, 0.5), PINK);
    return shape(b);
  },
  tyre() {
    const b = new Batch();
    trunk(b, y(0), y(0.05), 0.24, 0.31, 0x241729, 8);
    trunk(b, y(0.05), y(0.2), 0.31, 0.31, 0x33223a, 8);
    trunk(b, y(0.2), y(0.25), 0.31, 0.24, 0x3d2a44, 8);
    trunk(b, y(0.25), y(0.21), 0.24, 0.17, 0x1d1322, 8);
    return shape(b);
  },
  barrel() {
    const b = new Batch();
    [PINK, CREAM, PINK, CREAM].forEach((k, i) => trunk(b, y(i * 0.225), y((i + 1) * 0.225), 0.29, 0.29, k, 10));
    disc(b, 0.9, 0.29, 0xffd0d8, 10);
    return shape(b);
  },
  barrier() {
    const b = new Batch(),
      p = (x, h, z) => new V(x, h, z);
    for (const side of [-1, 1]) {
      b.quad(p(side * 0.24, 0, -0.75), p(side * 0.24, 0, 0.75), p(side * 0.2, 0.22, 0.75), p(side * 0.2, 0.22, -0.75), 0xffffff);
      b.quad(p(side * 0.2, 0.22, -0.75), p(side * 0.2, 0.22, 0.75), p(side * 0.09, 0.8, 0.75), p(side * 0.09, 0.8, -0.75), 0xdddddd);
      b.quad(p(-0.24, 0, side * 0.75), p(0.24, 0, side * 0.75), p(0.09, 0.8, side * 0.75), p(-0.09, 0.8, side * 0.75), 0xcccccc);
    }
    b.quad(p(-0.09, 0.8, -0.75), p(0.09, 0.8, -0.75), p(0.09, 0.8, 0.75), p(-0.09, 0.8, 0.75), 0xffffff);
    return shape(b);
  }
};
// How a thing is drawn: which shape, how big, whether it tips over, how high it lies when down.
const looks = {
  cone: { shape: 'cone', size: 1, tips: true, lies: 0.13 },
  pylon: { shape: 'cone', size: 2.1, tips: true, lies: 0.27 },
  pole: { shape: 'pole', size: 1, tips: true, lies: 0.06 },
  tyre: { shape: 'tyre', size: 1, tips: false, lies: 0 },
  barrel: { shape: 'barrel', size: 1, tips: true, lies: 0.29 },
  barrier: { shape: 'barrier', size: 1, tips: true, lies: 0.1, sideways: true }
};

export function buildGround(layout, course, origin, yaw, props) {
  const f = new V(sin(yaw), 0, -cos(yaw)),
    r = new V(-f.z, 0, f.x),
    root = new T.Group();
  // A point of the ground: x across, s along, h above it.
  const at = (x, s, h = 0) => new V(origin.x + r.x * x + f.x * s, origin.y + h, origin.z + r.z * x + f.z * s);
  const on = (p, h = 0) => at(p.x, p.s, h);
  const { half, from, to } = layout,
    { range, pick, next } = dice(90417);

  // The asphalt: the pass's own surface, in lanes that mirror each other so no painted line of the
  // road's texture shows.
  const road = new Batch(),
    lanes = 16,
    wide = (2 * half) / lanes;
  for (let i = 0; i < lanes; i++) {
    const x0 = -half + i * wide,
      x1 = x0 + wide,
      [u0, u1] = i % 2 ? [0.48, 0.2] : [0.2, 0.48],
      [v0, v1] = [from / 18, to / 18];
    const a = at(x0, from),
      b = at(x1, from),
      c = at(x1, to),
      d = at(x0, to);
    road.tri(a, b, d, 0xffffff, [u0, v0, u1, v0, u0, v1]);
    road.tri(b, c, d, 0xffffff, [u1, v0, u1, v1, u0, v1]);
  }
  road.make(root, pavement);

  // The edge, walked once around the wall's line a metre at a time. Each point has the way out
  // (n) and, for what lies inside the wall, the way into the corner (m).
  const rim = [],
    corners = [
      [-half, from, 0, 1, -1, 0, to - from],
      [-half, to, 1, 0, 0, 1, 2 * half],
      [half, to, 0, -1, 1, 0, to - from],
      [half, from, -1, 0, 0, -1, 2 * half]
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
  const total = rim.length;
  const out = (p, d, h = 0) => (d < 0 ? at(p.x + p.mx * d, p.s + p.ms * d, h) : at(p.x + p.nx * d, p.s + p.ns * d, h));
  // The pits stand behind the near end, by the start: the hill is level there.
  const pits = { from: 2, to: 62 },
    inPits = (p) => (p.side === 3 ? clamp((p.x - pits.from + 4) / 8) * clamp((pits.to + 4 - p.x) / 8) : 0);
  // The hills behind the rail. Low towards the far right, where the sun stands.
  const hill = (j) => {
    const t = (TAU * j) / total,
      wild = 3.6 + 2.3 * sin(3 * t + 1.1) + 1.5 * sin(7 * t + 0.4) + 0.8 * sin(13 * t + 2) - 2.6 * max(0, sin(t - 1.54)),
      level = inPits(rim[((j % total) + total) % total]);
    return wild * (1 - level) + 0.35 * level;
  };
  // The ground behind the rail, d metres out from rim point j.
  const behind = (j, d) => (d < 1.81 ? 0.043 - (0.173 * (d + 0.11)) / 1.92 : -0.13 + ((hill(j) + 0.13) * (d - 1.81)) / 6.4);
  // The far end is a wall of tyres instead of the rail.
  const tyred = (p) => p.side === 1 && abs(p.x) <= half - 12;
  const chunks = [],
    stacks = [[], []];
  let solid,
    flat,
    group,
    centre,
    points,
    stack = 0;
  const close = () => {
    if (!group) return;
    const land = solid.make(group, terrain);
    land.castShadow = land.receiveShadow = true;
    flat.make(group, unlit);
    scatter(solid, group);
    root.add(group);
    chunks.push({ group, centre: centre.multiplyScalar(1 / points) });
  };
  for (let j = 0; j < total; j++) {
    if (j % 38 === 0) {
      close();
      solid = new Batch();
      flat = new Batch();
      group = new T.Group();
      centre = new V();
      points = 0;
    }
    const p = rim[j],
      q = rim[(j + 1) % total],
      ht = hill(j),
      next_ = hill(j + 1),
      level = inPits(p),
      along = at(p.dx, p.ds).sub(at(0, 0));
    centre.add(out(p, 0));
    points++;
    const strip = (b, d1, h1, d2, h2, k, g1 = h1, g2 = h2) =>
      b.quad(out(p, d1, h1), out(p, d2, h2), out(q, d2, g2), out(q, d1, g1), k);
    strip(solid, -0.64, 0.012, -0.11, 0.045, Math.floor(j / 2) % 2 ? 0xff958b : 0xffe6d0);
    strip(solid, -0.11, 0.043, 1.81, -0.13, 0x8dbd4a);
    strip(solid, 1.81, -0.13, 8.21, ht, pick([0x90b84d, 0x83b85b, 0x78ae55, 0x8bbc53]), -0.13, next_);
    strip(solid, 8.21, ht, 16.2, ht - 6, 0x507360, next_, next_ - 6);
    if (j % 4 === 0) strip(flat, -0.95, 0.02, -0.88, 0.02, 0xffe6d3);
    if (tyred(p) && tyred(q)) {
      for (const t of [0.21, 0.79]) stacks[stack++ % 2].push(at(p.x + p.dx * t, p.s + RAIL + 0.1, 0));
    } else {
      for (const [y1, d1, y2, d2, k] of railProfile) strip(solid, RAIL - d1, y1, RAIL - d2, y2, k);
      if (p.i % 3 === 0 || !tyred(p) !== !tyred(rim[(j + total - 1) % total])) railPost(solid, (d, h) => out(p, RAIL + d, h));
      if (p.straight && (p.i + 5) % 14 === 0) {
        const lamp = (a, h, t = 0) => out(p, RAIL + a, h).addScaledVector(along, t);
        railLamp(flat, lamp);
        glow(group, lamp(-0.19, 1.005, -0.1), 1.13, 0xff9125, 0.62);
      }
    }
    // A tall lamp now and then, leaning over the ground.
    if (p.straight && p.i % 44 === 22) {
      const foot = behind(j, 1.3) - 0.2;
      trunk(solid, out(p, 1.3, foot), out(p, 1.3, 5.4), 0.09, 0.06, 0x716985, 7);
      trunk(solid, out(p, 1.3, 5.4), out(p, -0.5, 5.9), 0.05, 0.04, 0x716985, 6);
      trunk(solid, out(p, -0.5, 5.92), out(p, -0.5, 5.7), 0.24, 0.3, 0xffd564, 6);
      glow(group, out(p, -0.5, 5.66), 4.2, 0xffa24a, 0.7);
    }
    // A banner between two poles, in one of three colours.
    if (p.straight && p.i % 44 === 0 && !level && rim[(j + 5) % total].straight) {
      const e = rim[(j + 5) % total],
        [main, band] = [
          [PINK, CREAM],
          [CREAM, PINK],
          [0xffb237, CREAM]
        ][Math.floor(j / 44) % 3];
      for (const post of [p, e]) trunk(solid, out(post, 1.15, -0.3), out(post, 1.15, 3.5), 0.055, 0.045, 0x716985, 6);
      for (const [h0, h1, k] of [
        [2.25, 2.55, main],
        [2.55, 2.95, band],
        [2.95, 3.4, main]
      ])
        solid.quad(out(p, 1.15, h0), out(e, 1.15, h0), out(e, 1.15, h1), out(p, 1.15, h1), k);
    }
    // What grows behind the rail, as beside the pass. The pits are kept clear.
    if (j % 2 === 0 || next() < 0.48) plant(solid, 'verge', out(p, RAIL + range(0.2, 0.85), -0.025), 0.92, range(0.69, 1.11), 1.26, range(0, TAU));
    if (j % 2 === 0 && next() < 0.65 && !level) {
      const w = range(0.48, 1.21);
      plant(solid, 'shrub', out(p, RAIL + range(0.93, 1.6), -0.07), w, range(0.43, 0.98), w * 0.92, range(0, TAU));
    }
    if (ht > 1.3 && j % 3 === 0) {
      const t = range(1.08, 4.7);
      plant(solid, 'shrub', out(p, 1.81 + t, -0.46 + (ht * t) / 6.4), 1.45, range(0.55, 1.26), 1.08, range(0, TAU));
    }
    if (j % 4 === 0 && next() < 0.58 && !level) plant(solid, 'rock', out(p, RAIL + range(0.8, 1.4), -0.11), 0.47, range(0.19, 0.74), 0.52, range(0, TAU));
    if (j % 5 === 0 && ht > 0.6) {
      const h = ht * range(0.64, 1.21);
      plant(solid, 'rock', out(p, range(6, 7.6), h * 0.28), range(3.3, 4.7), h, range(3.5, 6.1), range(0, TAU));
    }
    for (const [every, shift, near, far, cherries] of [
      [6, 0, 3, 5.6, 0.62],
      [6, 3, 6.2, 8.4, 0.3]
    ]) {
      if ((j + shift) % every) continue;
      const off = level ? range(8, 9.5) : range(near, far),
        base = max(-0.9, (ht * (off - 1.81)) / 6.4),
        cherry = next() < cherries,
        h = cherry ? range(5.1, 8.2) : range(5, 10.8);
      plant(solid, cherry ? 'cherry' : 'pine', out(p, off, base - (cherry ? 0.45 : 1.25)), h, h, h, range(0, TAU));
    }
  }
  close();

  // The tyre wall at the far end: stacks of three, the top one painted.
  for (const [k, places] of stacks.entries()) {
    const b = new Batch();
    for (let i = 0; i < 3; i++) {
      const top = i === 2 ? (k ? WHITE : PINK) : 0x33223a,
        p = (h) => y(i * 0.25 + h);
      trunk(b, p(0), p(0.05), 0.24, 0.31, 0x241729, 7);
      trunk(b, p(0.05), p(0.2), 0.31, 0.31, top, 7);
      trunk(b, p(0.2), p(0.25), 0.31, 0.24, 0x3d2a44, 7);
    }
    disc(b, 0.75, 0.24, 0x1d1322, 7);
    const mesh = new T.InstancedMesh(shape(b), terrain, places.length);
    places.forEach((p, i) => mesh.setMatrixAt(i, new T.Matrix4().makeRotationY(i * 1.3).setPosition(p)));
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }

  // The pits behind the near end: two tents and a rack of tyres. `spot(x, d, h)` is a point d metres
  // behind the rail.
  const pit = new Batch(),
    spot = (x, d, h = 0) => at(x, from - d, h);
  for (const [x, roof, edge] of [
    [44, PINK, CREAM],
    [50.5, CREAM, PINK]
  ]) {
    const corner = [
      [x - 1.7, 2.4],
      [x + 1.7, 2.4],
      [x + 1.7, 5.8],
      [x - 1.7, 5.8]
    ];
    for (const [cx, d] of corner) trunk(pit, spot(cx, d, -0.3), spot(cx, d, 2.35), 0.05, 0.05, 0xd9cdda, 6);
    for (let i = 0; i < 4; i++) {
      const [ax, ad] = corner[i],
        [bx, bd] = corner[(i + 1) % 4];
      pit.tri(spot(ax, ad, 2.35), spot(bx, bd, 2.35), spot(x, 4.1, 3.25), i % 2 ? edge : roof);
      pit.quad(spot(ax, ad, 2.02), spot(bx, bd, 2.02), spot(bx, bd, 2.35), spot(ax, ad, 2.35), i % 2 ? roof : edge);
    }
  }
  for (const [x0, d] of [
    [33, 2.6],
    [36.4, 2.6]
  ]) {
    for (const cx of [x0, x0 + 2.9]) for (const dd of [d, d + 0.5]) trunk(pit, spot(cx, dd, -0.3), spot(cx, dd, 1.75), 0.04, 0.04, 0x716985, 5);
    for (const shelf of [0.32, 1.05]) {
      trunk(pit, spot(x0, d + 0.25, shelf), spot(x0 + 2.9, d + 0.25, shelf), 0.05, 0.05, 0x948794, 5);
      for (let i = 0; i < 8; i++) {
        const a = x0 + 0.2 + i * 0.33;
        trunk(pit, spot(a, d + 0.25, shelf + 0.36), spot(a + 0.24, d + 0.25, shelf + 0.36), 0.33, 0.33, 0x33223a, 9);
        trunk(pit, spot(a - 0.01, d + 0.25, shelf + 0.36), spot(a + 0.25, d + 0.25, shelf + 0.36), 0.19, 0.19, i % 3 ? 0x958ba2 : PINK, 7);
      }
    }
  }
  // Spare cones and barrels stand about.
  for (const [x, d] of [
    [40.4, 3.1],
    [41, 3.4],
    [55.5, 3]
  ])
    [PINK, CREAM, PINK, CREAM].forEach((k, i) => trunk(pit, spot(x, d, -0.1 + i * 0.225), spot(x, d, -0.1 + (i + 1) * 0.225), 0.29, 0.29, k, 9));
  const pitMesh = pit.make(root, terrain);
  pitMesh.castShadow = pitMesh.receiveShadow = true;

  // ---- The paint on the asphalt ----
  const lines = new Batch();
  const stroke = (a, b, w, k) => {
    const dx = b.x - a.x,
      ds = b.s - a.s,
      l = Math.hypot(dx, ds) || 1,
      ox = ((-ds / l) * w) / 2,
      os = ((dx / l) * w) / 2;
    lines.quad(at(a.x - ox, a.s - os, 0.02), at(a.x + ox, a.s + os, 0.02), at(b.x + ox, b.s + os, 0.02), at(b.x - ox, b.s - os, 0.02), k);
  };
  const arc = (c, radius, deg0, deg1, w, k, dash = 0) => {
    const n = Math.ceil((abs(deg1 - deg0) / 360) * max(24, radius * 6));
    for (let i = 0; i < n; i++) {
      if (dash && Math.floor(i / dash) % 2) continue;
      stroke(polar(c, radius, deg0 + ((deg1 - deg0) * i) / n), polar(c, radius, deg0 + ((deg1 - deg0) * (i + 1)) / n), w, k);
    }
  };
  const box = (x0, s0, x1, s1, w, k) => {
    for (const [a, b] of [
      [{ x: x0, s: s0 }, { x: x1, s: s0 }],
      [{ x: x1, s: s0 }, { x: x1, s: s1 }],
      [{ x: x1, s: s1 }, { x: x0, s: s1 }],
      [{ x: x0, s: s1 }, { x: x0, s: s0 }]
    ])
      stroke(a, b, w, k);
  };

  // The course: both edge lines, kerbs on the inside of every corner, the zones as bars along the
  // outside line, the clips as hatched boxes on the inside, arrows on the straights, the line.
  const { N, width, beside } = course,
    w2 = width / 2,
    kerbs = new Batch();
  for (let i = 0; i < N; i++) for (const side of [-1, 1]) stroke(beside(i, side * w2), beside(i + 1, side * w2), 0.16, WHITE);
  for (const c of course.corners) {
    for (let i = c.from; i < c.to; i++) {
      const k = Math.floor(i / 2) % 2 ? 0xff958b : 0xffe6d0,
        a = [beside(i, c.dir * (w2 + 0.1)), beside(i + 1, c.dir * (w2 + 0.1))],
        b = [beside(i, c.dir * (w2 + 0.75)), beside(i + 1, c.dir * (w2 + 0.75))],
        e = [beside(i, c.dir * (w2 + 1)), beside(i + 1, c.dir * (w2 + 1))];
      kerbs.quad(on(a[0], 0.012), on(a[1], 0.012), on(b[1], 0.06), on(b[0], 0.06), k);
      kerbs.quad(on(b[0], 0.06), on(b[1], 0.06), on(e[1], 0.012), on(e[0], 0.012), k);
    }
  }
  for (const z of course.zones) {
    for (let i = z.from; i <= z.to; i += 2) stroke(beside(i, z.side * (w2 - 2.8)), beside(i, z.side * (w2 - 0.2)), 0.5, PINK);
    for (let i = z.from; i < z.to; i++) stroke(beside(i, z.side * (w2 - 2.8)), beside(i + 1, z.side * (w2 - 2.8)), 0.2, PINK);
  }
  for (const c of course.clips) {
    for (let i = -2; i <= 2; i++) stroke(beside(c.at + i, c.side * (w2 - 2)), beside(c.at + i + 0.6, c.side * (w2 - 0.25)), 0.34, PINK);
    for (const d of [w2 - 2, w2 - 0.25]) stroke(beside(c.at - 2.4, c.side * d), beside(c.at + 3, c.side * d), 0.12, WHITE);
  }
  for (let i = 0; i < N; i += 12) {
    if (course.corners.some((c) => i > c.from - 6 && i < c.to + 6)) continue;
    for (const side of [-1, 1]) stroke(beside(i, side * 1.3), beside(i + 2.2, 0), 0.3, AMBER);
  }
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 22; i++) {
      const o = -w2 + (i + 0.5) * (width / 22),
        a = beside(0, o),
        t = course.at(0),
        along = (d) => ({ x: a.x + t.tx * d, s: a.s + t.ts * d });
      stroke(along(row * 0.5 - 0.75), along(row * 0.5 - 0.25), width / 22, (i + row) % 2 ? DARK : 0xffe6dc);
    }
  const kerbMesh = kerbs.make(root, terrain);
  kerbMesh.receiveShadow = true;
  // The start box.
  const st = layout.start;
  box(st.x - 1.9, st.s - 3.4, st.x + 1.9, st.s + 3.4, 0.16, WHITE);
  for (const d of [-1.2, 0, 1.2]) stroke({ x: st.x - 1.9, s: st.s + d - 0.9 }, { x: st.x + 1.9, s: st.s + d + 0.9 }, 0.14, AMBER);
  // The posts: each with its ring, a small one at its foot and four marks across.
  for (const post of layout.posts) {
    arc(post, post.ring, 0, 360, 0.18, WHITE);
    if (post.ring > 12) arc(post, post.ring - 5, 0, 360, 0.14, WHITE, 2);
    arc(post, 1.1, 0, 360, 0.16, PINK);
    for (let deg = 0; deg < 360; deg += 90) stroke(polar(post, post.ring - 0.9, deg), polar(post, post.ring + 0.9, deg), 0.16, AMBER);
  }
  // The figure eight: an island around each marker, with a kerb, and the line to drive: two loops
  // and the two straight pieces that cross between them.
  const eight = layout.eight,
    span = eight.b.s - eight.a.s,
    open = (Math.acos(eight.loop / (span / 2)) * 180) / PI;
  for (const [island, mid] of [
    [eight.a, 90],
    [eight.b, -90]
  ]) {
    arc(island, eight.loop, mid + open, mid + 360 - open, 0.2, WHITE);
    arc(island, eight.loop + 3.2, mid + open + 14, mid + 360 - open - 14, 0.12, AMBER, 2);
    for (let deg = 0; deg < 360; deg += 20) {
      const k = (deg / 20) % 2 ? 0xff958b : 0xffe6d0,
        p = (radius, d) => on(polar(island, radius, d), radius === eight.island ? 0.07 : 0.012);
      kerbs.quad(p(eight.island + 0.5, deg), p(eight.island + 0.5, deg + 20), p(eight.island, deg + 20), p(eight.island, deg), k);
      kerbs.tri(on(island, 0.07), p(eight.island, deg), p(eight.island, deg + 20), deg % 40 ? 0x6f5a76 : 0x67526e);
    }
  }
  stroke(polar(eight.a, eight.loop, 90 - open), polar(eight.b, eight.loop, -90 - open), 0.2, WHITE);
  stroke(polar(eight.a, eight.loop, 90 + open), polar(eight.b, eight.loop, -90 + open), 0.2, WHITE);
  // The slalom: a dashed line through the cones and a gate at each end.
  const sl = layout.slalom,
    first = sl.cones[0] - 7,
    end = sl.cones.at(-1) + 7;
  for (let s = first; s < end; s += 3) stroke({ x: sl.x, s }, { x: sl.x, s: s + 1.5 }, 0.12, AMBER);
  for (const s of [first, end]) stroke({ x: sl.x - 4.5, s }, { x: sl.x + 4.5, s }, 0.2, WHITE);
  // The pins: a lane to run up and the triangle they stand in.
  const pins = layout.pins;
  for (const side of [-1, 1]) stroke({ x: pins.x + side * 2.6, s: pins.s - 26 }, { x: pins.x + side * 2.6, s: pins.s + 4.4 }, 0.14, WHITE);
  for (const [a, b] of [
    [-2.2, 3.6, 2.2, 3.6],
    [2.2, 3.6, 0, -0.9],
    [0, -0.9, -2.2, 3.6]
  ].map(([x0, s0, x1, s1]) => [{ x: pins.x + x0, s: pins.s + s0 }, { x: pins.x + x1, s: pins.s + s1 }]))
    stroke(a, b, 0.14, PINK);
  for (let s = pins.s - 24; s < pins.s - 4; s += 5) for (const side of [-1, 1]) stroke({ x: pins.x + side * 0.9, s }, { x: pins.x, s: s + 1.5 }, 0.22, AMBER);
  lines.make(root, paint);

  // ---- The things that fall ----
  // One drawing per shape for all things of it; every thing has its own place in it.
  const meshes = {},
    dummy = new T.Object3D(),
    up = new V(0, 1, 0),
    tip = new T.Quaternion(),
    face = new T.Quaternion(),
    spin = new T.Quaternion(),
    heading = (a) =>
      r
        .clone()
        .multiplyScalar(sin(a))
        .addScaledVector(f, cos(a));
  for (const [name, make] of Object.entries(shapes)) {
    const mine = props.filter((p) => looks[p.kind].shape === name);
    if (!mine.length) continue;
    const mesh = new T.InstancedMesh(make(), terrain, mine.length);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    mine.forEach((p, i) => {
      p.slot = i;
      if (name === 'barrier') mesh.setColorAt(i, new T.Color(p.n % 2 ? PINK : CREAM));
    });
    root.add(mesh);
    meshes[name] = mesh;
  }
  function showProps() {
    for (const p of props) {
      const look = looks[p.kind],
        dir = heading(p.turn),
        hop = p.base ? sin(p.fall * PI) * 0.3 : 0;
      dummy.position.copy(at(p.x, p.s, p.base * (1 - p.fall) + hop + look.lies * p.fall));
      face.setFromAxisAngle(up, atan2(dir.x, dir.z));
      if (look.tips && p.fall) {
        let over = heading(p.lean);
        // A barrier falls on its side, to the side it was pushed.
        if (look.sideways) {
          const across = new V(dir.z, 0, -dir.x);
          over = across.multiplyScalar(across.dot(over) < 0 ? -1 : 1);
        }
        tip.setFromAxisAngle(new V().crossVectors(up, over).normalize(), (p.fall * PI) / 2);
      } else tip.identity();
      dummy.quaternion.copy(tip).multiply(face);
      if (!look.sideways) dummy.quaternion.multiply(spin.setFromAxisAngle(up, p.roll));
      dummy.scale.setScalar(look.size);
      dummy.updateMatrix();
      meshes[look.shape].setMatrixAt(p.slot, dummy.matrix);
    }
    for (const mesh of Object.values(meshes)) mesh.instanceMatrix.needsUpdate = true;
  }
  showProps();
  root.visible = false;
  scene.add(root);

  return {
    root,
    showProps,
    // The line the camera, the sun and the petals follow: along the ground, through `x` across it.
    frame(s, x = 0) {
      return { p: at(x, s), f, r, yaw, slope: 0, at: (dx = 0, h = 0, ds = 0) => at(x + dx, s + ds, h) };
    },
    // Full trees near the camera, light ones further off, as on the pass.
    stream() {
      for (const chunk of chunks) {
        const near = chunk.centre.distanceTo(camera.position) < 55;
        chunk.group.userData.near.visible = near;
        chunk.group.userData.far.visible = !near;
      }
    }
  };
}
