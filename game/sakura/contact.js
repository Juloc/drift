import { cars } from './cars.js';

// The size of a car in cars.js: distances from the axle midpoint to each bumper, and half-width at door height.
// Keep the body centre separate from the centre of mass (especially on the 930).
export function fitChassis(r) {
  const c = r.cfg;
  const [front, back, width] = cars[r.model].size;
  c.length = (front + back) / 2;
  c.offset = (front - back) / 2 - c.base * (c.front - 0.5);
  c.half = width + (r.setup.wide ? 0.095 : 0);
  c.spacer = r.setup.spacer;
  for (const w of r.rubber) w.b = w.sign * (c.track * 0.5 + c.spacer);
}

const { abs, sin, cos, sign } = Math;
function bounds(r) {
  const fx = sin(r.heading),
    fz = -cos(r.heading);
  return {
    fx,
    fz,
    x: r.pos.x + fx * r.cfg.offset,
    z: r.pos.z + fz * r.cfg.offset,
    length: r.cfg.length,
    half: r.cfg.half
  };
}

// Project the supporting face (or the corner for an oblique impact) onto the contact tangent.
function support(box, nx, nz, side) {
  const f = box.fx * nx + box.fz * nz,
    s = box.fx * nz - box.fz * nx;
  let t = -box.x * nz + box.z * nx,
    span = 0;
  if (abs(f) < 0.035) span += box.length * abs(s);
  else t -= side * sign(f) * box.length * s;
  if (abs(s) < 0.035) span += box.half * abs(f);
  else t += side * sign(s) * box.half * f;
  return [t - span, t + span];
}

/**
 * True while the bodies of two cars overlap, or come nearer than `margin` metres. Moves nothing: it answers whether a car that
 * was passable (a ghost, netcontact.js) may become solid again without being thrown out of another one.
 */
export function overlap(a, b, margin = 0) {
  if (abs(a.pos.x - b.pos.x) > 8 || abs(a.pos.z - b.pos.z) > 8) return false;
  const A = bounds(a),
    B = bounds(b);
  for (const [u, v] of [
    [A.fx, A.fz],
    [-A.fz, A.fx],
    [B.fx, B.fz],
    [-B.fz, B.fx]
  ]) {
    const reach = (o) => o.length * abs(o.fx * u + o.fz * v) + o.half * abs(o.fx * v - o.fz * u);
    if (reach(A) + reach(B) + margin - abs((B.x - A.x) * u + (B.z - A.z) * v) <= 0) return false;
  }
  return true;
}

export function resolveContact(a, b) {
  if (abs(a.pos.x - b.pos.x) > 6 || abs(a.pos.z - b.pos.z) > 6 || abs(a.pos.y - b.pos.y) > 1.4) return;
  const A = bounds(a),
    B = bounds(b);
  let nx,
    nz,
    depth = Infinity;
  for (const [u, v] of [
    [A.fx, A.fz],
    [-A.fz, A.fx],
    [B.fx, B.fz],
    [-B.fz, B.fx]
  ]) {
    const reach = (o) => o.length * abs(o.fx * u + o.fz * v) + o.half * abs(o.fx * v - o.fz * u);
    const d = (B.x - A.x) * u + (B.z - A.z) * v;
    const pen = reach(A) + reach(B) - abs(d);
    if (pen <= 0) return;
    if (pen < depth) {
      depth = pen;
      nx = d < 0 ? -u : u;
      nz = d < 0 ? -v : v;
    }
  }
  const [a0, a1] = support(A, nx, nz, 1),
    [b0, b1] = support(B, nx, nz, -1);
  const t = (Math.max(a0, b0) + Math.min(a1, b1)) / 2;
  const armA = a.pos.z * nx - a.pos.x * nz - t,
    armB = b.pos.z * nx - b.pos.x * nz - t;
  const ia = 1 / a.cfg.mass,
    ib = 1 / b.cfg.mass;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz + armA * a.rate - armB * b.rate;
  const push = (depth + 0.0002) / (ia + ib);
  a.pos.x -= nx * push * ia;
  a.pos.z -= nz * push * ia;
  b.pos.x += nx * push * ib;
  b.pos.z += nz * push * ib;
  if (closing <= 0) return 0;
  const impulse =
    ((closing > 2 ? 1.065 : 1) * closing) / (ia + ib + armA ** 2 / a.cfg.inertia + armB ** 2 / b.cfg.inertia);
  a.vx -= nx * impulse * ia;
  a.vz -= nz * impulse * ia;
  b.vx += nx * impulse * ib;
  b.vz += nz * impulse * ib;
  a.rate -= (impulse * armA) / a.cfg.inertia;
  b.rate += (impulse * armB) / b.cfg.inertia;
  return closing;
}
