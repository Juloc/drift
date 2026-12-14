// The drift practice ground as plain numbers and rules: where things stand, the flat ground the
// physics drives on, the drift course, the things a car can knock over, and the exercises with
// their goals. No drawing here.
//
// Everything is in the ground's own measure, the same the physics uses: s runs along the ground,
// x across it (positive to the right when looking along s), in metres. `yaw` is a heading against
// the ground's direction, positive to the right, so a car looks along (sin yaw, cos yaw) in (x, s).
const { PI, abs, sin, cos, atan2, hypot, sign, max, min, floor, round, sqrt } = Math;
const TAU = PI * 2,
  rad = (deg) => (deg * PI) / 180,
  turn = (a) => atan2(sin(a), cos(a));

export const pad = {
  half: 72,
  from: 10,
  to: 216,
  // The start box stands on the course, just before its line.
  start: { s: 48, x: 26 },
  // The drift course: a loop through these points, driven in this order. Up the start straight,
  // a long sweeper at the far end, an S, a hairpin, a tight box section, back to the line.
  course: {
    width: 11,
    points: [
      [26, 56],
      [26, 84],
      [26, 114],
      [20, 154],
      [-2, 188],
      [-34, 198],
      [-56, 174],
      [-53, 148],
      [-35, 125],
      [-51, 99],
      [-53, 72],
      [-53, 49],
      [-49.3, 40.2],
      [-40.5, 36.5],
      [-31.7, 40.2],
      [-28, 49],
      [-27, 68],
      [-24, 84],
      [-14, 91],
      [-2, 91],
      [4, 84],
      [4, 62],
      [4, 45],
      [7.2, 37.2],
      [15, 34],
      [22.8, 37.2],
      [26, 45]
    ]
  },
  // Posts to turn donuts around, each with a painted ring: three sizes on the open pad beside the
  // course and the big ring inside it.
  posts: [
    { x: 52, s: 36, ring: 5 },
    { x: 58, s: 60, ring: 7.5 },
    { x: 50, s: 88, ring: 10 },
    { x: -12, s: 150, ring: 15 }
  ],
  // The figure eight: two islands and the painted line around them.
  eight: { a: { x: 46, s: 124 }, b: { x: 46, s: 152 }, loop: 9, island: 2.6, reach: 17 },
  // A line of cones to weave through, from either end.
  slalom: { x: 64, cones: [110, 124, 138, 152, 166, 180], lane: 8 },
  // Ten pylons to bowl over.
  pins: { x: 50, s: 196 }
};

// The flat ground the physics measures against: a straight line of samples from `origin` along
// `yaw`, one metre apart, with room past both ends. The same shape as the pass's own ground.
export function flatGround(layout, origin, yaw) {
  const fx = sin(yaw),
    fz = -cos(yaw),
    N = layout.to + layout.from,
    path = [];
  for (let i = 0; i < N; i++) path.push({ x: origin.x + fx * i, z: origin.z + fz * i, y: origin.y, fx, fz, k: 0 });
  return { path, N, step: 1, half: layout.half, ends: [layout.from, layout.to], open: true };
}

export function polar(centre, r, deg) {
  return { x: centre.x + r * cos(rad(deg)), s: centre.s + r * sin(rad(deg)) };
}

// ---- The course ----

// A closed centripetal Catmull-Rom curve through the points, as samples about a metre apart. Each
// sample has its place, the direction of travel (tx, ts) and the bend k (1/radius, positive to the
// right).
function loop(points) {
  const n = points.length,
    raw = [],
    knot = (a, b) => sqrt(hypot(b[0] - a[0], b[1] - a[1]));
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((d) => points[(i + d + n) % n]),
      t1 = knot(p0, p1),
      t2 = t1 + knot(p1, p2),
      t3 = t2 + knot(p2, p3);
    for (let j = 0; j < 48; j++) {
      const t = t1 + ((t2 - t1) * j) / 48,
        mixed = (a, b, ta, tb) => [0, 1].map((c) => (a[c] * (tb - t) + b[c] * (t - ta)) / (tb - ta)),
        a1 = mixed(p0, p1, 0, t1),
        a2 = mixed(p1, p2, t1, t2),
        a3 = mixed(p2, p3, t2, t3);
      raw.push(mixed(mixed(a1, a2, 0, t2), mixed(a2, a3, t1, t3), t1, t2));
    }
  }
  const far = [0];
  for (let i = 0; i < raw.length; i++) {
    const b = raw[(i + 1) % raw.length];
    far.push(far[i] + hypot(b[0] - raw[i][0], b[1] - raw[i][1]));
  }
  const total = far[raw.length],
    N = round(total),
    step = total / N,
    line = [];
  for (let i = 0, j = 0; i < N; i++) {
    while (far[j + 1] < i * step) j++;
    const u = (i * step - far[j]) / (far[j + 1] - far[j]),
      a = raw[j],
      b = raw[(j + 1) % raw.length];
    line.push({ x: a[0] + (b[0] - a[0]) * u, s: a[1] + (b[1] - a[1]) * u });
  }
  const pt = (i) => line[((i % N) + N) % N];
  for (let i = 0; i < N; i++) {
    const a = pt(i - 2),
      b = pt(i + 2),
      l = hypot(b.x - a.x, b.s - a.s);
    line[i].tx = (b.x - a.x) / l;
    line[i].ts = (b.s - a.s) / l;
  }
  for (let i = 0; i < N; i++) {
    const a = pt(i - 4),
      b = pt(i + 4);
    line[i].k = (a.ts * b.tx - a.tx * b.ts) / (8 * step);
  }
  return { line, N, step, length: total };
}

// The course of a layout: its line, its corners, and along them the zones and clips a drift is
// judged by. A zone is a band along the outside line for the rear of the car, a clip a point on the
// inside for its nose. Both follow from the bends, so a changed point moves them with it.
export function buildCourse(layout = pad) {
  const { line, N, step, length } = loop(layout.course.points),
    width = layout.course.width,
    at = (i) => line[((round(i) % N) + N) % N],
    // A point beside the line: `out` metres to the right of sample i.
    beside = (i, out) => {
      const p = at(i);
      return { x: p.x + p.ts * out, s: p.s - p.tx * out };
    };
  // Corners: stretches that bend one way tighter than 60 m, at least 9 m long.
  const corners = [];
  let open = null;
  for (let i = 0; i <= N; i++) {
    const k = i < N ? line[i].k : 0,
      bent = abs(k) > 1 / 60 ? sign(k) : 0;
    if (open && bent !== open.dir) {
      open.to = i - 1;
      if (open.to - open.from >= 9 / step) corners.push(open);
      open = null;
    }
    if (!open && bent) open = { from: i, dir: bent, apex: i, tight: 0 };
    if (open && abs(k) > open.tight) {
      open.tight = abs(k);
      open.apex = i;
    }
  }
  const zones = [],
    clips = [];
  for (const c of corners) {
    const span = c.to - c.from,
      out = -c.dir,
      metres = span * step,
      part = (share) => round(c.from + span * share),
      zone = (a, b) => zones.push({ from: part(a), to: part(b), side: out }),
      clip = (i) => clips.push({ at: i, side: c.dir, ...beside(i, c.dir * (width / 2 - 0.5)) });
    c.radius = 1 / c.tight;
    // The line of a drift: wide on the way in, in to the clip, wide again on the way out of a long
    // corner. A short corner has only its clip.
    if (metres >= 45) {
      zone(0.08, 0.36);
      clip(part(0.49));
      zone(0.62, 0.92);
    } else if (metres >= 20) {
      zone(0.06, 0.4);
      clip(part(0.68));
    } else clip(c.apex);
  }
  return { line, N, step, length, width, corners, zones, clips, at, beside };
}

// Where a point is on the course: the nearest sample and how far to the right of the line. Looks
// near `hint` first; without one, or when that is far off, along the whole line.
export function locate(course, p, hint = null) {
  const { line, N } = course;
  let best = -1,
    d2 = Infinity;
  const look = (i) => {
    const j = ((i % N) + N) % N,
      q = line[j],
      d = (p.x - q.x) ** 2 + (p.s - q.s) ** 2;
    if (d < d2) {
      d2 = d;
      best = j;
    }
  };
  if (hint !== null) for (let i = hint - 14; i <= hint + 14; i++) look(i);
  if (hint === null || d2 > 400) for (let i = 0; i < N; i++) look(i);
  const q = line[best];
  return { i: best, out: (p.x - q.x) * q.ts - (p.s - q.s) * q.tx, far: sqrt(d2) };
}

// ---- Things to knock over ----

// What each kind is to the car: a circle (or, for a barrier, three in a row), and how hard the
// ground holds it once it slides.
const kinds = {
  cone: { r: 0.2, drag: 7.5 },
  pylon: { r: 0.3, drag: 7.5 },
  pole: { r: 0.14, drag: 9 },
  tyre: { r: 0.31, drag: 4.5 },
  barrel: { r: 0.3, drag: 3.4 },
  barrier: { r: 0.3, drag: 8, span: [-0.55, 0, 0.55] }
};

// Everything on the ground that falls when the car reaches it. `drill` names the exercise a thing
// belongs to, `base` is how high it stands on others, `turn` which way it faces.
export function layProps(layout = pad, course = buildCourse(layout)) {
  const list = [];
  const add = (kind, drill, p, base = 0, facing = 0) =>
    list.push({ kind, drill, home: { x: p.x, s: p.s }, base, turn: facing, n: list.length, ...kinds[kind] });
  const stackOfTyres = (drill, p) => [0, 0.25, 0.5].forEach((h) => add('tyre', drill, p, h));
  const stackOfCones = (drill, p) => [0, 0.11, 0.22, 0.33].forEach((h) => add('cone', drill, p, h));

  for (const s of layout.slalom.cones) add('cone', 'slalom', { x: layout.slalom.x, s });
  for (const post of layout.posts) add('pole', 'donut', post);
  for (const island of [layout.eight.a, layout.eight.b]) {
    stackOfTyres('eight', island);
    add('pole', 'eight', island);
  }
  // Ten pylons in a triangle, point first.
  for (let row = 0; row < 4; row++)
    for (let i = 0; i <= row; i++) add('pylon', null, { x: layout.pins.x + (i - row / 2) * 1.1, s: layout.pins.s + row * 0.95 });

  // The course's own furniture follows from its corners. The two tightest have a wall of tyres on
  // the outside, the next three a row of light barriers, the others cones.
  const { width, step, beside, at } = course,
    byTightness = [...course.corners].sort((a, b) => b.tight - a.tight),
    facing = (i) => atan2(at(i).tx, at(i).ts);
  for (const c of course.corners) {
    const rank = byTightness.indexOf(c),
      out = -c.dir,
      // The outside of a bend is longer than its line: step so the things stand evenly.
      every = (gap) => max(1, round(gap / step / (1 + (width / 2 + 1.5) / c.radius)));
    if (rank < 2) for (let i = c.from; i <= c.to; i += every(1.5)) stackOfTyres('course', beside(i, out * (width / 2 + 1.6)));
    else if (rank < 5) for (let i = c.from; i <= c.to; i += every(2.6)) add('barrier', 'course', beside(i, out * (width / 2 + 1.3)), 0, facing(i));
    else for (let i = c.from; i <= c.to; i += every(6)) add('cone', 'course', beside(i, out * (width / 2 + 0.9)));
    // A stack of cones marks where to turn in.
    stackOfCones('course', beside(c.from - 5 / step, c.dir * (width / 2 + 1)));
  }
  for (const clip of course.clips) add('cone', 'course', beside(clip.at, clip.side * (width / 2 + 0.55)));
  // A cone behind each clip, a barrel at the start of every zone, two each side of the line.
  for (const z of course.zones) add('barrel', 'course', beside(z.from, z.side * (width / 2 + 1.5)));
  for (const side of [-1, 1]) for (const d of [0, 0.9]) add('barrel', 'course', beside(0, side * (width / 2 + 1 + d)));
  for (const prop of list) stand(prop);
  return list;
}
export function stand(prop) {
  Object.assign(prop, { x: prop.home.x, s: prop.home.s, down: false, fall: 0, vx: 0, vs: 0, lean: 0, roll: 0, lying: 0 });
  return prop;
}
// A thing that lies still stands at its place again after a while, once the car is out of the way.
export function tidy(prop, car, dt, after = 6) {
  if (!prop.down || prop.fall < 1 || prop.vx || prop.vs) return false;
  prop.lying += dt;
  if (prop.lying < after || hypot(car.x - prop.home.x, car.s - prop.home.s) < 8) return false;
  stand(prop);
  return true;
}

// The car's body is a box around its centre; a thing is a small circle, a barrier three in a row.
export function touches(car, prop) {
  const fx = sin(car.yaw),
    fs = cos(car.yaw),
    cx = car.x + fx * car.offset,
    cs = car.s + fs * car.offset;
  for (const along of prop.span || [0]) {
    const dx = prop.x + sin(prop.turn) * along - cx,
      ds = prop.s + cos(prop.turn) * along - cs;
    if (abs(dx * fx + ds * fs) <= car.length + prop.r && abs(dx * fs - ds * fx) <= car.half + prop.r) return true;
  }
  return false;
}
// A hit thing takes the car's speed with it, tips over the way it is pushed and slides out. Things
// that stood on one another fly apart a little.
export function knock(prop, car) {
  const push = max(hypot(car.vx, car.vs), 1.5),
    spread = (((prop.n * 7) % 5) - 2) * 0.14 * (prop.base ? 1 : 0.3),
    away = atan2(prop.x - car.x, prop.s - car.s) + spread,
    carried = 0.85 - prop.base * 0.3;
  prop.down = true;
  prop.vx = car.vx * carried + sin(away) * push * 0.25;
  prop.vs = car.vs * carried + cos(away) * push * 0.25;
  prop.lean = atan2(prop.vx, prop.vs);
}
// True while the thing still moves.
export function settle(prop, dt) {
  if (!prop.down) return false;
  const v = hypot(prop.vx, prop.vs);
  if (prop.fall >= 1 && v === 0) return false;
  prop.fall = min(1, prop.fall + dt / 0.32);
  prop.x += prop.vx * dt;
  prop.s += prop.vs * dt;
  prop.roll += v * dt * 2.2;
  const left = max(0, v - prop.drag * dt);
  prop.vx = v ? (prop.vx * left) / v : 0;
  prop.vs = v ? (prop.vs * left) / v : 0;
  return true;
}
// Keep a sliding thing on the ground.
export function fence(prop, layout = pad) {
  const edge = layout.half - 0.6;
  if (abs(prop.x) > edge) {
    prop.x = sign(prop.x) * edge;
    prop.vx = 0;
  }
  if (prop.s < layout.from + 0.6 || prop.s > layout.to - 0.6) {
    prop.s = max(layout.from + 0.6, min(prop.s, layout.to - 0.6));
    prop.vs = 0;
  }
}

// ---- The exercises ----

// Sliding as the exercises count it: the car moves, points away from where it goes, and has not
// just hit something. Slower than the pass's own drift score allows, because a donut is slow.
// `skid` is how fast the rear tyres slide over the ground: a donut also counts while they spin.
export const SLIDE = 0.19;
export function sliding(car) {
  return abs(car.slip) >= SLIDE && car.v > 3 && !car.hit;
}
const spinning = (car) => !car.hit && (car.skid > 2.3 || sliding(car));
const reach = (car, by) => ({ x: car.x + sin(car.yaw) * (car.offset + by), s: car.s + cos(car.yaw) * (car.offset + by) });
const nose = (car) => reach(car, car.length),
  tail = (car) => reach(car, -car.length);
const bearing = (centre, p) => atan2(p.x - centre.x, p.s - centre.s);

// Hold a drift angle: the clock runs while the car slides at `angle` degrees or more, and forgives
// a dip shorter than `grace`.
export function angleHold(angle = 20, seconds = 5, grace = 0.3) {
  const need = rad(angle);
  let run = 0,
    gap = 0,
    best = 0;
  return {
    step(car, dt) {
      if (sliding(car) && abs(car.slip) >= need) {
        run += dt;
        gap = 0;
      } else if ((gap += dt) > grace) run = 0;
      best = max(best, run);
      return best >= seconds;
    },
    get value() {
      return min(best >= seconds ? seconds : run, seconds);
    },
    of: seconds
  };
}

// Donuts: the car turns right round, again and again, with the rear sliding, inside the painted
// ring of one of the posts. It is the car's own turning that is counted, so a donut need not be
// centred on the post.
export function donuts(posts, turns = 2) {
  let swept = 0,
    last = null,
    gap = 0,
    best = 0,
    where = null;
  return {
    step(car, dt) {
      const post = posts.find((p) => hypot(car.x - p.x, car.s - p.s) <= p.ring + 1.5) || null;
      gap = spinning(car) ? 0 : gap + dt;
      if (!post || post !== where || gap > 1) {
        swept = 0;
        last = null;
        where = post;
      } else {
        if (last !== null) {
          const d = turn(car.yaw - last);
          // Turning the other way starts the count again.
          swept = swept * d < 0 && abs(d) > 1e-4 && abs(swept) > 0.5 ? d : swept + d;
        }
        last = car.yaw;
      }
      best = max(best, abs(swept) / TAU);
      return best >= turns;
    },
    get value() {
      return min(best >= turns ? turns : abs(swept) / TAU, turns);
    },
    of: turns
  };
}

// The figure eight: one loop around each island, one after the other, in opposite directions, close
// to the islands and with what stands on them still standing.
export function figureEight(eight, loop = 1.5 * PI) {
  const mid = (eight.a.s + eight.b.s) / 2;
  let side = 0,
    swept = 0,
    last = null,
    before = 0,
    done = false;
  return {
    step(car, _dt, fallen) {
      if (done) return true;
      if (fallen) {
        side = swept = before = 0;
        last = null;
        return false;
      }
      // Half a metre of overlap, so a car on the crossing does not flip from loop to loop.
      const now = car.s < mid - 0.5 ? -1 : car.s > mid + 0.5 ? 1 : side;
      if (now !== side) {
        before = abs(swept) >= loop ? sign(swept) : 0;
        side = now;
        swept = 0;
        last = null;
      }
      if (!side) return false;
      const island = side < 0 ? eight.a : eight.b;
      if (hypot(car.x - island.x, car.s - island.s) > eight.reach) {
        swept = before = 0;
        last = null;
        return false;
      }
      const at = bearing(island, car);
      if (last !== null) swept += turn(at - last);
      last = at;
      done = before !== 0 && abs(swept) >= loop && sign(swept) === -before;
      return done;
    },
    get value() {
      if (done) return 2;
      const part = min(abs(swept) / loop, 0.99);
      return before ? 1 + (sign(swept) === -before ? part : 0) : part;
    },
    of: 2
  };
}

// The slalom: pass every cone in a row, each on the other side than the one before, staying in the
// lane, with all cones standing. It can be driven from either end.
export function slalom(line) {
  const n = line.cones.length;
  let passed = 0,
    dir = 0,
    sideOfLast = 0,
    lastS = null,
    done = false;
  const drop = () => {
    passed = dir = sideOfLast = 0;
  };
  return {
    step(car, _dt, fallen) {
      if (done) return true;
      const from = lastS;
      lastS = car.s;
      if (from === null) return false;
      if (fallen || abs(car.x - line.x) > line.lane) {
        drop();
        return false;
      }
      for (let i = 0; i < n; i++) {
        const c = line.cones[i];
        if (!((from < c && car.s >= c) || (from > c && car.s <= c))) continue;
        const way = sign(car.s - from),
          side = sign(car.x - line.x) || 1,
          next = dir > 0 ? passed : n - 1 - passed;
        if (passed && way === dir && i === next && side === -sideOfLast) passed++;
        else if (i === 0 || i === n - 1) {
          // A new run starts at either end, driving into the line.
          passed = way === (i === 0 ? 1 : -1) ? 1 : 0;
          dir = passed ? way : 0;
        } else drop();
        sideOfLast = side;
      }
      done = passed === n;
      return done;
    },
    get value() {
      return done ? n : passed;
    },
    of: n
  };
}

// A run on the course. It starts when the car crosses the line the right way, counts the metres
// driven along the course, and ends as a lap when the car is back at the line. Leaving the course
// for more than a moment, or turning back, ends the run without a lap. On the way, sliding, the
// rear of the car collects the zones it runs through and the nose the clips it comes to.
export function courseRun(course, { margin = 1.2, away = 1.5, near = 2.2 } = {}) {
  const { N, step, length, width, zones, clips } = course;
  let at = null,
    running = false,
    driven = 0,
    time = 0,
    off = 0,
    got = new Set(),
    laps = 0,
    last = null,
    bestMarks = 0;
  const stop = () => {
    running = false;
    driven = time = off = 0;
    got = new Set();
  };
  return {
    step(car, dt) {
      const before = at,
        here = locate(course, car, at),
        on = abs(here.out) <= width / 2 + margin && here.far <= width / 2 + margin + 2;
      at = here.i;
      if (before === null) return;
      let moved = at - before;
      if (moved > N / 2) moved -= N;
      if (moved < -N / 2) moved += N;
      if (!running) {
        // Over the line: from the last metres of the loop into the first.
        if (on && moved > 0 && before > N - 20 && at < 20) {
          running = true;
          driven = at * step;
        }
        return;
      }
      time += dt;
      driven += moved * step;
      off = on ? 0 : off + dt;
      if (off > away || driven < -8) return stop();
      if (sliding(car)) {
        const rear = locate(course, tail(car), at),
          front = nose(car);
        zones.forEach((z, i) => {
          const out = rear.out * z.side;
          if (rear.i >= z.from && rear.i <= z.to && out >= width / 2 - 2.8 && out <= width / 2 + 0.9) got.add('z' + i);
        });
        clips.forEach((c, i) => {
          if (hypot(front.x - c.x, front.s - c.s) <= near) got.add('c' + i);
        });
        bestMarks = max(bestMarks, got.size);
      }
      if (driven >= length - 1) {
        laps++;
        last = { time, marks: got.size };
        stop();
        running = true;
      }
    },
    get running() {
      return running;
    },
    get part() {
      return running ? max(0, min(driven / length, 1)) : 0;
    },
    get marks() {
      return got.size;
    },
    get bestMarks() {
      return bestMarks;
    },
    get laps() {
      return laps;
    },
    // The last finished lap: { time, marks }.
    get last() {
      return last;
    },
    of: zones.length + clips.length
  };
}

// The exercises of the ground, in the order the panel lists them. `step` takes the car and the
// drills that have something lying on the ground, and returns the goals that were reached by it.
export function exercises(layout = pad, course = buildCourse(layout)) {
  const run = courseRun(course),
    need = max(1, round(run.of * 0.6));
  const list = [
    { id: 'angle', drill: null, goal: angleHold(20, 5) },
    { id: 'donut', drill: null, goal: donuts(layout.posts, 2) },
    { id: 'eight', drill: 'eight', goal: figureEight(layout.eight) },
    { id: 'slalom', drill: 'slalom', goal: slalom(layout.slalom) },
    {
      id: 'lap',
      drill: null,
      goal: {
        step(car, dt) {
          run.step(car, dt);
          return run.laps > 0;
        },
        get value() {
          return run.laps > 0 && run.part < 0.02 ? 100 : floor(run.part * 100);
        },
        of: 100
      }
    },
    {
      id: 'marks',
      drill: null,
      goal: {
        step: () => run.bestMarks >= need,
        get value() {
          return run.bestMarks >= need ? need : run.marks;
        },
        of: need
      }
    }
  ].map((e) => ({ ...e, done: false }));
  return {
    list,
    run,
    step(car, dt, fallen = []) {
      const reached = [];
      for (const e of list) {
        const now = e.goal.step(car, dt, fallen.includes(e.drill));
        if (now && !e.done) reached.push(e.id);
        e.done = now;
      }
      return reached;
    }
  };
}
