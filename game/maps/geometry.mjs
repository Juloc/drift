// The geometry of a built place (docs/MAPS.md), as plain numbers: the smooth line through the control points, even
// samples along it, its bends, edges and corners, the checks a road must pass, and compile(), which fills the part
// of a place file the server reads (loop length, gates, grid, bounds, centre line). No drawing, no package; it runs
// in node (geometry.test.mjs) and in the editor page.
//
// The measure is the game's: x and z on the ground in metres, y the height, the direction of travel (fx, fz) and
// its right-hand side (-fz, fx); a heading h is atan2(fx, fz) as on the wire. `s` is the way along the line in
// metres, measured on the road itself (with its climbs), as game/sakura/road.js measures the pass.
//
// The curve is the pass's own: a centripetal Catmull-Rom curve (three.js's CatmullRomCurve3 does the same sums),
// sampled about a metre apart, with the direction at s taken from s ± 1.6 m. So the pass's control points give
// the pass's track file again (sakura.test.mjs).
import { GENERATED } from './place.mjs';

const { hypot, abs, min, max, ceil, floor, round, atan2, acos, PI } = Math;
const r2 = (v) => round(v * 100) / 100,
  r3 = (v) => round(v * 1000) / 1000,
  r4 = (v) => round(v * 10000) / 10000;
const clamp = (v, a, b) => max(a, min(v, b));

/** The named numbers of the builder: how the line is measured and what a road must keep. */
export const RULES = {
  fine: 4, // points per metre the curve is measured with
  step: 1, // the even samples, m apart (a little less: the length is divided evenly)
  tangent: 1.6, // the direction at s is the line from s - 1.6 to s + 1.6 (road.js's frame)
  bend: 3, // the bend at s is the circle through s - 3, s and s + 3
  innerRadius: 3.5, // a corner's inner edge keeps at least this radius: the centre line needs half the width more
  gap: 2, // between the edges of two stretches that are not neighbours, m
  apart: 3, // "not neighbours": further apart along the line than 3 times the distance they must keep
  bridge: 5, // a stretch this much higher or lower is over or under, not beside
  slope: 0.18, // steeper than 18 % is a warning
  spacing: 2, // control points closer than this make a kink
  cornerRadius: 80, // a corner is a stretch that bends one way tighter than this ...
  cornerLength: 9, // ... for at least this long
  gateEvery: 300, // a gate about every 300 m
  gateHalf: 12, // half a gate: wider than the road, so a wide line still counts
  finish: 30, // A to B: the last gate stands this far before the end
  rowFirst: 1.5, // the grid: the first row behind the line ...
  rowStep: 7, // ... the next ones this far behind each other
  slots: 8,
  carLength: 4.6,
  margin: 30, // the bounds: the road plus 30 m
  centre: 256, // points of the centre line the file carries
  clipReach: 20 // a clip further from the road than this is a warning
};

// ---- The curve ----

// One piece of the curve from p1 to p2 as three cubics (x, y, z): the sums of three.js's centripetal curve.
function piece(p0, p1, p2, p3) {
  const d = (a, b) => ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2) ** 0.25;
  let dt0 = d(p0, p1),
    dt1 = d(p1, p2),
    dt2 = d(p2, p3);
  if (dt1 < 1e-4) dt1 = 1;
  if (dt0 < 1e-4) dt0 = dt1;
  if (dt2 < 1e-4) dt2 = dt1;
  return ['x', 'y', 'z'].map((c) => {
    const x0 = p0[c],
      x1 = p1[c],
      x2 = p2[c],
      x3 = p3[c],
      t1 = ((x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1) * dt1,
      t2 = ((x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2) * dt1;
    return [x1, t1, -3 * x1 + 3 * x2 - 2 * t1 - t2, 2 * x1 - 2 * x2 + t1 + t2];
  });
}

/**
 * The curve through the control points as a fine line of points: `x`, `y`, `z`, `far` (the way to each point) and
 * `knots` (the way to each control point; for a loop one more, the whole length).
 */
export function trace(points, closed = false) {
  const P = points.map((p) => ({ x: p.x, y: p.y || 0, z: p.z })),
    n = P.length,
    pieces = closed ? n : n - 1,
    get = (i) => P[((i % n) + n) % n],
    past = (a, b) => ({ x: 2 * a.x - b.x, y: 2 * a.y - b.y, z: 2 * a.z - b.z }),
    x = [],
    y = [],
    z = [],
    far = [],
    knots = [];
  let total = 0;
  const add = (px, py, pz) => {
    const k = x.length;
    if (k) total += hypot(px - x[k - 1], py - y[k - 1], pz - z[k - 1]);
    x.push(px);
    y.push(py);
    z.push(pz);
    far.push(total);
  };
  for (let i = 0; i < pieces; i++) {
    const p1 = get(i),
      p2 = get(i + 1),
      p0 = closed || i > 0 ? get(i - 1) : past(p1, p2),
      p3 = closed || i + 2 < n ? get(i + 2) : past(p2, p1),
      [cx, cy, cz] = piece(p0, p1, p2, p3),
      parts = clamp(ceil(hypot(p2.x - p1.x, p2.y - p1.y, p2.z - p1.z) * RULES.fine), 8, 4000);
    for (let j = 0; j < parts; j++) {
      const t = j / parts,
        at = (c) => c[0] + t * (c[1] + t * (c[2] + t * c[3]));
      add(at(cx), at(cy), at(cz));
      if (!j) knots.push(total);
    }
  }
  const end = closed ? P[0] : P[n - 1];
  add(end.x, end.y, end.z);
  knots.push(total);
  return { x, y, z, far, knots, total };
}

/**
 * The line of a place: even samples along the curve, about a metre apart. Each has its way `s`, its place, the
 * direction of travel on the ground (fx, fz), the climb (`slope`, height per metre of way), the bend `k`
 * (1 / radius, positive to the right), and the road's `width` and `bank` there. Null when the points make no line.
 */
export function sample(points, closed = false) {
  if (!Array.isArray(points) || points.length < (closed ? 3 : 2)) return null;
  const t = trace(points, closed),
    total = t.total;
  if (!(total > 2 * RULES.tangent)) return null;
  const parts = max(closed ? 4 : 1, ceil(total / RULES.step)),
    step = total / parts,
    N = closed ? parts : parts + 1,
    n = points.length,
    pts = [];
  for (let i = 0, j = 0, k = 0; i < N; i++) {
    const s = min(i * step, total);
    while (j < t.far.length - 2 && t.far[j + 1] < s) j++;
    const span = t.far[j + 1] - t.far[j],
      u = span > 0 ? (s - t.far[j]) / span : 0;
    while (k < t.knots.length - 2 && t.knots[k + 1] <= s) k++;
    const a = points[k],
      b = points[(k + 1) % n],
      reach = t.knots[k + 1] - t.knots[k],
      f = reach > 0 ? clamp((s - t.knots[k]) / reach, 0, 1) : 0,
      ease = f * f * (3 - 2 * f);
    pts.push({
      s,
      x: t.x[j] + (t.x[j + 1] - t.x[j]) * u,
      y: t.y[j] + (t.y[j + 1] - t.y[j]) * u,
      z: t.z[j] + (t.z[j + 1] - t.z[j]) * u,
      width: a.width + (b.width - a.width) * ease,
      bank: (a.bank || 0) + ((b.bank || 0) - (a.bank || 0)) * ease,
      piece: k
    });
  }
  const line = { closed, length: total, step, N, pts, knots: t.knots.slice(0, n) };
  for (const p of pts) {
    const h = heading(line, p.s);
    p.fx = h.fx;
    p.fz = h.fz;
    p.slope = h.slope;
    p.k = bend(line, p.s);
  }
  return line;
}

// Where the line is at `s` (between two samples), with what is mixed between them.
function spot(line, s) {
  const { pts, N, step, closed, length } = line;
  s = closed ? ((s % length) + length) % length : clamp(s, 0, length);
  const q = s / step,
    i = min(floor(q), closed ? N - 1 : N - 2),
    u = q - i,
    a = pts[i],
    b = pts[(i + 1) % N];
  return { s, i, u, a, b, x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, z: a.z + (b.z - a.z) * u };
}

function heading(line, s) {
  const a = spot(line, s - RULES.tangent),
    b = spot(line, s + RULES.tangent),
    dx = b.x - a.x,
    dz = b.z - a.z,
    flat = hypot(dx, dz);
  return flat > 1e-9 ? { fx: dx / flat, fz: dz / flat, slope: (b.y - a.y) / hypot(flat, b.y - a.y) } : { fx: 0, fz: -1, slope: 0 };
}

// The bend at s on the ground: one over the radius of the circle through three points of the line, positive to
// the right. An open line's ends take the bend of the nearest place that has both neighbours.
function bend(line, s) {
  const d = RULES.bend;
  if (!line.closed) {
    if (line.length < 2 * d) return 0;
    s = clamp(s, d, line.length - d);
  }
  const a = spot(line, s - d),
    b = spot(line, s),
    c = spot(line, s + d),
    ab = hypot(b.x - a.x, b.z - a.z),
    bc = hypot(c.x - b.x, c.z - b.z),
    ac = hypot(c.x - a.x, c.z - a.z);
  if (ab * bc * ac < 1e-9) return 0;
  return (2 * ((b.x - a.x) * (c.z - b.z) - (b.z - a.z) * (c.x - b.x))) / (ab * bc * ac);
}

/** The road at `s`: the place, the direction of travel, the right-hand side, the climb, the bend, width and bank. */
export function at(line, s) {
  const p = spot(line, s),
    h = heading(line, p.s),
    mix = (k) => p.a[k] + (p.b[k] - p.a[k]) * p.u;
  return { s: p.s, x: p.x, y: p.y, z: p.z, fx: h.fx, fz: h.fz, rx: -h.fz, rz: h.fx, slope: h.slope, k: mix('k'), width: mix('width'), bank: mix('bank') };
}

/** The two edges of the road on the ground, one [x, z] for every sample. */
export function edges(line) {
  const left = [],
    right = [];
  for (const p of line.pts) {
    const h = p.width / 2;
    left.push([p.x + p.fz * h, p.z - p.fx * h]);
    right.push([p.x - p.fz * h, p.z + p.fx * h]);
  }
  return { left, right };
}

/** Where a point on the ground is on the line: the nearest sample's way, how far to the right of it, how far away. */
export function locate(line, x, z) {
  let best = null,
    d2 = Infinity;
  for (const p of line.pts) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < d2) {
      d2 = d;
      best = p;
    }
  }
  const dx = x - best.x,
    dz = z - best.z,
    along = dx * best.fx + dz * best.fz;
  let s = best.s + along;
  s = line.closed ? ((s % line.length) + line.length) % line.length : clamp(s, 0, line.length);
  return { s, side: dx * -best.fz + dz * best.fx, distance: Math.sqrt(d2), piece: best.piece };
}

// ---- Stretches ----

// The samples in a row for which `value(i)` is the same (and not null or 0): each as { value, first, count }.
// On a loop a stretch may run over the start.
function stretches(line, value) {
  const n = line.N,
    out = [];
  let open = null;
  for (let i = 0; i < n; i++) {
    const v = value(i);
    if (open && v !== open.value) open = null;
    if (v == null || v === 0) continue;
    if (!open) out.push((open = { value: v, first: i, count: 0 }));
    open.count++;
  }
  if (line.closed && out.length > 1) {
    const head = out[0],
      tail = out[out.length - 1];
    if (head.first === 0 && tail.first + tail.count === n && head.value === tail.value) {
      out.pop();
      head.first = tail.first;
      head.count += tail.count;
    }
  }
  return out;
}

// A stretch as ways along the line, with the sample where `worth(i)` is smallest.
function span(line, g, worth) {
  const { pts, N } = line;
  let worst = Infinity,
    where = pts[g.first].s;
  for (let c = 0; c < g.count; c++) {
    const i = (g.first + c) % N,
      v = worth(i);
    if (v < worst) {
      worst = v;
      where = pts[i].s;
    }
  }
  return { from: pts[g.first].s, to: pts[(g.first + g.count - 1) % N].s, at: where, worst, length: (g.count - 1) * line.step };
}

/** The corners: stretches that bend one way tighter than 80 m for at least 9 m. `dir` is 1 to the right, -1 to the left. */
export function corners(line) {
  const { pts } = line;
  return stretches(line, (i) => (abs(pts[i].k) > 1 / RULES.cornerRadius ? Math.sign(pts[i].k) : 0))
    .filter((g) => (g.count - 1) * line.step >= RULES.cornerLength)
    .map((g) => {
      const c = span(line, g, (i) => 1 / abs(pts[i].k));
      return { from: c.from, to: c.to, apex: c.at, radius: c.worst, dir: g.value, length: c.length };
    });
}

/** The tightest place of the line: its radius and where. */
export function tightest(line) {
  let k = 0,
    s = 0;
  for (const p of line.pts)
    if (abs(p.k) > k) {
      k = abs(p.k);
      s = p.s;
    }
  return { radius: k > 0 ? 1 / k : Infinity, s };
}

/** The radius the centre line must keep where the road is `width` wide. */
export const tightLimit = (width) => width / 2 + RULES.innerRadius;

/** Stretches that bend tighter than their width allows: { from, to, at, radius, limit }. */
export function tooTight(line) {
  const { pts } = line;
  return stretches(line, (i) => (abs(pts[i].k) > 1 / tightLimit(pts[i].width) ? 1 : 0)).map((g) => {
    const c = span(line, g, (i) => 1 / abs(pts[i].k));
    return { from: c.from, to: c.to, at: c.at, radius: c.worst, limit: tightLimit(at(line, c.at).width) };
  });
}

/** Stretches that climb or fall steeper than the limit: { from, to, at, slope }. */
export function tooSteep(line) {
  const { pts } = line;
  return stretches(line, (i) => (abs(pts[i].slope) > RULES.slope ? 1 : 0)).map((g) => {
    const c = span(line, g, (i) => -abs(pts[i].slope));
    return { from: c.from, to: c.to, at: c.at, slope: -c.worst };
  });
}

// ---- The line against itself ----

// Where the piece a-b meets the piece c-d, as shares of both, or null. A piece owns its first end, not its last.
function meet(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax,
    rz = bz - az,
    sx = dx - cx,
    sz = dz - cz,
    den = rx * sz - rz * sx;
  if (abs(den) < 1e-12) return null;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den,
    u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t < 1 && u >= 0 && u < 1 ? { t, u } : null;
}

// The samples sorted into squares of `cell` metres, and for a place the samples in its square and the eight around.
function squares(line, cell) {
  const map = new Map(),
    key = (cx, cz) => cx + ':' + cz;
  line.pts.forEach((p, i) => {
    const k = key(floor(p.x / cell), floor(p.z / cell));
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(i);
  });
  return (x, z, each) => {
    const cx = floor(x / cell),
      cz = floor(z / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const list = map.get(key(cx + dx, cz + dz));
        if (list) for (const j of list) each(j);
      }
  };
}

/**
 * Where the line crosses itself on the ground: { x, z, s1, s2, angle (degrees between the two), dy (how much
 * higher one runs than the other) }.
 */
export function crossings(line) {
  const { pts, N, closed, step } = line,
    pieces = closed ? N : N - 1,
    around = squares(line, 4),
    found = [];
  for (let i = 0; i < pieces; i++) {
    const a = pts[i],
      b = pts[(i + 1) % N];
    around(a.x, a.z, (j) => {
      if (j >= i || j >= pieces) return;
      const ring = closed ? min(i - j, pieces - (i - j)) : i - j;
      if (ring < 3) return;
      const c = pts[j],
        d = pts[(j + 1) % N],
        hit = meet(a.x, a.z, b.x, b.z, c.x, c.z, d.x, d.z);
      if (!hit) return;
      const x = a.x + (b.x - a.x) * hit.t,
        z = a.z + (b.z - a.z) * hit.t;
      if (found.some((f) => hypot(f.x - x, f.z - z) < 2)) return;
      const turn = (acos(clamp(abs(a.fx * c.fx + a.fz * c.fz), 0, 1)) * 180) / PI;
      found.push({ x, z, s1: (j + hit.u) * step, s2: (i + hit.t) * step, angle: turn, dy: abs(a.y - c.y) });
    });
  }
  return found;
}

/**
 * Stretches that come too near another stretch that is not their neighbour (a road needs its own width, the
 * other's, and the gap between the edges): { from, to, at, distance, needed }. A stretch that runs over or under
 * another one (5 m of height between them) is not near it.
 */
export function tooNear(line) {
  const { pts, closed, length } = line,
    widest = pts.reduce((w, p) => max(w, p.width), 0),
    around = squares(line, widest + RULES.gap),
    nearest = pts.map(() => null);
  pts.forEach((p, i) => {
    around(p.x, p.z, (j) => {
      if (j === i) return;
      const q = pts[j],
        needed = (p.width + q.width) / 2 + RULES.gap;
      let way = abs(p.s - q.s);
      if (closed) way = min(way, length - way);
      if (way <= RULES.apart * needed || abs(p.y - q.y) >= RULES.bridge) return;
      const d = hypot(p.x - q.x, p.z - q.z);
      if (d < needed && (!nearest[i] || d < nearest[i].d)) nearest[i] = { d, needed };
    });
  });
  return stretches(line, (i) => (nearest[i] ? 1 : 0)).map((g) => {
    const c = span(line, g, (i) => nearest[i].d);
    return { from: c.from, to: c.to, at: c.at, distance: c.worst, needed: nearest[round(c.at / line.step) % line.N]?.needed ?? widest + RULES.gap };
  });
}

// ---- What the server reads ----

/** The way of the start line: on a loop inside its length. */
export function startAt(line, place) {
  const s = place.start?.s ?? 0;
  return line.closed ? ((s % line.length) + line.length) % line.length : min(s, line.length);
}

// Is the gate a-b clear of every stretch that is not its own? The other stretch's road must not reach it.
function gateClear(line, s, ax, az, bx, bz, half) {
  const { pts, closed, length } = line,
    dx = bx - ax,
    dz = bz - az,
    l2 = dx * dx + dz * dz,
    y = spot(line, s).y;
  for (const p of pts) {
    let way = abs(p.s - s);
    if (closed) way = min(way, length - way);
    if (way <= max(40, 3 * half) || abs(p.y - y) >= RULES.bridge) continue;
    const t = clamp(((p.x - ax) * dx + (p.z - az) * dz) / l2, 0, 1);
    if (hypot(p.x - ax - dx * t, p.z - az - dz * t) < p.width / 2) return false;
  }
  return true;
}

/**
 * The gates: lines across the road, about every `gateEvery` metres, each { s, a, b, d } with its two ends and the
 * direction of travel. Gate 0 is the start line. On a loop they share the loop evenly; from A to B the last one is
 * the finish, a little before the end. A gate is 12 m to each side (more on a wide road), or only a little wider
 * than the road where another stretch runs close; `blocked` lists the gates another stretch still runs through.
 */
export function gates(line, place) {
  const every = place.start?.gateEvery ?? RULES.gateEvery,
    start = startAt(line, place),
    out = [],
    blocked = [];
  let count, gap;
  if (line.closed) {
    count = max(3, round(line.length / every));
    gap = line.length / count;
  } else {
    const run = max(0, line.length - RULES.finish - start);
    count = max(2, round(run / every) + 1);
    gap = run / (count - 1);
  }
  for (let i = 0; i < count; i++) {
    const s = start + i * gap,
      c = at(line, s);
    const make = (half) => {
      const ax = c.x - c.rx * half,
        az = c.z - c.rz * half,
        bx = c.x + c.rx * half,
        bz = c.z + c.rz * half;
      return { clear: gateClear(line, c.s, ax, az, bx, bz, half), gate: { s: r2(s), a: [r2(ax), r2(az)], b: [r2(bx), r2(bz)], d: [r3(c.fx), r3(c.fz)] } };
    };
    let made = make(max(RULES.gateHalf, c.width + 2));
    if (!made.clear) {
      const narrow = make(c.width / 2 + 3);
      if (narrow.clear) made = narrow;
      else blocked.push(i);
    }
    out.push(made.gate);
  }
  return { gates: out, blocked };
}

/** The lane a grid slot stands on, metres from the centre line: the place's own, or a quarter of the road. */
export function lane(line, place) {
  return place.start?.lane ?? r2(min(at(line, startAt(line, place)).width / 4, 2.5));
}

/**
 * The grid: rows of two behind the start line. Slot 0 is the front right, 1 the front left, then row by row;
 * x, z and h are what the wire carries, s and side what the page places a car with.
 */
export function grid(line, place) {
  const start = startAt(line, place),
    side = lane(line, place);
  return Array.from({ length: place.start?.slots ?? RULES.slots }, (_, i) => {
    const s = start - RULES.rowFirst - floor(i / 2) * RULES.rowStep,
      c = at(line, s),
      x = i % 2 ? -side : side;
    return { x: r2(c.x + c.rx * x), z: r2(c.z + c.rz * x), h: r4(atan2(c.fx, c.fz)), s: r2(s), side: x };
  });
}

/** How far behind the start line the grid reaches: the last row and a car's length. */
export function gridReach(place) {
  const rows = ceil((place.start?.slots ?? RULES.slots) / 2);
  return RULES.rowFirst + (rows - 1) * RULES.rowStep + RULES.carLength;
}

/** The bounds, four corners: the ground's own rectangle, or the line with 30 m around it. */
export function bounds(line, place) {
  let x0, x1, z0, z1;
  if (place.ground) ({ x0, x1, z0, z1 } = place.ground);
  else {
    x0 = z0 = Infinity;
    x1 = z1 = -Infinity;
    for (const p of line.pts) {
      x0 = min(x0, p.x);
      x1 = max(x1, p.x);
      z0 = min(z0, p.z);
      z1 = max(z1, p.z);
    }
    x0 = floor(x0 - RULES.margin);
    x1 = ceil(x1 + RULES.margin);
    z0 = floor(z0 - RULES.margin);
    z1 = ceil(z1 + RULES.margin);
  }
  return [
    [x0, z0],
    [x1, z0],
    [x1, z1],
    [x0, z1]
  ];
}

/** The centre line the file carries: 256 points [x, z]. A loop's start half a step after the line, so none lies on a gate. */
export function centre(line, place) {
  const n = RULES.centre,
    start = startAt(line, place);
  return Array.from({ length: n }, (_, i) => {
    const p = spot(line, line.closed ? start + ((i + 0.5) * line.length) / n : (i * line.length) / (n - 1));
    return [r2(p.x), r2(p.z)];
  });
}

// ---- The checks ----

const m = (v) => (v < 100 ? v.toFixed(1) : String(round(v))) + ' m';

/**
 * What is wrong with the road of a place, as a list of { code, level, text } with `from` and `to` (a stretch) or
 * `x` and `z` (a spot) to draw it. An `error` keeps the place from being used; a `warning` is worth a look.
 * A flat ground may cross and touch its own line (a figure eight); every other kind may not.
 */
export function check(place, line = sample(place.points, place.closed)) {
  const issues = [],
    add = (level, code, text, where = {}) => issues.push({ code, level, text, ...where });
  if (!line) {
    add('error', 'points', `A ${place.closed ? 'loop needs at least 3' : 'road needs at least 2'} points that lie apart.`);
    return issues;
  }
  const flat = place.kind === 'ground';
  const pts = place.points;
  for (let i = 0; i < pts.length - (place.closed ? 0 : 1); i++) {
    const a = pts[i],
      b = pts[(i + 1) % pts.length];
    if (hypot(a.x - b.x, a.z - b.z) < RULES.spacing) add('warning', 'spacing', `Points ${i + 1} and ${((i + 1) % pts.length) + 1} lie closer than ${RULES.spacing} m: the line kinks there.`, { x: a.x, z: a.z });
  }
  for (const t of tooTight(line)) add('error', 'tight', `Too tight: radius ${m(t.radius)}, a road ${m(at(line, t.at).width)} wide needs ${m(t.limit)}.`, { from: t.from, to: t.to, at: t.at });
  const crossed = crossings(line);
  for (const c of crossed) {
    const where = { x: c.x, z: c.z, s1: c.s1, s2: c.s2 };
    if (flat) add('info', 'crossing', `The line crosses itself at ${round(c.angle)}° (fine on a flat ground).`, where);
    else if (c.dy >= RULES.bridge) add('warning', 'bridge', `The road runs ${m(c.dy)} over itself: that needs a bridge, which the scenery cannot build yet.`, where);
    else add('error', 'crossing', 'The road crosses itself.', where);
  }
  if (!flat)
    for (const n of tooNear(line)) {
      // the two arms of a crossing are near each other anyway: the crossing is the message
      const inside = (s) => (n.from <= n.to ? s >= n.from - 1 && s <= n.to + 1 : s >= n.from - 1 || s <= n.to + 1);
      if (crossed.some((c) => inside(c.s1) || inside(c.s2))) continue;
      add('error', 'near', `Too near another stretch: ${m(n.distance)} between the centre lines, ${m(n.needed)} needed.`, { from: n.from, to: n.to, at: n.at });
    }
  for (const t of tooSteep(line)) add('warning', 'steep', `Steep: ${round(t.slope * 100)} % (over ${round(RULES.slope * 100)} %).`, { from: t.from, to: t.to, at: t.at });

  const start = place.start?.s ?? 0;
  if (start > line.length) add('error', 'start', `The start line (${m(start)}) lies past the end of the line (${m(line.length)}).`);
  else {
    const reach = gridReach(place),
      here = at(line, startAt(line, place));
    if (!line.closed && start < reach) add('error', 'grid', `The grid needs ${m(reach)} of road behind the start line, there are ${m(start)}.`, { x: here.x, z: here.z });
    if (!line.closed && line.length - RULES.finish - start < 50) add('error', 'short', 'The run from the start line to the finish is shorter than 50 m.', { x: here.x, z: here.z });
    if (line.closed && line.length < 2 * reach + 20) add('error', 'short', `The loop is too short for its grid (${m(line.length)}).`);
    const side = lane(line, place);
    if (side + 0.9 > here.width / 2) add('error', 'grid', `The road is too narrow at the start for two cars side by side (${m(here.width)}).`, { x: here.x, z: here.z });
    const g = gates(line, place);
    for (const i of g.blocked) {
      const c = at(line, g.gates[i].s);
      add('error', 'gate', `Another stretch runs through gate ${i + 1}: move the start line or change the gate distance.`, { x: c.x, z: c.z });
    }
  }
  (place.zones || []).forEach((zone, i) => {
    if (zone.from > line.length || zone.to > line.length) add('warning', 'zone', `Zone ${i + 1} lies past the end of the line.`);
  });
  (place.clips || []).forEach((c, i) => {
    const l = locate(line, c.x, c.z);
    if (l.distance > RULES.clipReach) add('warning', 'clip', `Clip ${i + 1} is ${m(l.distance)} from the road.`, { x: c.x, z: c.z });
  });
  const [[x0, z0], , [x1, z1]] = bounds(line, place),
    out = (x, z, margin = 0) => x < x0 + margin || x > x1 - margin || z < z0 + margin || z > z1 - margin;
  if (place.ground && edgesOf(line).some(([x, z]) => out(x, z))) add('error', 'outside', 'The road leaves the ground.');
  const lost = (place.objects || []).filter((o) => out(o.x, o.z)).length + (place.clips || []).filter((c) => out(c.x, c.z)).length;
  if (lost) add('warning', 'outside', `${lost} ${lost === 1 ? 'thing stands' : 'things stand'} outside the bounds.`);
  return issues;
}

function edgesOf(line) {
  const e = edges(line);
  return [...e.left, ...e.right];
}

/** True when no check found an error. */
export const passes = (issues) => !issues.some((i) => i.level === 'error');

/** The figures of a line: length, corners, the tightest radius, the heights and the steepest climb. */
export function figures(line) {
  let low = Infinity,
    high = -Infinity,
    steep = 0,
    narrow = Infinity,
    wide = 0;
  for (const p of line.pts) {
    low = min(low, p.y);
    high = max(high, p.y);
    steep = max(steep, abs(p.slope));
    narrow = min(narrow, p.width);
    wide = max(wide, p.width);
  }
  const first = line.pts[0],
    last = line.pts[line.N - 1];
  return { length: line.length, corners: corners(line).length, tightest: tightest(line), low, high, drop: last.y - first.y, steep, narrow, wide };
}

/** The scenery of every stretch between two control points, with the ways it runs from and to. */
export function sceneryStretches(place, line) {
  const n = place.points.length,
    count = place.closed ? n : n - 1;
  return Array.from({ length: count }, (_, i) => ({ from: line.knots[i], to: i + 1 < n ? line.knots[i + 1] : line.length, ...place.scenery, ...(place.points[i].scenery || {}) }));
}

/**
 * The place with its generated part filled: loopLength, halfWidth (of the narrowest place), startS, bounds, gates,
 * grid and centre, as game/sakura/track.json has them. The source part is copied, never changed. Throws when the
 * points make no line; a place with errors is still compiled (check() says what is wrong with it).
 */
export function compile(place) {
  const line = sample(place.points, place.closed);
  if (!line) throw new Error('the place has no line: ' + check(place, null)[0].text);
  const out = {};
  for (const k in place) if (!GENERATED.includes(k)) out[k] = structuredClone(place[k]);
  out.loopLength = r2(line.length);
  out.halfWidth = r3(line.pts.reduce((w, p) => min(w, p.width), Infinity) / 2);
  out.startS = r2(startAt(line, place));
  out.bounds = bounds(line, place);
  out.gates = gates(line, place).gates;
  out.grid = grid(line, place);
  out.centre = centre(line, place);
  return out;
}
