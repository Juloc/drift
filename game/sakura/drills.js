// The drift practice ground as plain numbers and rules: where things stand on the pad, the flat
// ground the physics drives on, the cones, and the exercises with their goals. No drawing here.
//
// Everything is in the ground's own measure, the same the physics uses: s runs along the pad,
// x across it (positive to the right when looking along s), in metres. `yaw` is a heading against
// the pad's direction, positive to the right, so a car looks along (sin yaw, cos yaw) in (x, s).
const { PI, abs, sin, cos, atan2, hypot, sign, max, min } = Math;
const TAU = PI * 2,
  rad = (deg) => (deg * PI) / 180,
  turn = (a) => atan2(sin(a), cos(a));

export const pad = {
  half: 38,
  from: 10,
  to: 160,
  start: { s: 20, x: 0 },
  // A line of cones to weave through, from either end.
  slalom: { x: -26, cones: [38, 52, 66, 80, 94, 108], lane: 9 },
  // The skid pad: two painted rings around one marker.
  circle: { x: 20, s: 42, rings: [8, 15] },
  // Two markers for the figure eight.
  eight: { a: { x: 20, s: 74 }, b: { x: 20, s: 98 }, reach: 15 },
  // One long corner around a centre: a painted outside line with two zones for the rear of the car
  // and a clip on the inside for its nose. Angles in degrees, 180 is the left side, 90 the far end.
  corner: { x: 0, s: 124, line: 30.5, zone: [25, 30.5], zones: [[122, 166], [14, 58]], clip: { r: 17, at: 90, reach: 2.6 } }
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

// Every cone of the ground. A marker is a tall cone a drill turns around.
export function layCones(layout = pad) {
  const list = [];
  const add = (drill, x, s, tall = false) => list.push({ drill, x, s, home: { x, s }, tall, r: tall ? 0.3 : 0.2 });
  for (const s of layout.slalom.cones) add('slalom', layout.slalom.x, s);
  add('circle', layout.circle.x, layout.circle.s, true);
  add('eight', layout.eight.a.x, layout.eight.a.s, true);
  add('eight', layout.eight.b.x, layout.eight.b.s, true);
  const c = layout.corner,
    p = polar(c, c.clip.r - 1.1, c.clip.at);
  add('corner', p.x, p.s);
  for (const cone of list) stand(cone);
  return list;
}
export function stand(cone) {
  Object.assign(cone, { x: cone.home.x, s: cone.home.s, down: false, fall: 0, vx: 0, vs: 0, lean: 0, roll: 0, lying: 0 });
  return cone;
}
// A cone that lies still stands at its place again after a while, once the car is out of the way.
export function tidy(cone, car, dt, after = 6) {
  if (!cone.down || cone.fall < 1 || cone.vx || cone.vs) return false;
  cone.lying += dt;
  if (cone.lying < after || hypot(car.x - cone.home.x, car.s - cone.home.s) < 8) return false;
  stand(cone);
  return true;
}

// The car's body is a box around its centre; a cone is a small circle.
export function touches(car, cone) {
  const fx = sin(car.yaw),
    fs = cos(car.yaw),
    dx = cone.x - (car.x + fx * car.offset),
    ds = cone.s - (car.s + fs * car.offset);
  return abs(dx * fx + ds * fs) <= car.length + cone.r && abs(dx * fs - ds * fx) <= car.half + cone.r;
}
// A hit cone takes the car's speed with it, tips over in the direction it is pushed and slides out.
export function knock(cone, car) {
  const push = max(hypot(car.vx, car.vs), 1.5),
    away = atan2(cone.x - car.x, cone.s - car.s);
  cone.down = true;
  cone.vx = car.vx * 0.85 + sin(away) * push * 0.25;
  cone.vs = car.vs * 0.85 + cos(away) * push * 0.25;
  cone.lean = atan2(cone.vx, cone.vs);
}
// True while the cone still moves.
export function settle(cone, dt) {
  if (!cone.down) return false;
  const v = hypot(cone.vx, cone.vs);
  if (cone.fall >= 1 && v === 0) return false;
  cone.fall = min(1, cone.fall + dt / 0.32);
  cone.x += cone.vx * dt;
  cone.s += cone.vs * dt;
  cone.roll += v * dt * 2.2;
  const left = max(0, v - 7.5 * dt);
  cone.vx = v ? (cone.vx * left) / v : 0;
  cone.vs = v ? (cone.vs * left) / v : 0;
  return true;
}
// Keep a sliding cone on the pad.
export function fence(cone, layout = pad) {
  const edge = layout.half - 0.6;
  if (abs(cone.x) > edge) {
    cone.x = sign(cone.x) * edge;
    cone.vx = 0;
  }
  if (cone.s < layout.from + 0.6 || cone.s > layout.to - 0.6) {
    cone.s = max(layout.from + 0.6, min(cone.s, layout.to - 0.6));
    cone.vs = 0;
  }
}

// Sliding as the exercises count it: the car moves, points away from where it goes, and has not
// just hit something. Slower than the pass's own drift score allows, because a donut is slow.
// `skid` is how fast the rear tyres slide over the ground: a donut also counts while they spin.
export const SLIDE = 0.19;
export function sliding(car) {
  return abs(car.slip) >= SLIDE && car.v > 3 && !car.hit;
}
const spinning = (car) => !car.hit && (car.skid > 2.3 || sliding(car));
const nose = (car) => ({ x: car.x + sin(car.yaw) * (car.offset + car.length), s: car.s + cos(car.yaw) * (car.offset + car.length) });
const tail = (car) => ({ x: car.x + sin(car.yaw) * (car.offset - car.length), s: car.s + cos(car.yaw) * (car.offset - car.length) });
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

// Donuts: the car turns right round, again and again, with the rear sliding, inside the outer ring.
// It is the car's own turning that is counted, so a donut need not be centred on the marker.
export function donuts(circle, turns = 2) {
  let swept = 0,
    last = null,
    gap = 0,
    best = 0;
  return {
    step(car, dt) {
      const inside = hypot(car.x - circle.x, car.s - circle.s) <= circle.rings[1] + 1.5;
      gap = spinning(car) ? 0 : gap + dt;
      if (!inside || gap > 1) {
        swept = 0;
        last = null;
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

// The figure eight: one loop around each marker, one after the other, in opposite directions, close
// to the markers and with both still standing.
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
      const marker = side < 0 ? eight.a : eight.b;
      if (hypot(car.x - marker.x, car.s - marker.s) > eight.reach) {
        swept = before = 0;
        last = null;
        return false;
      }
      const at = bearing(marker, car);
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

// The corner: in one pass, sliding, the rear of the car runs through both outside zones and the
// nose comes to the clip. Leaving the corner starts the pass again.
export function cornerZones(c) {
  let got = [false, false, false],
    done = false;
  const within = (deg, [a, b]) => deg >= a && deg <= b;
  return {
    step(car) {
      if (done) return true;
      if (car.s < c.s - 6 || hypot(car.x - c.x, car.s - c.s) > c.line + 6) {
        got = [false, false, false];
        return false;
      }
      if (!sliding(car)) return false;
      const rear = tail(car),
        r = hypot(rear.x - c.x, rear.s - c.s),
        deg = (atan2(rear.s - c.s, rear.x - c.x) * 180) / PI;
      if (r >= c.zone[0] && r <= c.zone[1]) c.zones.forEach((z, i) => (got[i] ||= within(deg, z)));
      const front = nose(car),
        clip = polar(c, c.clip.r, c.clip.at);
      got[2] ||= hypot(front.x - clip.x, front.s - clip.s) <= c.clip.reach;
      done = got.every(Boolean);
      return done;
    },
    get value() {
      return done ? 3 : got.filter(Boolean).length;
    },
    of: 3
  };
}

// The exercises of the ground, in the order the panel lists them. `step` takes the car and which
// cones fell in this step, and returns the goals that were reached by it.
export function exercises(layout = pad) {
  const list = [
    { id: 'angle', drill: null, goal: angleHold(20, 5) },
    { id: 'donut', drill: 'circle', goal: donuts(layout.circle, 2) },
    { id: 'eight', drill: 'eight', goal: figureEight(layout.eight) },
    { id: 'slalom', drill: 'slalom', goal: slalom(layout.slalom) },
    { id: 'corner', drill: 'corner', goal: cornerZones(layout.corner) }
  ].map((e) => ({ ...e, done: false }));
  return {
    list,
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
