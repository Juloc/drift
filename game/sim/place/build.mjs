// A place file made into a world: the road with its width and banking, what stands at its edges, the land around
// it, trees, lamps, the things set down, the start and the gates, and the ground the physics drives on. Everything
// here is plain numbers (no page, no three.js), so it is tested in node; place/scene.js turns the numbers into
// meshes with the pass's own materials.
//
//   const L = layout(place)        // the line and, for every metre: half width, edge heights, what stands at each
//                                  // edge and where the car is stopped
//   L.surface(s, x)                // the height the car stands on, x metres to the right of the centre line
//   const G = ground(L)            // the ground for dynamics.js (setGround)
//   const W = build(place, tones)  // the meshes as triangle lists, in chunks along the road
//
// Across the road everything is measured to the right of the centre line (x), as dynamics.js does. Heights:
// a banked road leans as one plane from edge to edge; beyond an edge the ground stays level at the edge's height
// (the shoulder and the run-off) until whatever stops the car.
import { sample, at } from '../maps/geometry.mjs';
import { DEFAULTS } from '../maps/place.mjs';
import { plan as moodPlan } from './mood-plan.mjs';

const { sin, cos, tan, abs, min, max, hypot, floor, ceil, round, PI, sqrt } = Math;
const TAU = PI * 2,
  clamp = (v, a = 0, b = 1) => max(a, min(v, b)),
  mix = (a, b, t) => a + (b - a) * t;

/** The measures of the scenery, in metres. */
export const LOOK = {
  shoulder: 0.53, // the painted strip beside the road
  hold: 0.64, // a rail or a wall stops the car this far beyond the road's edge (the pass: 6.79 on a road of 6.15)
  face: 0.24, // the rail's or wall's face stands this far behind where the car is stopped
  kerbRun: 6, // grass beyond a kerb before the low barrier
  openRun: 8, // an open edge: level ground before the marker posts
  taper: 0.6, // where the run-off ends it closes in by this much a metre
  wall: 2.4, // height of a wall
  sunk: 0.8, // the land lies this far under the road where the road covers it
  chunk: 96, // metres of road in one chunk of meshes
  lampEvery: 24,
  railLampEvery: 8
};

// ---- The layout: the line with everything the picture and the physics share ----

/** The line of a place with, for every sample: half width, the heights of both edges, the edges' kinds and stops. */
export function layout(place) {
  const line = sample(place.points, place.closed);
  if (!line) throw new Error('the place has no line');
  const { pts, N, closed, step, length } = line,
    flat = place.kind === 'ground',
    sc = place.points.map((p) => ({ ...DEFAULTS.scenery, ...(place.scenery || {}), ...(p.scenery || {}) })),
    half = new Float64Array(N),
    yl = new Float64Array(N),
    yr = new Float64Array(N),
    stop = [new Float64Array(N), new Float64Array(N)],
    kinds = [[], []],
    trees = [],
    lamps = [];
  for (let i = 0; i < N; i++) {
    const p = pts[i],
      h = p.width / 2,
      t = tan((p.bank * PI) / 180),
      s = sc[min(p.piece, sc.length - 1)];
    half[i] = h;
    yl[i] = p.y + h * t;
    yr[i] = p.y - h * t;
    kinds[0][i] = s.left;
    kinds[1][i] = s.right;
    trees[i] = s.trees;
    lamps[i] = s.lamps;
    for (const q of [0, 1]) {
      const sd = q ? 1 : -1,
        kind = kinds[q][i],
        least = h + LOOK.hold;
      let st = kind === 'kerb' ? h + LOOK.shoulder + LOOK.kerbRun : kind === 'open' ? h + LOOK.openRun : least;
      // the inside of a bend has no more room than its radius
      if (p.k * sd > 1e-4) st = min(st, max(least, 1 / abs(p.k) - 1.5));
      stop[q][i] = st;
    }
  }
  // Another stretch of the road close by takes half of the room between the two.
  if (!flat)
    for (let i = 0; i < N; i++) {
      const p = pts[i];
      for (let j = 0; j < N; j += 2) {
        const o = pts[j],
          dx = o.x - p.x,
          dz = o.z - p.z;
        if (abs(dx) > 40 || abs(dz) > 40 || abs(o.y - p.y) > 5) continue;
        let ds = abs(o.s - p.s);
        if (closed) ds = min(ds, length - ds);
        if (ds < 3 * (half[i] + half[j]) + 12) continue;
        const lat = dx * -p.fz + dz * p.fx,
          q = lat > 0 ? 1 : 0,
          room = hypot(dx, dz) - half[j];
        stop[q][i] = min(stop[q][i], max(half[i] + LOOK.hold, half[i] + (room - half[i]) / 2));
      }
    }
  // Where a wide run-off meets a rail it closes in gently, so nothing jumps sideways at the car.
  for (const q of [0, 1]) {
    const st = stop[q],
      d = LOOK.taper * step;
    for (let pass = 0; pass < (closed ? 2 : 1); pass++) {
      for (let i = closed ? 0 : 1; i < N; i++) st[i] = min(st[i], st[(i - 1 + N) % N] + d);
      for (let i = closed ? N - 1 : N - 2; i >= 0; i--) st[i] = min(st[i], st[(i + 1) % N] + d);
    }
  }
  const last = closed ? N : N - 1; // the number of spans between samples
  // Where `s` is between two samples.
  function where(s) {
    s = closed ? ((s % length) + length) % length : clamp(s, 0, length);
    const f = s / step,
      i = min(floor(f), last - 1);
    return { i, j: (i + 1) % N, u: f - i };
  }
  /** The height the car stands on at `s`, `x` metres to the right of the centre line. */
  function surface(s, x = 0) {
    const { i, j, u } = where(s),
      h = mix(half[i], half[j], u),
      t = clamp((x + h) / (2 * h));
    // the road's two triangles between the samples, as the mesh has them
    return u + t <= 1 ? yl[i] + t * (yr[i] - yl[i]) + u * (yl[j] - yl[i]) : yr[j] + (1 - t) * (yl[j] - yr[j]) + (1 - u) * (yr[i] - yr[j]);
  }
  /** How far from the centre line the car is stopped at `s` on the side of `x`. */
  function hold(s, x = 0) {
    const { i, j, u } = where(s),
      st = stop[x > 0 ? 1 : 0];
    return mix(st[i], st[j], u);
  }
  /** How much the road leans at `s`: the fall of height for a metre to the right. */
  function lean(s) {
    const { i, j, u } = where(s);
    return mix((yl[i] - yr[i]) / (2 * half[i]), (yl[j] - yr[j]) / (2 * half[j]), u);
  }
  // A point at sample i, x to the right of the centre line, h above the ground there, a along the road.
  function P(i, x = 0, h = 0, a = 0) {
    const p = pts[i],
      w = half[i],
      t = clamp((x + w) / (2 * w));
    return [p.x - p.fz * x + p.fx * a, mix(yl[i], yr[i], t) + h, p.z + p.fx * x + p.fz * a];
  }
  return { place, line, N, last, closed, flat, kind: place.kind, half, yl, yr, stop, kinds, trees, lamps, where, surface, hold, lean, P };
}

/**
 * The place moved on the ground by (dx, dz): every point, thing, gate, slot and corner. The game sets a built place
 * down far from the pass, whose world (the mountain, the meeting place) would otherwise stand in it.
 */
export function moved(place, dx, dz) {
  const at = (o) => ({ ...o, x: o.x + dx, z: o.z + dz }),
    pair = ([x, z]) => [x + dx, z + dz],
    out = { ...place, points: place.points.map(at) };
  for (const k of ['objects', 'clips', 'grid']) if (place[k]) out[k] = place[k].map(at);
  for (const k of ['bounds', 'centre']) if (place[k]) out[k] = place[k].map(pair);
  if (place.gates) out.gates = place.gates.map((g) => ({ ...g, a: pair(g.a), b: pair(g.b) }));
  if (place.ground) out.ground = { x0: place.ground.x0 + dx, z0: place.ground.z0 + dz, x1: place.ground.x1 + dx, z1: place.ground.z1 + dz };
  return out;
}

// ---- The ground for the physics ----

/**
 * The ground dynamics.js drives on (setGround). A road: the samples as its path, `height(s, x)` with the banking,
 * `wall(s, x)` where the car is stopped on the side it is on, `cross(s)` how the road leans, and `ends` for a road
 * from A to B. A `ground` (a car park) is its whole rectangle, level, with walls at its sides (`open`: no lane to
 * follow); `to(x, z)` and `from(s, x)` change between the world and its own measure.
 */
export function ground(L) {
  const { line, place } = L;
  if (L.flat) {
    const y = line.pts[0].y,
      b = place.ground || { x0: place.bounds[0][0], z0: place.bounds[0][1], x1: place.bounds[2][0], z1: place.bounds[2][1] },
      along = b.x1 - b.x0 >= b.z1 - b.z0, // the path runs along the longer side
      len = along ? b.x1 - b.x0 : b.z1 - b.z0,
      wide = along ? b.z1 - b.z0 : b.x1 - b.x0,
      fx = along ? 1 : 0,
      fz = along ? 0 : 1,
      ox = along ? b.x0 : (b.x0 + b.x1) / 2,
      oz = along ? (b.z0 + b.z1) / 2 : b.z0,
      N = ceil(len) + 2,
      path = [];
    for (let i = 0; i < N; i++) path.push({ x: ox + fx * i, z: oz + fz * i, y, fx, fz, k: 0 });
    return {
      path,
      N,
      step: 1,
      half: wide / 2,
      ends: [0, len],
      open: true,
      yaw: Math.atan2(fx, -fz),
      to: (x, z) => ({ s: (x - ox) * fx + (z - oz) * fz, x: (z - oz) * fx - (x - ox) * fz }),
      from: (s, x) => ({ x: ox + fx * s - fz * x, z: oz + fz * s + fx * x })
    };
  }
  const path = line.pts.map((p) => ({ x: p.x, z: p.z, y: p.y, fx: p.fx, fz: p.fz, k: p.k }));
  const g = {
    path,
    N: path.length,
    step: line.step,
    half: Math.max(...L.stop[0], ...L.stop[1]),
    height: L.surface,
    wall: L.hold,
    cross: L.lean
  };
  if (!L.closed) g.ends = [1, line.length - 1];
  return g;
}

// ---- Triangle lists ----

const linear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  tones = new Map();
// A colour 0xRRGGBB as the three numbers a lit material wants.
function tone(hex) {
  let t = tones.get(hex);
  if (!t) tones.set(hex, (t = [linear(((hex >> 16) & 255) / 255), linear(((hex >> 8) & 255) / 255), linear((hex & 255) / 255)]));
  return t;
}
const shade = (hex, k) => {
  const f = (v) => clamp(round(v * k), 0, 255);
  return (f((hex >> 16) & 255) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255);
};
const blendHex = (a, b, t) => {
  const f = (sh) => round(mix((a >> sh) & 255, (b >> sh) & 255, t));
  return (f(16) << 16) | (f(8) << 8) | f(0);
};

/** Triangles as flat lists: `p` places, `c` colours, `u` the road's texture places. Points are [x, y, z]. */
export class Soup {
  constructor() {
    this.p = [];
    this.c = [];
    this.u = [];
  }
  tri(a, b, c, colour, uv) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    if (colour != null) {
      const k = tone(colour);
      this.c.push(k[0], k[1], k[2], k[0], k[1], k[2], k[0], k[1], k[2]);
    }
    if (uv) this.u.push(...uv);
  }
  // a, b, c, d go round; uv is [ua, va, ub, vb, uc, vc, ud, vd]
  quad(a, b, c, d, colour, uv) {
    this.tri(a, b, d, colour, uv && [uv[0], uv[1], uv[2], uv[3], uv[6], uv[7]]);
    this.tri(b, c, d, colour, uv && [uv[2], uv[3], uv[4], uv[5], uv[6], uv[7]]);
  }
  get triangles() {
    return this.p.length / 9;
  }
}

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
// A round bar from a to b, as the pass's trunk().
function tube(b, start, end, r1, r2, colour, n = 6) {
  const d = [end[0] - start[0], end[1] - start[1], end[2] - start[2]],
    len = hypot(...d) || 1,
    dir = d.map((v) => v / len);
  let u = abs(dir[1]) > 0.9 ? [1, 0, 0] : [-dir[2], 0, dir[0]];
  const ul = hypot(...u);
  u = u.map((v) => v / ul);
  const v = [dir[1] * u[2] - dir[2] * u[1], dir[2] * u[0] - dir[0] * u[2], dir[0] * u[1] - dir[1] * u[0]];
  let a, e;
  for (let j = 0; j <= n; j++) {
    const co = cos((j * TAU) / n),
      si = sin((j * TAU) / n),
      o = [u[0] * co + v[0] * si, u[1] * co + v[1] * si, u[2] * co + v[2] * si],
      p = add(start, o, r1),
      q = add(end, o, r2);
    if (j) b.quad(a, p, q, e, colour);
    a = p;
    e = q;
  }
}
// A box on a base: centre o, half sizes along (fx, fz) and across, height h.
function box(b, o, fx, fz, along, across, h, colour, top = colour) {
  const c = (a, x, y) => [o[0] + fx * a - fz * x, o[1] + y, o[2] + fz * a + fx * x],
    lo = [c(-along, -across, 0), c(along, -across, 0), c(along, across, 0), c(-along, across, 0)],
    hi = [c(-along, -across, h), c(along, -across, h), c(along, across, h), c(-along, across, h)];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    b.quad(lo[i], lo[j], hi[j], hi[i], i % 2 ? shade(colour, 0.86) : colour);
  }
  b.quad(hi[0], hi[1], hi[2], hi[3], top);
}

// The pass's guard rail (world.js): its cross-section as [height, inset, height, inset, colour].
const RAIL = [
  [0.42, 0, 0.48, 0.06, 0x75657c],
  [0.48, 0.06, 0.517, 0.072, 0x9e7a97],
  [0.517, 0.072, 0.59, 0.024, 0xc98e9e],
  [0.59, 0.024, 0.622, 0.018, 0xf3b5ab],
  [0.622, 0.018, 0.726, 0.074, 0x896e83],
  [0.726, 0.074, 0.788, 0.078, 0xba8ea0],
  [0.788, 0.078, 0.855, 0.055, 0xd99097],
  [0.855, 0.055, 0.88, 0.036, 0xffcbab],
  [0.88, 0.036, 0.89, -0.14, 0xffd5ac]
];

function rng(seed) {
  let v = seed >>> 0;
  const rand = () => ((v = (Math.imul(v, 1664525) + 1013904223) >>> 0) / 4294967296);
  rand.range = (a, b) => a + (b - a) * rand();
  rand.pick = (a) => a[floor(rand() * a.length)];
  return rand;
}

// ---- The land: a grid of heights that lies under the road and joins it at the outer edge of the skirts ----

function land(L, tonesOf, rand) {
  const { line, N, place } = L,
    pts = line.pts,
    pass = L.kind === 'pass';
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  for (const p of pts) {
    x0 = min(x0, p.x);
    x1 = max(x1, p.x);
    z0 = min(z0, p.z);
    z1 = max(z1, p.z);
  }
  const pad = 70;
  x0 -= pad;
  z0 -= pad;
  x1 += pad;
  z1 += pad;
  const quay = L.kind === 'circuit';
  if (quay && place.bounds?.length) {
    const xs = place.bounds.map(([x]) => x), zs = place.bounds.map(([, z]) => z);
    x0 = min(...xs);
    x1 = max(...xs);
    z0 = min(...zs);
    z1 = max(...zs);
  }
  const cell = clamp(sqrt(((x1 - x0) * (z1 - z0)) / 9000), 4, 9),
    nx = ceil((x1 - x0) / cell),
    nz = ceil((z1 - z0) / cell),
    // The last vertex must meet the wall exactly, including fractional bounds.
    sx = quay ? (x1 - x0) / nx : cell,
    sz = quay ? (z1 - z0) / nz : cell,
    margin = 1.45 * cell,
    R = 2.9 * cell,
    H = new Float32Array((nx + 1) * (nz + 1)),
    near = new Float32Array((nx + 1) * (nz + 1));
  // For a side of a sample: where the skirt starts beyond the stop (t0), its height there (h0) and at its end (hR).
  const skirt = (kind) => (pass && kind === 'wall' ? [1.2, LOOK.wall, LOOK.wall + 0.6 * (R - 1.2)] : pass && kind === 'rail' ? [0.45, 0, -0.55 * (R - 0.45)] : [0.55, 0, 0]);
  const far = (kind, t) => (pass && kind === 'wall' ? min(16, 0.6 * (t - R)) : pass && kind === 'rail' ? max(-14, -0.5 * (t - R)) : 0);
  const rough = pass ? 2.6 : 0;
  const noise = (x, z) => sin(x * 0.043 + 1.7) * cos(z * 0.037 - 0.4) + 0.5 * sin(x * 0.091 - z * 0.077) + 0.3 * cos(x * 0.19 + z * 0.23);
  const stride = max(1, round(1.5 / line.step));
  for (let iz = 0; iz <= nz; iz++)
    for (let ix = 0; ix <= nx; ix++) {
      const x = x0 + ix * sx,
        z = z0 + iz * sz;
      let sum = 0,
        weight = 0,
        low = Infinity,
        best = Infinity;
      for (let j = 0; j < N; j += stride) {
        const p = pts[j],
          dx = x - p.x,
          dz = z - p.z,
          q = dx * -p.fz + dz * p.fx > 0 ? 1 : 0,
          t = hypot(dx, dz) - L.stop[q][j],
          base = q ? L.yr[j] : L.yl[j],
          [t0, h0, hR] = skirt(L.kinds[q][j]),
          on = t < t0 ? min(h0, 0) : h0 + (hR - h0) * clamp((t - t0) / (R - t0));
        if (t < best) best = t;
        let v;
        if (t < margin) {
          v = base + min(0, on) - LOOK.sunk;
          if (v < low) low = v;
        } else if (t < R) v = base + on - (LOOK.sunk * (R - t)) / (R - margin);
        else v = base + hR + far(L.kinds[q][j], t) + rough * noise(x, z) * clamp((t - R) / 25);
        const w = 1 / (max(t, 0) + 1.5) ** 6;
        sum += v * w;
        weight += w;
      }
      const k = iz * (nx + 1) + ix;
      H[k] = low < Infinity ? low : sum / weight;
      // The quay is a level apron, blended into the banked shoulders.
      if (quay) H[k] *= clamp((min(x - x0, x1 - x, z - z0, z1 - z) - 6) / 8);
      near[k] = best;
    }
  // The height of the land's own triangles at a point (the same split as the mesh below).
  function height(x, z) {
    const fx = clamp((x - x0) / sx, 0, nx - 1e-6),
      fz = clamp((z - z0) / sz, 0, nz - 1e-6),
      ix = floor(fx),
      iz = floor(fz),
      u = fx - ix,
      v = fz - iz,
      a = H[iz * (nx + 1) + ix],
      b = H[iz * (nx + 1) + ix + 1],
      c = H[(iz + 1) * (nx + 1) + ix + 1],
      d = H[(iz + 1) * (nx + 1) + ix];
    return u + v <= 1 ? a + u * (b - a) + v * (d - a) : c + (1 - u) * (d - c) + (1 - v) * (b - c);
  }
  // The mesh, in square tiles, without what lies wholly under the road or far from it.
  const span = max(6, round(56 / cell)),
    tiles = new Map(),
    reach = pass ? 95 : 120;
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++) {
      const k = iz * (nx + 1) + ix,
        ks = [k, k + 1, k + nx + 2, k + nx + 1],
        ds = ks.map((i) => near[i]);
      if (max(...ds) < -0.3 || (!quay && min(...ds) > reach)) continue;
      const key = floor(iz / span) * 4096 + floor(ix / span);
      let tile = tiles.get(key);
      if (!tile) tiles.set(key, (tile = new Soup()));
      const c = [
          [x0 + ix * sx, H[ks[0]], z0 + iz * sz],
          [x0 + (ix + 1) * sx, H[ks[1]], z0 + iz * sz],
          [x0 + (ix + 1) * sx, H[ks[2]], z0 + (iz + 1) * sz],
          [x0 + ix * sx, H[ks[3]], z0 + (iz + 1) * sz]
        ],
        steep = (max(H[ks[0]], H[ks[1]], H[ks[2]], H[ks[3]]) - min(H[ks[0]], H[ks[1]], H[ks[2]], H[ks[3]])) / cell,
        colour = tonesOf.land(steep, rand);
      const uv = (...list) => list.flatMap((q) => [q[0] / 10, q[2] / 10]);
      tile.tri(c[0], c[3], c[1], colour, uv(c[0], c[3], c[1]));
      tile.tri(c[1], c[3], c[2], shade(colour, 0.94), uv(c[1], c[3], c[2]));
    }
  return { tiles: [...tiles.values()], height, R, cell, skirt, bounds: [x0, z0, x1, z1] };
}

// ---- The colours of a place: the pass's own, turned by the season and the kind ----

function tonesFor(place, m) {
  const city = place.kind === 'city',
    snow = m.snow > 0,
    grass = city ? 0x6e687a : m.grass,
    dark = city ? 0x5a5566 : m.grassDark,
    rock = snow ? 0x8f92a6 : 0x827694;
  return {
    grass,
    dark,
    verge: city ? 0x8a8496 : grass,
    kerb: [0xff958b, 0xffe6d0],
    wall: city ? [0x6f6a80, 0x746e86, 0x6a657b] : [0x8a7d96, 0x857892, 0x8f819a, 0x837690],
    coping: snow ? 0xdfe5ee : 0xb9a9b8,
    cap: snow ? 0xeef2f8 : city ? 0x8d88a0 : 0x9aca52,
    land(steep, rand) {
      if (steep > 0.85) return rand.pick([rock, shade(rock, 0.9), blendHex(rock, grass, 0.25)]);
      const g = rand.pick([grass, shade(grass, 0.95), blendHex(grass, dark, 0.18), blendHex(grass, dark, 0.3)]);
      return steep > 0.55 ? blendHex(g, rock, 0.45) : g;
    },
    lot: 0x4f4458,
    line: 0xffe6d3,
    lit: m.lamps > 0,
    window: m.lamps > 0 ? [0xffd98a, 0xffc46a, 0x2b2c44, 0x2b2c44, 0x34385a] : [0x9fb6cf, 0x8aa3bf, 0x6f86a6],
    block: [0x4a4660, 0x55506c, 0x3f3d58, 0x5d5870, 0x6a6078]
  };
}

// ---- The whole place ----

/**
 * The meshes of a place. `mood` is a place file's mood (or the numbers of mood-plan's plan()); the place's own is
 * taken when it is left out. Gives `chunks` along the road ({ centre, road, solid, flat }: the road's surface with
 * its texture places, everything lit, everything that glows by itself), `tiles` (the land), `trees`
 * ({ kind, x, y, z, h, spin, chunk }), `props` (the models round the place: { model, x, y, z, yaw, tint, r }),
 * `glows` ([x, y, z, size, colour]) and `counts`.
 */
export function build(place, mood = place.mood) {
  const m = mood && mood.grass != null ? mood : moodPlan(mood || {}),
    L = layout(place),
    { line, N, last, P, half, stop, kinds } = L,
    pts = line.pts,
    rand = rng(7919 + (place.id | 0) * 31),
    T = tonesFor(place, m),
    per = max(8, round(LOOK.chunk / line.step)),
    chunks = [],
    trees = [],
    glows = [];
  const chunkOf = (i) => {
    const n = min(floor(i / per), max(0, ceil(last / per) - 1));
    while (chunks.length <= n) chunks.push({ road: new Soup(), solid: new Soup(), flat: new Soup(), centre: [0, 0, 0], from: chunks.length * per });
    return chunks[n];
  };
  const terrain = L.flat ? null : land(L, T, rand);
  const apron = L.kind === 'circuit' ? new Soup() : null;

  // The road, or for a ground the whole lot with the road painted on it.
  if (L.flat) lot(L, chunkOf(0), T);
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % N,
      c = chunkOf(i),
      s = pts[i].s,
      v0 = s / 18,
      v1 = (s + line.step) / 18;
    if (!L.flat) c.road.quad(P(i, -half[i]), P(i, half[i]), P(j, half[j]), P(j, -half[j]), null, [0, v0, 1, v0, 1, v1, 0, v1]);
    else painted(L, c, i, j, T);
    for (const q of [0, 1]) {
      const sd = q ? 1 : -1,
        kind = kinds[q][i],
        st = (k) => stop[q][k],
        // a strip from lateral a (height ha) to lateral b (height hb), both as functions of the sample
        strip = (b, a, ha, e, he, colour) => b.quad(P(i, sd * a(i), ha), P(i, sd * e(i), he), P(j, sd * e(j), he), P(j, sd * a(j), ha), colour),
        w = (k) => half[k],
        sh = (k) => half[k] + LOOK.shoulder,
        face = (k) => st(k) + LOOK.face;
      if (L.flat) continue; // a ground's edges are paint (painted())
      strip(c.solid, w, -0.01, sh, 0.04, T.kerb[floor(i / 2) % 2]);
      if (kind === 'rail') {
        strip(c.solid, sh, 0.038, (k) => face(k) + 0.21, 0, T.verge);
        for (const [y1, d1, y2, d2, colour] of RAIL) strip(c.solid, (k) => face(k) - d1, y1, (k) => face(k) - d2, y2, colour);
        if (i % 3 === 0) railPost(c.solid, (out, y) => P(i, sd * (face(i) + out), y));
      } else if (kind === 'wall') {
        // a retaining wall: a dark foot, two courses of stone leaning back, a light cap, and a rib every six metres
        const stone = T.wall[floor(i / 5) % T.wall.length],
          lean = (h) => (k) => face(k) + 0.22 * (h / LOOK.wall);
        strip(c.solid, sh, 0.038, face, 0, T.verge);
        strip(c.solid, face, 0, lean(0.45), 0.45, shade(stone, 0.72));
        strip(c.solid, lean(0.45), 0.45, lean(1.4), 1.4, stone);
        strip(c.solid, lean(1.4), 1.4, lean(1.43), 1.43, shade(stone, 0.7));
        strip(c.solid, lean(1.43), 1.43, lean(LOOK.wall - 0.16), LOOK.wall - 0.16, shade(stone, 1.06));
        strip(c.solid, (k) => lean(LOOK.wall - 0.16)(k) - 0.09, LOOK.wall - 0.16, (k) => lean(LOOK.wall)(k) - 0.09, LOOK.wall, T.coping);
        strip(c.solid, (k) => lean(LOOK.wall)(k) - 0.09, LOOK.wall, (k) => st(k) + 1.2, LOOK.wall, T.cap);
        if (i % 6 === 0) {
          const rib = (out, y, a) => P(i, sd * (face(i) + out), y, a);
          for (const a of [-0.22, 0.22]) c.solid.quad(rib(-0.1, 0, a), rib(0.14, LOOK.wall - 0.1, a), rib(0.3, LOOK.wall - 0.1, a), rib(0.1, 0, a), shade(stone, 0.8));
          c.solid.quad(rib(-0.1, 0, -0.22), rib(-0.1, 0, 0.22), rib(0.14, LOOK.wall - 0.1, 0.22), rib(0.14, LOOK.wall - 0.1, -0.22), shade(stone, 0.92));
        }
        if (L.kind !== 'pass') strip(c.solid, (k) => st(k) + 1.2, LOOK.wall, (k) => st(k) + 1.25, 0, shade(stone, 0.8));
      } else if (kind === 'kerb') {
        strip(c.solid, sh, 0.038, face, 0, T.verge);
        const block = floor(i / 4) % 2 ? 0xf2ede8 : 0xe2506e;
        strip(c.solid, face, 0, face, 0.55, block);
        strip(c.solid, face, 0.55, (k) => face(k) + 0.3, 0.55, shade(block, 0.9));
        strip(c.solid, (k) => face(k) + 0.3, 0.55, (k) => face(k) + 0.36, 0, shade(block, 0.75));
      } else {
        strip(c.solid, sh, 0.038, (k) => face(k) + 0.3, 0, T.verge);
        if (i % 8 === 0) {
          tube(c.solid, P(i, sd * face(i), -0.1), P(i, sd * face(i), 0.95), 0.06, 0.05, 0xf2ede8, 5);
          const a = P(i, sd * (face(i) - 0.07), 0.62),
            e = P(i, sd * (face(i) - 0.07), 0.86);
          c.flat.quad(add(a, [pts[i].fx, 0, pts[i].fz], -0.05), add(a, [pts[i].fx, 0, pts[i].fz], 0.05), add(e, [pts[i].fx, 0, pts[i].fz], 0.05), add(e, [pts[i].fx, 0, pts[i].fz], -0.05), sd > 0 ? 0xff6d90 : 0xffd5a0);
        }
      }
      // The skirt: from behind the edge to where the land takes over.
      if (i % 2 === 0 || i === last - 1) {
        const k2 = i % 2 === 0 ? min(i + 2, last) % N : j,
          end = (k) => {
            const p = pts[k],
              inner = p.k * sd > 1e-4 ? 0.9 / abs(p.k) : Infinity,
              out = min(st(k) + terrain.R, max(st(k) + 1.5, inner)),
              x = p.x - p.fz * sd * out,
              z = p.z + p.fx * sd * out;
            return [x, terrain.height(x, z) - 0.04, z];
          },
          from = (k) => {
            const [t0, h0] = terrain.skirt(kinds[q][k]);
            return P(k, sd * (st(k) + t0), h0);
          },
          a = from(i),
          b = from(k2),
          e = end(k2),
          f = end(i),
          steep = abs(f[1] - a[1]) / max(1, hypot(f[0] - a[0], f[2] - a[2]));
        c.solid.quad(a, f, e, b, T.land(steep, rand));
        apron?.quad(a, f, e, b);
      }
      // Reflectors and the edge line's studs, as on the pass.
      if (i % 4 === 0) {
        const stud = (d, l) => P(i, sd * (half[i] - d), 0.015, l);
        c.flat.quad(stud(0.8, 0), stud(0.67, 0), stud(0.67, 0.23), stud(0.8, 0.23), 0xffd5a0);
      }
      // Lamps: on a rail the pass's lamp on the rail, elsewhere a street lamp behind the edge.
      const lit = L.lamps[i] === 'both' || L.lamps[i] === (q ? 'right' : 'left');
      if (lit && kind === 'rail' && (i + 3) % round(LOOK.railLampEvery / line.step) === 0 /* where the road's shader has the lamps' pools */) {
        railLamp(c.flat, (a, y, t) => P(i, sd * (face(i) + a), y, t));
        glows.push([...P(i, sd * (face(i) - 0.19), 1.005, -0.1), 1.13, 0xff9125]);
      } else if (lit && kind !== 'rail' && i % round(LOOK.lampEvery / line.step) === (q ? 0 : round(LOOK.lampEvery / line.step / 2))) {
        const out = kind === 'wall' ? st(i) + 0.7 : st(i) + 0.75;
        streetLamp(c, glows, P(i, sd * out, kind === 'wall' ? LOOK.wall : 0), -sd * -pts[i].fz, -sd * pts[i].fx, T);
      }
      // Trees, behind the skirt's first metres.
      const wooded = L.trees[i] === 'both' || L.trees[i] === (q ? 'right' : 'left');
      if (wooded && i % 2 === 0) {
        const city = L.kind === 'city',
          every = city ? 14 : 7;
        if (i % (2 * round(every / line.step / 2)) === 0 && (city || rand() < 0.8)) {
          const p = pts[i],
            inner = p.k * sd > 1e-4 ? 0.9 / abs(p.k) : Infinity,
            reach = min(st(i) + terrain.R, max(st(i) + 1.5, inner)),
            [t0, h0] = terrain.skirt(kind),
            out = city ? st(i) + 1.6 : st(i) + rand.range(max(2.6, t0 + 1.2), terrain.R + 7),
            x = p.x - p.fz * sd * out,
            z = p.z + p.fx * sd * out;
          if (out < inner && clear(L, x, z, i)) {
            let y;
            if (out < reach) {
              const a = P(i, sd * (st(i) + t0), h0)[1],
                ex = p.x - p.fz * sd * reach,
                ez = p.z + p.fx * sd * reach;
              y = mix(a, terrain.height(ex, ez), clamp((out - st(i) - t0) / max(0.1, reach - st(i) - t0)));
            } else y = terrain.height(x, z);
            const cherry = rand() < m.cherry;
            trees.push({ kind: cherry ? 'cherry' : 'pine', x, y: y - (cherry ? 0.1 : 0.4), z, h: city ? rand.range(3.4, 4.6) : cherry ? rand.range(5.1, 8.2) : rand.range(5, 10.2), spin: rand() * TAU, chunk: chunks.indexOf(c) });
          }
        }
      }
    }
  }
  if (!L.closed && !L.flat) for (const endAt of [0, N - 1]) cap(L, chunkOf(min(endAt, last - 1)), endAt, terrain, T, rand);
  marks(L, place, chunkOf, T);
  for (const o of place.objects || []) thing(L, o, chunkOf, glows, terrain, T);
  // A circuit has something standing between the kerb and what lies behind: barrels and stacks of tyres in front
  // of the barrier, by a seeded rule, a metre inside where the car is stopped (scenery, as the file's own things).
  if (L.kind === 'circuit')
    for (let i = 9; i < L.last - 4; i += 1 + floor(rand.range(9, 22))) {
      const q = rand() < 0.5 ? 0 : 1,
        sd = q ? 1 : -1;
      if (L.kinds[q][i] !== 'kerb' && L.kinds[q][i] !== 'open') continue;
      const n = rand.pick([1, 2, 3]),
        type = rand.pick(['tyres', 'tyres', 'barrel']);
      for (let k = 0; k < n; k++) {
        const [x, , z] = P(min(L.last - 1, i + k), sd * (L.stop[q][i] - 1 - (type === 'barrel' ? 0.2 * (k % 2) : 0)), 0, 0);
        thing(L, { type, x, z, h: 0 }, chunkOf, glows, terrain, T);
      }
    }
  if (apron) terrain.apron = (x, z) => apronHeight(apron.p, x, z, terrain.height(x, z));
  const props = terrain ? surroundings(L, chunkOf, chunks, terrain, rand) : [];

  // Where each chunk is, for the choice of near and far trees.
  chunks.forEach((c, n) => {
    const a = pts[min(n * per + floor(per / 2), N - 1)];
    c.centre = [a.x, a.y, a.z];
  });
  const tiles = terrain ? terrain.tiles : [around(L, T)];
  const count = (list) => list.reduce((n, b) => n + b.triangles, 0);
  return {
    layout: L,
    chunks,
    tiles,
    trees,
    props,
    harbour: apron ? waterfront(terrain.bounds, terrain.apron) : null,
    // For plantVerge (materials/pass-light.js): a place on the ground `offset` metres behind what stands at the
    // edge of the road at `s`, or null where nothing may grow: beyond the ends, on another stretch of road, in a
    // model, and (trees, offset from 3.9 m) where the stretch has no trees.
    verge: terrain && !L.flat && L.kind !== 'city' ? (s, side, offset) => {
      const i = round(s / L.line.step),
        q = side > 0 ? 1 : 0;
      if (i < 1 || i >= L.last) return null;
      if (offset >= 3.9 && !(L.trees[i] === 'both' || L.trees[i] === (q ? 'right' : 'left'))) return null;
      const [x, , z] = L.P(i, side * (L.stop[q][i] + 0.9 + offset), 0, 0);
      if (!clear(L, x, z, i)) return null;
      for (const o of props) if (o.y0 && hypot(x - o.x, z - o.z) < o.r + 1.2) return null;
      return { x, y: terrain.height(x, z), z };
    } : null,
    glows,
    height: terrain ? terrain.height : () => pts[0].y,
    counts: {
      road: count(chunks.map((c) => c.road)),
      solid: count(chunks.map((c) => c.solid)),
      flat: count(chunks.map((c) => c.flat)),
      land: count(tiles),
      trees: trees.length,
      props: props.length,
      glows: glows.length,
      chunks: chunks.length,
      tiles: tiles.length
    }
  };
}

// Whether a point is clear of every other part of the road (a tree must not stand on the next hairpin).
function clear(L, x, z, own) {
  const pts = L.line.pts;
  for (let j = 0; j < L.N; j += 2) {
    const p = pts[j],
      d = hypot(x - p.x, z - p.z);
    if (d < max(L.stop[0][j], L.stop[1][j]) + 2.2 && abs(j - own) > 4) {
      const lat = (x - p.x) * -p.fz + (z - p.z) * p.fx;
      if (d < L.stop[lat > 0 ? 1 : 0][j] + 2.2) return false;
    }
  }
  return true;
}

function railPost(b, at) {
  tube(b, at(0.1, -0.13), at(0.1, 0.84), 0.108, 0.113, 0x716985, 7);
  tube(b, at(0.1, -0.065), at(0.1, 0.093), 0.176, 0.148, 0x948794, 7);
}
function railLamp(flat, q) {
  const base = [q(-0.148, 0.863, -0.164), q(0.129, 0.863, -0.164), q(0.129, 0.863, 0.156), q(-0.148, 0.863, 0.156)],
    top = [q(-0.124, 1.1, -0.125), q(0.106, 1.1, -0.125), q(0.106, 1.1, 0.118), q(-0.124, 1.1, 0.118)];
  for (let l = 0; l < 4; l++) {
    const n = (l + 1) % 4;
    flat.quad(base[l], base[n], top[n], top[l], l === 0 ? 0xffd564 : 0xffb237);
  }
  flat.quad(...top, 0xffdd80);
}
// A street lamp: a post, an arm towards (ax, az) and a head that glows.
function streetLamp(c, glows, foot, ax, az, T) {
  const top = add(foot, [0, 5.2, 0]),
    tip = add(top, [ax * 1.5, 0.25, az * 1.5]);
  tube(c.solid, add(foot, [0, -0.3, 0]), top, 0.09, 0.06, 0x716985, 6);
  tube(c.solid, top, tip, 0.05, 0.045, 0x716985, 5);
  box(c.flat, add(tip, [0, -0.16, 0]), ax, az, 0.32, 0.13, 0.12, T.lit ? 0xffd98a : 0xf0e6d8);
  glows.push([tip[0], tip[1] - 0.2, tip[2], T.lit ? 3.2 : 1.2, 0xffb45a]);
}

// The end of a road from A to B: the land closed round it, and a barrier across.
function cap(L, c, i, terrain, T, rand) {
  const p = L.line.pts[i],
    dir = i ? 1 : -1, // out of the road
    centre = L.P(i, 0, -0.02),
    ring = [];
  for (let k = 0; k <= 8; k++) {
    const a = (k / 8 - 0.5) * PI, // from the left round the end to the right
      lat = sin(a),
      out = cos(a),
      r = (lat > 0 ? L.stop[1][i] : L.stop[0][i]) + terrain.R,
      x = p.x - p.fz * lat * r + p.fx * dir * out * r,
      z = p.z + p.fx * lat * r + p.fz * dir * out * r;
    ring.push([x, terrain.height(x, z) - 0.04, z]);
  }
  for (let k = 0; k < 8; k++) c.solid.tri(centre, dir > 0 ? ring[k + 1] : ring[k], dir > 0 ? ring[k] : ring[k + 1], T.land(0, rand));
  // the barrier where the physics ends the road (ground(): one metre inside the end)
  const at = i ? max(0, i - 1) : min(1, L.N - 1),
    wl = L.stop[0][at] + 0.4,
    wr = L.stop[1][at] + 0.4;
  for (let x = -wl; x < wr; x += 1.2) {
    const a = L.P(at, x, 0, dir * 0.5),
      b = L.P(at, min(x + 1.2, wr), 0, dir * 0.5),
      red = round((x + wl) / 1.2) % 2;
    c.solid.quad(a, b, add(b, [0, 0.9, 0]), add(a, [0, 0.9, 0]), red ? 0xe2506e : 0xf2ede8);
    c.solid.quad(add(a, [0, 0.9, 0]), add(b, [0, 0.9, 0]), add(add(b, [0, 0.9, 0]), [p.fx, 0, p.fz], dir * 0.4), add(add(a, [0, 0.9, 0]), [p.fx, 0, p.fz], dir * 0.4), red ? 0xb93f58 : 0xd8d2cc);
  }
}

// A ground: the lot as strips of asphalt (the road's texture without its lines).
function lot(L, c, T) {
  const g = L.place.ground || { x0: L.place.bounds[0][0], z0: L.place.bounds[0][1], x1: L.place.bounds[2][0], z1: L.place.bounds[2][1] },
    y = L.line.pts[0].y;
  let flip = false;
  for (let x = g.x0; x < g.x1 - 1e-6; x += 12) {
    const e = min(x + 12, g.x1),
      ua = flip ? 0.46 : 0.08,
      ub = mix(ua, flip ? 0.08 : 0.46, (e - x) / 12);
    for (let z = g.z0; z < g.z1 - 1e-6; z += 24) {
      const f = min(z + 24, g.z1);
      c.road.quad([x, y, f], [e, y, f], [e, y, z], [x, y, z], null, [ua, f / 18, ub, f / 18, ub, z / 18, ua, z / 18]);
    }
    flip = !flip;
  }
  // the lot's own edge: a painted line and a low kerb all round
  const corners = [
    [g.x0, g.z0],
    [g.x1, g.z0],
    [g.x1, g.z1],
    [g.x0, g.z1]
  ];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k],
      [bx, bz] = corners[(k + 1) % 4],
      len = hypot(bx - ax, bz - az),
      fx = (bx - ax) / len,
      fz = (bz - az) / len;
    for (let d = 0; d < len; d += 4) {
      const e = min(d + 4, len),
        o = [ax + fx * (d + e) / 2, y, az + fz * (d + e) / 2];
      box(c.solid, add(o, [fz * 0.2, 0, -fx * 0.2]), fx, fz, (e - d) / 2, 0.2, 0.5, round(d / 4) % 2 ? 0xf2ede8 : 0xe2506e);
    }
  }
}
// A ground's road is paint: the two edge lines and a broken centre line.
function painted(L, c, i, j, T) {
  const { P, half } = L,
    line = (x0, x1) => c.flat.quad(P(i, x0(i), 0.012), P(i, x1(i), 0.012), P(j, x1(j), 0.012), P(j, x0(j), 0.012), T.line);
  line((k) => -half[k], (k) => -half[k] + 0.14);
  line((k) => half[k] - 0.14, (k) => half[k]);
  if (i % 6 < 3) line(() => -0.06, () => 0.06);
}
// Round a ground: level land as far as the fog.
function around(L, T) {
  const b = new Soup(),
    g = L.place.ground || { x0: L.place.bounds[0][0], z0: L.place.bounds[0][1], x1: L.place.bounds[2][0], z1: L.place.bounds[2][1] },
    y = L.line.pts[0].y - 0.02,
    far = 260,
    xs = [g.x0 - far, g.x0, g.x1, g.x1 + far],
    zs = [g.z0 - far, g.z0, g.z1, g.z1 + far];
  for (let a = 0; a < 3; a++)
    for (let c = 0; c < 3; c++) {
      if (a === 1 && c === 1) continue;
      b.quad([xs[a], y, zs[c + 1]], [xs[a + 1], y, zs[c + 1]], [xs[a + 1], y, zs[c]], [xs[a], y, zs[c]], (a + c) % 2 ? T.grass : shade(T.grass, 0.96));
    }
  return b;
}

// The start line, the grid's boxes, the gates and the zones, painted or set up from the compiled part.
function marks(L, place, chunkOf, T) {
  const { line, P, half, where } = L,
    lift = 0.014;
  const across = (s, depth, colours) => {
    const { i } = where(s),
      c = chunkOf(min(i, L.last - 1)),
      w = half[i],
      n = max(8, round((2 * w) / 0.2));
    for (let row = 0; row < colours; row++)
      for (let k = 0; k < n; k++) {
        const a = -w + (2 * w * k) / n,
          b = -w + (2 * w * (k + 1)) / n,
          z0 = (row * depth) / colours,
          z1 = ((row + 1) * depth) / colours;
        c.flat.quad(P(i, a, lift, z0), P(i, b, lift, z0), P(i, b, lift, z1), P(i, a, lift, z1), (k + row) % 2 ? 0xfff5f5 : 0x2a1c30);
      }
  };
  const gates = place.gates || [];
  gates.forEach((g, n) => {
    const finish = n === 0 || (!place.closed && n === gates.length - 1);
    if (finish) across(g.s, 0.6, 3); // squares of 0.2 m, three rows
    const { i } = where(g.s),
      c = chunkOf(min(i, L.last - 1));
    // a post with a pink band at each edge of the road
    for (const sd of [-1, 1]) {
      const x = sd * (L.flat ? half[i] + 0.4 : min(L.stop[sd > 0 ? 1 : 0][i] - 0.15, half[i] + 0.35)),
        foot = P(i, x, 0);
      tube(c.solid, foot, add(foot, [0, finish ? 2.6 : 1.5, 0]), 0.07, 0.06, 0xf2ede8, 5);
      tube(c.flat, add(foot, [0, finish ? 2.2 : 1.1, 0]), add(foot, [0, finish ? 2.6 : 1.5, 0]), 0.09, 0.09, finish ? 0xff4282 : 0xffcb63, 5);
    }
  });
  for (const slot of place.grid || []) {
    const { i } = where(slot.s),
      c = chunkOf(min(i, L.last - 1)),
      x = slot.side,
      l = (x0, x1, a0, a1) => c.flat.quad(P(i, x0, lift, a0), P(i, x1, lift, a0), P(i, x1, lift, a1), P(i, x0, lift, a1), 0xfff5f5);
    l(x - 1.05, x + 1.05, 2.3, 2.42);
    l(x - 1.05, x - 0.93, 0.9, 2.42);
    l(x + 0.93, x + 1.05, 0.9, 2.42);
  }
  // a drift zone: a pink band along the inside of its edge
  for (const z of place.zones || []) {
    const sd = z.side === 'right' ? 1 : -1,
      len = z.to >= z.from ? z.to - z.from : line.length - z.from + z.to;
    for (let d = 0; d < len; d += line.step) {
      const { i, j } = where(z.from + d),
        c = chunkOf(min(i, L.last - 1));
      c.flat.quad(P(i, sd * (half[i] - 0.62), lift), P(i, sd * (half[i] - 0.3), lift), P(j, sd * (half[j] - 0.3), lift), P(j, sd * (half[j] - 0.62), lift), 0xff6d90);
    }
  }
}

// One thing set down in the place: where it stands (on the road's ground, or on the land) and its shape.
function thing(L, o, chunkOf, glows, terrain, T) {
  const pts = L.line.pts;
  let best = 0,
    d2 = Infinity;
  for (let i = 0; i < L.N; i++) {
    const d = (pts[i].x - o.x) ** 2 + (pts[i].z - o.z) ** 2;
    if (d < d2) {
      d2 = d;
      best = i;
    }
  }
  const p = pts[best],
    lat = (o.x - p.x) * -p.fz + (o.z - p.z) * p.fx,
    onRoad = L.flat || abs(lat) < L.stop[lat > 0 ? 1 : 0][best] + 0.5,
    y = onRoad ? L.P(best, lat)[1] : terrain.height(o.x, o.z),
    c = chunkOf(min(best, L.last - 1)),
    foot = [o.x, y, o.z],
    fx = sin(o.h || 0), // a heading is atan2(dx, dz)
    fz = cos(o.h || 0),
    up = (h) => add(foot, [0, h, 0]);
  if (o.type === 'cone') {
    box(c.solid, foot, fx, fz, 0.2, 0.2, 0.035, 0xff7a3d);
    tube(c.solid, up(0.035), up(0.3), 0.15, 0.09, 0xff7a3d, 8);
    tube(c.solid, up(0.3), up(0.44), 0.09, 0.06, 0xfff5f5, 8);
    tube(c.solid, up(0.44), up(0.66), 0.06, 0.02, 0xff7a3d, 8);
  } else if (o.type === 'tyres') {
    for (let k = 0; k < 3; k++) {
      tube(c.solid, up(k * 0.24), up(k * 0.24 + 0.22), 0.36, 0.36, k % 2 ? 0x2c2434 : 0x3a3044, 10);
      tube(c.solid, up(k * 0.24 + 0.22), up(k * 0.24 + 0.221), 0.36, 0.17, 0x221b2a, 10);
    }
    tube(c.solid, up(0.7), up(0.72), 0.37, 0.37, 0xf2ede8, 10);
  } else if (o.type === 'barrel') {
    [0xe2506e, 0xf2ede8, 0xe2506e, 0xf2ede8].forEach((colour, k) => tube(c.solid, up(k * 0.24), up(k * 0.24 + 0.24), 0.3, 0.3, colour, 10));
    tube(c.solid, up(0.96), up(0.961), 0.3, 0.01, 0xc4405a, 10);
  } else if (o.type === 'sign') {
    // the pass's arrow board, facing against the heading
    const b = (u, v, d = 0) => [foot[0] - fz * u + fx * d, foot[1] + v, foot[2] + fx * u + fz * d];
    tube(c.solid, b(-0.9, -0.2), b(-0.9, 1.1), 0.05, 0.05, 0x716985, 5);
    tube(c.solid, b(0.9, -0.2), b(0.9, 1.1), 0.05, 0.05, 0x716985, 5);
    c.flat.quad(b(-1.3, 1.0), b(1.3, 1.0), b(1.3, 2.05), b(-1.3, 2.05), 0x512d45);
    c.flat.quad(b(1.3, 1.0, 0.02), b(-1.3, 1.0, 0.02), b(-1.3, 2.05, 0.02), b(1.3, 2.05, 0.02), 0x3a2034);
    for (const x of [-0.6, 0.6]) {
      const a = (u, v) => b(x + u, v, -0.035);
      c.flat.quad(a(-0.5, 1.97), a(0.05, 1.97), a(0.5, 1.525), a(-0.05, 1.525), 0xff6d90);
      c.flat.quad(a(-0.05, 1.525), a(0.5, 1.525), a(0.05, 1.08), a(-0.5, 1.08), 0xff6d90);
    }
    glows.push([foot[0], foot[1] + 1.5, foot[2], 3.2, 0xff1355]);
  } else if (o.type === 'lamp') streetLamp(c, glows, foot, fx, fz, T);
}

/**
 * The models that stand round a place (game/assets/props/): their size on the ground as half lengths along their
 * own x and z, and which kind of place sets them up how often. `near`: set close to the road, facing it.
 */
export const PROPS = {
  'quay-wall': { x: 5, z: 0.59, high: 3, harbour: true },
  'container-ship': { x: 60, z: 10.47, high: 32.05, harbour: true },
  'fishing-boat': { x: 4.5, z: 1.61, high: 5.76, harbour: true },
  'bollard-rope': { x: 0.76, z: 0.36, high: 0.63, harbour: true },
  'harbour-lamp': { x: 1.49, z: 0.51, high: 9.07, harbour: true, circuit: 3 },
  'pallets-barrels': { x: 1.26, z: 0.52, high: 1.1, harbour: true, circuit: 5 },
  forklift: { x: 1.92, z: 0.74, high: 2.64, harbour: true, circuit: 3 },
  container: { x: 3.04, z: 1.24, high: 2.59, circuit: 10 },
  warehouse: { x: 10.3, z: 7.4, high: 8.9, circuit: 3 },
  crane: { x: 11, z: 3.6, high: 14.4, circuit: 2.2 },
  'tower-block': { x: 8.1, z: 6.65, high: 43.8, city: 6 },
  vending: { x: 0.6, z: 0.46, high: 1.9, city: 1.5, near: true },
  'neon-sign': { x: 1.75, z: 0.2, high: 1.54, city: 1.5, near: true, lift: 3.1 }
};
const TINTS = [0xffffff, 0xff9d8c, 0x8fc6ff, 0xa9e6a2, 0xffd480, 0xd9b3ff];

// What stands round a circuit (a harbour: containers in stacks, halls, cranes) or a city (tower blocks, vending
// machines, neon signs): set by a seeded rule beside the road, each a clear metre behind where the car is stopped
// (measured with the circle round the model, so no corner reaches the road) and clear of each other.
function surroundings(L, chunkOf, chunks, terrain, rand) {
  const pts = L.line.pts,
    kinds = Object.entries(PROPS).filter(([, p]) => p[L.kind]),
    total = kinds.reduce((n, [, p]) => n + p[L.kind], 0),
    out = [],
    every = max(1, round(7 / L.line.step));
  if (!total) return out;
  // a harbour shows what it is from the start line: the first free places take a crane and a hall
  const first = L.kind === 'circuit' ? ['crane', 'warehouse'] : [];
  for (let i = 0; i < L.last; i += every)
    for (const q of [0, 1]) {
      if (rand() < 0.25) continue;
      let pickAt = rand() * total,
        name = kinds[0][0];
      for (const [k, p] of kinds) {
        if ((pickAt -= p[L.kind]) <= 0) {
          name = k;
          break;
        }
      }
      const wanted = i > 12 && first.length ? first[0] : null;
      if (wanted) name = wanted;
      const model = PROPS[name],
        sd = q ? 1 : -1,
        p = pts[i],
        r = hypot(model.x, model.z),
        away = L.stop[q][i] + r + 1 + (model.near || wanted ? 0.3 : rand.range(0.5, 7)),
        x = p.x - p.fz * sd * away,
        z = p.z + p.fx * sd * away;
      const [x0, z0, x1, z1] = terrain.bounds;
      let free = L.kind !== 'circuit' || min(x - x0, x1 - x, z - z0, z1 - z) >= r + 4;
      for (let j = 0; j < L.N && free; j++) if (hypot(x - pts[j].x, z - pts[j].z) < max(L.stop[0][j], L.stop[1][j]) + r + 1) free = false;
      for (const o of out) if (free && o.y0 && hypot(x - o.x, z - o.z) < r + o.r + 0.6) free = false;
      if (!free) continue;
      if (wanted) first.shift();
      const y = (terrain.apron || terrain.height)(x, z) - 0.04,
        // along the road, or (near) with its front to the road; a model's long side is its x, its front +z
        yaw = model.near ? Math.atan2(sd * p.fz, -sd * p.fx) : Math.atan2(-p.fz, p.fx) + (name === 'container' ? rand.range(-0.06, 0.06) : 0),
        chunk = chunks.indexOf(chunkOf(i)),
        stack = name === 'container' ? rand.pick([1, 1, 2, 2, 3]) : 1;
      for (let k = 0; k < stack; k++)
        out.push({ model: name, x, y: y + k * model.high + (model.lift || 0), z, yaw: yaw + (k ? rand.range(-0.03, 0.03) : 0), tint: name === 'container' ? rand.pick(TINTS) : 0xffffff, chunk, r, y0: k === 0 });
      if (model.lift) {
        const c = chunkOf(i);
        for (const e of [-1.2, 1.2]) tube(c.solid, [x + Math.cos(yaw) * e, y - 0.2, z - Math.sin(yaw) * e], [x + Math.cos(yaw) * e, y + model.lift + 0.1, z - Math.sin(yaw) * e], 0.06, 0.05, 0x716985, 5);
      }
    }
  return out;
}

// Each side uses the wall's local X for its length and +Z for the open water.
// Fit equal bays to avoid a short final section or a gap at the corner.
function waterfront(bounds, height) {
  const [x0, z0, x1, z1] = bounds, width = x1 - x0, length = z1 - z0;
  const level = -1.6, props = [];
  function side(x, z, span, yaw) {
    const n = max(1, round(span / 10)), step = span / n;
    function put(model, along, out, y, scale = 1) {
      const shape = PROPS[model];
      props.push({ model, x: x + along * cos(yaw) + out * sin(yaw), y,
        z: z - along * sin(yaw) + out * cos(yaw), yaw, scale, r: hypot(shape.x * scale, shape.z) });
    }
    for (let i = 0; i < n; i++) {
      const along = (i + 0.5) * step;
      put('quay-wall', along, 0, 0.025, step / 10);
      if (i % 2 === 0) put('bollard-rope', along, -1.1, 0);
      if (i % 4 === 1) put('harbour-lamp', along, -2, 0);
      if (i % 7 === 2) put('fishing-boat', along, 3.4, level);
    }
  }
  side(x0, z1, width, 0);
  side(x1, z1, length, PI / 2);
  side(x1, z0, width, PI);
  side(x0, z0, length, -PI / 2);
  function ship(x, z, yaw) {
    props.push({ model: 'container-ship', x, y: level, z, yaw, r: 61 });
  }
  ship(x0 + width * 0.31, z1 + 34, PI);
  ship(x1 - width * 0.35, z0 - 42, 0);
  ship(x0 - 51, (z0 + z1) / 2, PI / 2);
  return { bounds, level, props, height };
}

// The land grid dips under the shoulders. Cargo and lamps stand on the visible
// apron triangles above it. This height is for scenery only, never for driving.
function apronHeight(p, x, z, high) {
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i], az = p[i + 2], bx = p[i + 3], bz = p[i + 5], cx = p[i + 6], cz = p[i + 8];
    if (x < min(ax, bx, cx) || x > max(ax, bx, cx) || z < min(az, bz, cz) || z > max(az, bz, cz)) continue;
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (abs(d) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (u >= 0 && v >= 0 && u + v <= 1) high = max(high, u * p[i + 1] + v * p[i + 4] + (1 - u - v) * p[i + 7]);
  }
  return high;
}
