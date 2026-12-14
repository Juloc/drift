// The meeting place as plain numbers and rules: read from meet.json, where everything stands, which bay a
// player gets, what is solid, where the gate leads out. No drawing and no page in here (the picture is
// meet-place.js, the mode meet.js), so it runs in node (meet.test.mjs).
//
// Everything is in the place's own measure, the same the physics and the practice ground use: s runs along
// the place, x across it (positive to the right when looking along s), in metres. A `turn` is a heading
// against the place's direction, positive to the right: a car with turn 0 looks along s (towards the
// viewpoint and the sun), one with a quarter turn looks to the right.
//
// The place is a rectangle: x from -half to half, s from `edge.north` to `ground.to`. On its north edge
// is the gate; behind it a lane runs back to `ground.from`, where the physics' own end wall stands. The
// physics' walls (dynamics.js `half` and `ends`) hold the long sides, the south end and the lane's end;
// the north edge and the lane's sides are solids of this file.
const { PI, sin, cos, atan2, hypot, abs, ceil } = Math;
const rad = (deg) => (deg * PI) / 180;

/** The file as the game uses it: the bays in arrival order, the solid things and the gate. */
export function plan(file) {
  const { ground, edge, gate } = file,
    half = ground.half,
    bays = [],
    boxes = [],
    rounds = [];
  for (const row of file.rows)
    for (let n = 0; n < row.count; n++)
      bays.push({ row: row.id, n, x: row.x + row.dx * n, s: row.s + row.ds * n, turn: rad(row.turn), bot: (row.bots || []).includes(n) });
  // Arrival order: row after row, each from its middle outwards, so the first ones stand together.
  const order = file.rows.flatMap((row) => {
    const mid = (row.count - 1) / 2;
    return bays.filter((b) => b.row === row.id && !b.bot).sort((a, b) => abs(a.n - mid) - abs(b.n - mid) || a.n - b.n);
  });

  // A straight run of wall or building as boxes no longer than six metres (the cars' own contact rule,
  // contact.js, looks at boxes whose middles are within six metres).
  const run = (x0, s0, x1, s1, thick, kind) => {
    const length = hypot(x1 - x0, s1 - s0),
      n = ceil(length / 6),
      turn = atan2(x1 - x0, s1 - s0);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      boxes.push({ x: x0 + (x1 - x0) * t, s: s0 + (s1 - s0) * t, turn, length: length / n / 2, half: thick / 2, kind });
    }
  };
  const box = (o, length, wide, kind) => boxes.push({ x: o.x, s: o.s, turn: rad(o.turn || 0), length, half: wide, kind });
  const round = (x, s, r, kind) => rounds.push({ x, s, r, kind });

  // The north edge left and right of the gate, and the two sides of the lane behind it.
  run(-half, edge.north - 0.5, gate.from, edge.north - 0.5, 1, 'edge');
  run(gate.to, edge.north - 0.5, half, edge.north - 0.5, 1, 'edge');
  run(gate.from - 0.5, ground.from, gate.from - 0.5, edge.north, 1, 'edge');
  run(gate.to + 0.5, ground.from, gate.to + 0.5, edge.north, 1, 'edge');

  const b = file.building;
  run(b.x, b.garage[0], b.x, b.garage[1], b.deep, 'building');
  run(b.x - b.deep / 2 + b.kiosk / 2, b.stand[0], b.x - b.deep / 2 + b.kiosk / 2, b.stand[1], b.kiosk, 'building');
  for (const [x, s] of b.posts) round(x, s, 0.14, 'post');
  for (const v of file.vending) box(v, 0.42, 0.62, 'vending');
  for (const bench of file.benches) box(bench, 0.3, 0.9, 'bench');
  box(gate.board, 0.14, 1.45, 'board');
  for (const lamp of file.lamps) round(lamp.x, lamp.s, 0.16, 'lamp');
  round(file.square.x, file.square.s, file.square.post, 'post');
  for (const [x, s] of file.stacks) round(x, s, 0.36, 'tyres');
  round(file.island.x, file.island.s, file.island.r, 'island');
  for (const sign of Object.values(file.signs)) round(sign.x, sign.s, 0.1, 'sign');

  return { file, half, north: edge.north, south: ground.to, bays, order, boxes, rounds, gate };
}

/** The first bay in arrival order that nobody stands in. `taken` are places of cars ({ x, s }, the place's measure). */
export function freeBay(p, taken = [], room = 2.4) {
  return p.order.find((bay) => taken.every((c) => hypot(c.x - bay.x, c.s - bay.s) > room)) ?? p.order.at(-1);
}

/** True in the place or in the lane behind its gate. */
export function inside(p, x, s, margin = 0) {
  if (abs(x) > p.half + margin || s > p.south + margin) return false;
  if (s >= p.north - margin) return true;
  return s >= p.file.ground.from - margin && x >= p.gate.from - margin && x <= p.gate.to + margin;
}

/** True once a car has driven out through the gate: it is in the lane, past the line where the pass takes over. */
export function leaving(p, x, s) {
  return s < p.gate.leave && x > p.gate.from && x < p.gate.to;
}

/** True near the board at the gate, where the shortcuts are offered. */
export function atBoard(p, x, s) {
  return hypot(x - p.gate.board.x, s - p.gate.board.s) < p.gate.board.reach;
}

/** Where the place lies in the world: `at` gives the world's x and z of a point of the place, `local` the way back, `heading` a car's world heading. */
export function placing(file) {
  const fx = sin(file.yaw),
    fz = -cos(file.yaw),
    rx = -fz,
    rz = fx,
    o = file.origin;
  return {
    fx,
    fz,
    rx,
    rz,
    at: (x, s) => ({ x: o.x + rx * x + fx * s, z: o.z + rz * x + fz * s }),
    local: (wx, wz) => ({ x: (wx - o.x) * rx + (wz - o.z) * rz, s: (wx - o.x) * fx + (wz - o.z) * fz }),
    heading: (turn) => file.yaw + turn
  };
}

// A solid thing in the shape the cars' own contact rule works on (contact.js resolveContact): a box that
// stands still and is far too heavy to push.
const body = (x, z, y, heading, length, half) => ({
  pos: { x, y, z },
  home: { x, z },
  heading,
  cfg: { length, half, offset: 0, mass: 1e9, inertia: 1e12 },
  vx: 0,
  vz: 0,
  rate: 0
});

/** The solid things of the place in the world, for `collide`. */
export function solids(p) {
  const w = placing(p.file),
    y = p.file.level,
    list = [];
  for (const b of p.boxes) {
    const at = w.at(b.x, b.s);
    list.push(body(at.x, at.z, y, w.heading(b.turn), b.length, b.half));
  }
  for (const c of p.rounds) {
    const at = w.at(c.x, c.s);
    list.push({ ...body(at.x, at.z, y, 0, c.r, c.r), round: true });
  }
  return list;
}

/** A standing car (a parked one) as a solid thing. */
export function parkedBody(r) {
  const fx = sin(r.heading),
    fz = -cos(r.heading);
  return body(r.pos.x + fx * r.cfg.offset, r.pos.z + fz * r.cfg.offset, r.pos.y, r.heading, r.cfg.length, r.cfg.half);
}

/**
 * Keeps a car out of the solid things, with the cars' own contact rule (`resolve` is contact.js resolveContact): the car is
 * pushed out and loses the speed it had into the thing. Returns the hardest closing speed of this step (0: touched nothing).
 */
export function collide(car, list, resolve) {
  let worst = 0;
  for (const b of list) {
    const dx = car.pos.x - b.home.x,
      dz = car.pos.z - b.home.z;
    if (abs(dx) > 6 || abs(dz) > 6) continue;
    // A round thing turns its flat face to the car.
    if (b.round) b.heading = atan2(dx, -dz);
    const closing = resolve(car, b);
    if (closing === undefined) continue;
    b.pos.x = b.home.x;
    b.pos.z = b.home.z;
    b.vx = b.vz = b.rate = 0;
    if (closing > worst) worst = closing;
  }
  return worst;
}
