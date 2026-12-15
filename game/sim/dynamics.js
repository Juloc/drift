import {
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  min,
  max,
  sqrt,
  atan2,
  clamp,
  mix,
  mod,
  approach,
  frame,
  route,
  N,
  step,
  curvature,
  lengthM
} from './road.js';
import { passLane } from './rivals.js';
import { fitChassis, resolveContact } from './contact.js';
import { settings, rival, spool } from './tuning.js';
import { cars, geometry } from './cars.js';
export function dynamics(session, enemies, hit) {
  // Tuned simulation parameters, not factory specifications.
  const gearboxes = [
    { gears: [0, 3.54, 2.24, 1.58, 1.18, 0.92], limit: 8420, idle: 970 },
    { gears: [0, 3.78, 2.37, 1.7, 1.31, 1.09, 0.86], limit: 8150, idle: 920 }
  ];
  const transmissions = cars.map((car) => ({
    ...gearboxes[car.gearbox],
    final: car.final,
    peak: car.peak,
    fly: car.fly ?? (0.195 * car.mass) / 1100,
    cylinders: car.cylinders
  }));

  // The engine and gearing of a car with what its build changes (r.setup: the figures of workshop/build.js).
  const gearing = (index, setup) => ({
    ...(transmissions[index] || transmissions[0]),
    final: setup.final,
    peak: setup.peak,
    fly: setup.fly
  });
  function initDrive(r, index) {
    const spec = gearing(index, r.setup);
    let gear = 1;
    while (
      gear < spec.gears.length - 1 &&
      ((r.v * spec.gears[gear] * spec.final) / r.cfg.radius) * 9.549 > spec.limit * 0.82
    )
      gear++;
    const rpm = max(spec.idle, ((abs(r.forward) * spec.gears[gear] * spec.final) / r.cfg.radius) * 9.549);
    r.motor = {
      spec,
      gear,
      rpm,
      crank: 0,
      shaft: 0,
      clutch: 1,
      torque: 0,
      cut: 0,
      cool: 0,
      water: 84,
      oil: 91,
      clutchT: 68,
      revCut: false,
      driveTorque: 0
    };
    r.model = index;
    r.flash = 0;
    r.motor.boost = 0;
    r.reverse = false;
    r.pair = r.lastMark = null;
  }
  function changeGear(r, step) {
    const e = r.motor,
      n = clamp(e.gear + step, 1, e.spec.gears.length - 1);
    if (e.cut > 0 || n === e.gear || r.reverse) return;
    if (step < 0 && ((abs(r.forward) * e.spec.gears[n] * e.spec.final) / r.cfg.radius) * 9.549 > e.spec.limit * 1.04)
      return;
    e.gear = n;
    e.cut = 0.137;
    e.cool = 0.44;
    e.clutch = 0;
  }
  function transmission(r, dt, controls) {
    let e = r.motor,
      sp = e.spec,
      bot = isBot(r),
      car = r.cfg;
    e.cut = max(0, e.cut - dt);
    e.cool = max(0, e.cool - dt);
    const throttle = r.reverse ? r.brake * 0.56 : r.gas,
      axle = 0.5 * (r.rubber[2].omega + r.rubber[3].omega);
    if (!controls.preview && (bot || own(r).automatic) && !r.reverse && e.cool === 0) {
      let roadRpm = ((max(0, r.forward) * sp.gears[e.gear] * sp.final) / car.radius) * 9.549;
      if (e.rpm > sp.limit * 0.903 && roadRpm > sp.limit * 0.68) changeGear(r, 1);
      else if (e.gear > 1 && roadRpm < sp.limit * 0.392 && r.hand < 0.15) changeGear(r, -1);
    }
    let gearing = sp.final * (r.reverse ? -3.44 : sp.gears[e.gear]);
    let shaft = gearing * axle;
    let w = e.rpm / 9.5493;
    let speed = e.rpm / sp.limit;
    if (speed >= 0.999) e.revCut = true;
    if (speed < 0.95) e.revCut = false;
    let throttleCut = e.revCut || e.cut > 0.05 ? 0 : throttle;
    let idleTorque = clamp((sp.idle + 125 - e.rpm) / 325) * sp.peak * 0.44;
    let curve = clamp(0.65 + 0.4 * sin(clamp((speed - 0.04) * 0.835) * PI) - 0.06 * (1 - speed), 0.46, 1);
    const boost = spool(e, r.setup, dt, throttle, controls.preview);
    let combustion =
      throttleCut * min(sp.peak * curve, car.power / max(w, 1)) * boost * (1 + r.setup.pipe * 0.013) + idleTorque;
    // Average a firing harmonic over this step so the engine torque ripple
    // remains bounded when multiple cylinders fire within one physics update.
    const halfStep = dt * w * sp.cylinders * 0.25;
    const pulse = (sin(halfStep) / max(0.00001, halfStep)) * cos(e.crank * sp.cylinders * 0.5 + halfStep);
    combustion *= 1 + (sp.cylinders === 4 ? 0.23 : 0.1) * pulse;
    let resistance =
      sp.peak * (0.039 + 0.117 * speed + 0.033 * speed * speed) * clamp(1 + (91 - e.oil) * 0.002, 0.93, 1.25);
    let launch = clamp((e.rpm - sp.idle * 0.91) / 1150 + 0.23 * throttle);
    let grip = max(launch, clamp((abs(shaft) - 115) / 48));
    let engage = controls.clutch || e.cut > 0.057 ? 0 : grip * (1 - clamp(r.hand * 1.7));
    e.clutch = approach(e.clutch, engage, engage < e.clutch ? 55 : 15, dt);
    // Solve the clutch impulse against reflected axle inertia, allowing slip at launch.
    let diff = w - shaft,
      net = combustion - resistance * (controls.preview && throttle < 0.12 ? 3.5 : 1);
    let equiv = 1 / sp.fly + (gearing * gearing) / (3.48 + car.mass * car.radius * car.radius * 0.32);
    let clutchLoad = (diff + (net * dt) / sp.fly) / (equiv * dt + 0.023);
    // The clutch holds a multiple of the stock engine's torque: a tuned engine can make it slip.
    let maxTransfer = e.clutch * cars[r.model].peak * r.setup.clutch * clamp(1 - (e.clutchT - 300) * 0.002, 0.58, 1);
    clutchLoad = clamp(clutchLoad, -maxTransfer, maxTransfer);
    e.torque = approach(e.torque, net, 30, dt);
    e.rpm = clamp(
      (w + ((net - clutchLoad) * dt) / (sp.fly * (controls.preview && throttle > 0.12 ? 1.45 : 1))) * 9.5493,
      sp.idle * 0.89,
      sp.limit * 1.025
    );
    e.crank = mod(e.crank + (dt * e.rpm) / 9.5493, TAU * 2);
    e.shaft = mod(e.shaft + dt * axle * sp.final, TAU);
    e.clutchT += dt * (abs(clutchLoad * diff) * 0.00018 - (e.clutchT - 42) * 0.041);
    e.water += dt * ((combustion * w) / 340000 + 0.08 - (e.water - 78) * (0.013 + 0.00052 * r.v));
    e.oil += dt * ((e.water + 7 + speed * 11 - e.oil) * 0.066);
    e.driveTorque = clutchLoad * gearing * 0.925;
    return e.driveTorque / car.radius;
  }
  function heatTyre(r, t, dt, fx, fy, roll, side, brakeTorque) {
    let slipSpeed = t.omega * r.cfg.radius - roll;
    let energy = abs(fx * slipSpeed) + abs(fy * side);
    t.loss = energy;
    let air = 0.021 + 0.00094 * r.v;
    t.disc += dt * (abs(brakeTorque * t.omega) * 0.00033 - (t.disc - 24) * air * 1.49);
    t.temperature += dt * (energy * 0.000205 + (t.disc - t.temperature) * 0.0026 - (t.temperature - 28) * air);
    t.wear = clamp(t.wear + dt * energy * 0.000000023 * (1 + max(0, t.temperature - 115) * 0.019));
    t.pressure = ((t.temperature + 273.15) * r.setup.pressure) / 333.15 - 1;
    t.grip = clamp(1 - 0.000016 * (t.temperature - 76) ** 2 - 0.22 * t.wear, 0.65, 1);
    t.heatSlip = clamp((energy - 2100) / 17500) * clamp(t.load / 1000);
  }
  // Project four oriented corners onto both sets of body axes. Resolve the
  // shallowest overlap using an off-centre impulse, including yaw inertia.
  // `others` are the cars of other people online (netcontact.js): bodies with a place, a speed and a weight that this page only
  // guesses. They meet the cars people drive here and nothing else; a car that is passable for now (`ghost`) meets nobody's.
  // Each body is told what touched it (`touched`); the hardest such hit of each local car is kept in `r.netHit` for the ghost rule.
  function contacts(others = []) {
    const cars = [driver, ...enemies];
    const people = others.length ? cars.filter((r) => !isBot(r)) : [];
    for (let pass = 0; pass < 5; pass++) {
      let moved = false;
      for (let i = 0; i < cars.length; i++)
        for (let j = i + 1; j < cars.length; j++) {
          const a = cars[i],
            b = cars[j],
            closing = resolveContact(a, b);
          if (closing === undefined) continue;
          moved = true;
          for (const r of [a, b])
            if (closing > 2 && !isBot(r) && r.impact <= 0) {
              r.impact = 0.55;
              r.thud = closing; // for the ear (exhaust.js): how hard
              (r.onHit || hit)('Kontakt · Combo verloren', 0.9);
            }
        }
      for (const r of people)
        for (const o of others) {
          if (r.ghost || o.ghost) continue;
          let closing;
          if (o.mirror?.car === r) {
            // a hit the other page felt and this one did not: the own car's side of it (netcontact.js)
            r.vx += o.mirror.x;
            r.vz += o.mirror.z;
            closing = o.mirror.closing;
            o.mirror = null;
          } else {
            closing = resolveContact(r, o);
            if (closing === undefined) continue;
            o.touched(closing || 0);
          }
          moved = true;
          r.netHit = max(r.netHit || 0, closing || 0);
          if (closing > 2 && r.impact <= 0) {
            r.impact = 0.55;
            r.thud = closing;
            (r.onHit || hit)('Kontakt · Combo verloren', 0.9);
          }
        }
      if (!moved) break;
      for (const r of cars) {
        locate(r);
        barrier(r);
        updateVelocity(r);
      }
    }
  }
  /** The body of a car model as another page drives it, as far as this page can know it: the stock build's size and weight. */
  function body(model) {
    const r = { model, setup: rival(model), rubber: [] };
    r.cfg = chassis(model, r.setup);
    fitChassis(r);
    return r.cfg;
  }

  // Never materialise inside another vehicle, even across the lap boundary.
  function recoverCar(r, lane, speed) {
    for (let back = 0; back <= 56; back += 7) {
      const t = sampleRoad(r.s - back);
      for (const x of [lane, -3.4, 3.4, 0]) {
        const clear = [driver, ...enemies].every(
          (q) => q === r || Math.hypot(q.pos.x - t.x + x * t.fz, q.pos.z - t.z - x * t.fx) > 6
        );
        if (clear) {
          place(r, r.s - back, x, speed);
          return;
        }
      }
    }
  }

  // Metres, seconds, kilograms. Positive yaw turns right. The track is sampled
  // for tyre contacts and barrier collisions, never used to advance a car.
  const wrap = (a) => atan2(sin(a), cos(a)),
    driver = { i: -1 };
  // A second person at the same screen (coop.js) is a car in `enemies` marked `human`: no bot pilot and none of the bots' shortcuts, the player's
  // own physics. Its own steering help and gearbox are in `r.own` (as `session` has them for the driver); a hit is told to `r.onHit`.
  const isBot = (r) => r !== driver && !r.human,
    own = (r) => r.own || session;

  // Every figure of a car comes from cars.js. The packed car carries hand-set chassis
  // figures; the glb cars are drift conversions whose geometry is the four wheel pivots of
  // the model, and whose mass, weight distribution, torque curves and damping are game tuning.
  // Mass, weight split, power and grip are the build's (a stock build gives the row's own).
  function chassis(i, setup) {
    const { tuned } = cars[i];
    const { mass, front, power } = setup;
    const { base, track, radius } = geometry(i);
    const c = {
      mass,
      base,
      track,
      radius,
      front,
      height: 0.46,
      inertia: mass * base * base * 0.218,
      power: power * 1000,
      grip: 1.15,
      half: track / 2 + 0.154,
      length: base / 2 + 0.935,
      ...tuned
    };
    if (tuned) c.inertia *= mass / cars[i].mass;
    c.grip *= setup.grip;
    return c;
  }
  const path = route.map((p, i) => {
    let f = frame(i * step);
    return { x: p.x, z: p.z, y: p.y, fx: f.f.x / cos(f.slope), fz: f.f.z / cos(f.slope), k: curvature(i * step, 6) };
  });
  // The ground the cars are on: a line of samples the physics measures against (s along it,
  // x across it) and the walls beside it. The pass is the ground until a place sets its own:
  // `half` is where the side walls stand, `ends` ([from, to] in s) closes a ground that is
  // no loop, and `open` says there is no lane to follow, so the steering aid follows none.
  // A built place (place/build.mjs) also brings `height(s, x)`, `wall(s, x)` and `cross(s)`.
  const pass = { path, N, step, half: 6.79 };
  let ground = pass;
  function setGround(next) {
    ground = next || pass;
  }
  // How much of the tyres' grip the weather leaves, on whatever ground the cars are: 1 is a dry road (the default,
  // and what every recorded run was driven on), rain sets RAIN_GRIP of place/mood-plan.mjs. A ground can also bring
  // a number of its own as `grip`; the two are multiplied.
  let weatherGrip = 1;
  function setGrip(factor = 1) {
    weatherGrip = factor > 0 ? factor : 1;
  }
  function sampleRoad(s, out = {}) {
    const { path, N, step } = ground;
    const q = mod(s / step, N),
      i = Math.floor(q),
      a = path[i],
      b = path[(i + 1) % N],
      t = q - i;
    out.x = mix(a.x, b.x, t);
    out.z = mix(a.z, b.z, t);
    out.y = mix(a.y, b.y, t);
    out.fx = mix(a.fx, b.fx, t);
    out.fz = mix(a.fz, b.fz, t);
    out.k = mix(a.k, b.k, t);
    out.yaw = atan2(out.fx, -out.fz);
    out.grade = (b.y - a.y) / step;
    return out;
  }
  function locate(r) {
    let t = r.road;
    for (let j = 0; j < 2; j++) {
      sampleRoad(r.s, t);
      let dx = r.pos.x - t.x,
        dz = r.pos.z - t.z;
      r.x = dz * t.fx - dx * t.fz;
      r.s += (dx * t.fx + dz * t.fz) / clamp(1 - r.x * t.k, 0.57, 1.44);
    }
    sampleRoad(r.s, t);
  }
  function setMechanical(r, i, setup = isBot(r) ? rival(i) : settings(i)) {
    r.setup = setup;
    r.cfg = chassis(i, setup);
    let c = r.cfg;
    r.rubber = [];
    initDrive(r, i);
    for (let front of [true, false])
      for (let sign of [-1, 1]) {
        let a = c.base * ((front ? 1 : 0) - c.front),
          b = sign * c.track * 0.5;
        r.rubber.push({
          front,
          sign,
          a,
          b,
          load: 0,
          angle: 0,
          spin: 0,
          omega: r.forward / c.radius,
          ground: 0,
          prevGround: null,
          grip: 1,
          skid: 0,
          temperature: 58,
          wear: 0,
          disc: 72,
          heatSlip: 0,
          pressure: 2.01,
          loss: 0
        });
      }
    fitChassis(r);
  }
  // A changed build on a standing car (the workshop): new figures, the engine keeps running.
  function retune(r, setup = settings(r.model)) {
    r.setup = setup;
    r.cfg = chassis(r.model, setup);
    r.motor.spec = gearing(r.model, setup);
    for (const wheel of r.rubber) wheel.a = r.cfg.base * ((wheel.front ? 1 : 0) - r.cfg.front);
    fitChassis(r);
  }
  function place(r, s, x, speed, drift = 0) {
    const t = sampleRoad(s);
    Object.assign(r, {
      s,
      x,
      road: t,
      v: speed,
      forward: speed * cos(drift),
      lat: -speed * sin(drift),
      pos: new V(t.x - x * t.fz, t.y, t.z + x * t.fx),
      heading: t.yaw + drift,
      vx: speed * t.fx,
      vz: speed * t.fz,
      vy: t.grade * speed,
      rate: t.k * speed,
      slip: drift,
      roll: 0,
      rollVel: 0,
      pitch: t.grade * cos(drift),
      pitchVel: 0,
      steer: 0,
      gas: 0,
      brake: 0,
      hand: 0,
      impact: 0,
      trail: 0,
      thinking: 0,
      targetLane: x,
      passing: null,
      passSide: 0,
      stuck: 0,
      smoking: false,
      skidding: 0,
      cool: 0,
      control: { gas: 0, brake: 0, hand: 0, steer: 0 }
    });
    setMechanical(r, r === driver ? session.model : r.car.model);
    r.roll = -t.grade * sin(drift);
    for (let wheel of r.rubber) {
      wheel.ground = r.pitch * wheel.a + r.roll * wheel.b;
      wheel.load = r.cfg.mass * 4.905 * (wheel.front ? r.cfg.front : 1 - r.cfg.front);
    }
  }
  function guide(r, offset) {
    let speed = r.v,
      reach = clamp(4.5 + speed * 0.49, 6, 23),
      a = sampleRoad(r.s + reach);
    let dx = a.x - a.fz * offset - r.pos.x,
      dz = a.z + a.fx * offset - r.pos.z;
    let motion = speed > 2 ? atan2(r.vx, -r.vz) : r.heading;
    let diff = wrap(atan2(dx, -dz) - motion);
    return clamp((2 * speed * sin(diff)) / reach, -11 / max(speed, 6), 11 / max(speed, 6));
  }
  function pilot(r, dt) {
    const c = r.control;
    if ((r.thinking -= dt) > 0) return c;
    r.thinking = 0.038;
    // The pilot looks ahead on the active course. Difficulty changes only
    // target speed, braking and drift intent, never the car or tyre physics.
    const { path, N, step } = ground;
    const lap = ground === pass ? lengthM : N * step;
    const style = r.style;
    const pace = (r.pace ?? 1) * (style?.pace ?? 1);
    const traffic = style ? [] : null;
    let leader, clearance, preferredSide, crowded = false;
    const limit = style && ground.wall ? clamp(ground.wall(r.s, r.x) - r.cfg.half - 0.8, 1, 4.35) : 4.35;
    let top = (33.6 - r.i * 0.97) * pace,
      lane = r.lane + sin(r.s * 0.026 + r.i) * 0.47;
    for (let j = 0; j <= 96; j += 4) {
      const ahead = ground.ends ? min(ground.ends[1], r.s + j) : r.s + j;
      let k = abs(path[mod(Math.round(ahead / step), N)].k);
      top = min(top, sqrt((8.1 - 0.22 * r.i) * pace ** 2 / max(k, 0.002) + 2 * (style?.braking ?? 7.35) * max(0, j - 5)));
    }
    let priority = -Infinity;
    for (let q of [driver, ...enemies]) {
      if (q === r) continue;
      let d = ground.ends ? q.s - r.s : mod(q.s - r.s + lap / 2, lap) - lap / 2;
      if (d < (style ? -6 : -4) || d > 65) continue;
      const closing = max(0, r.v - q.forward);
      const gap = r.cfg.length + q.cfg.length + 1.65 + r.v * (style?.gap ?? 0.26);
      // Leave room for both cars' tails to swing as well as a wider pass at high closing speed.
      const width =
        r.cfg.half +
        q.cfg.half +
        0.55 +
        abs(sin(q.slip)) * q.cfg.length +
        abs(sin(r.slip)) * r.cfg.length +
        clamp(closing / 20) * 0.9;
      if (style) {
        traffic.push({ car: q, d, clearance: width });
        if (d < gap + 3 && abs(q.x - r.x) < width + 1.3) crowded = true;
        if (d < -4) continue;
      }
      const look = gap + closing * 0.55 + closing ** 2 / 14;
      // Commit to one passing side. A second opponent should not steer us back into the first.
      const hazard = closing - max(0, d - gap) * 0.14;
      if (d < max(look + 6, 18) && abs(q.x - lane) < width + 0.85 && hazard > priority) {
        priority = hazard;
        const preferred = abs(r.x - q.x) > 0.75 ? Math.sign(r.x - q.x) : q.x > 0 ? -1 : 1;
        const side = abs(q.x + preferred * width) < 4.35 ? preferred : -preferred;
        if (style) {
          leader = q;
          clearance = width;
          preferredSide = preferred;
        } else lane = clamp(q.x + side * max(width + 0.82, abs(q.x - lane)), -4.35, 4.35);
      }
      // Leave braking room until our rear axle can clear the other car.
      if (style && d > 0 && d < look + 3 && abs(q.x - r.x) < width + 0.35) {
        const clear = max(0, d - r.cfg.length - q.cfg.length - 1.4);
        top = min(top, max(0, q.forward) + sqrt(2 * 5.2 * clear));
      }
      if (d > 0 && d < look && abs(q.x - r.x) < width) {
        top = min(top, max(0, q.forward + 0.65 * (d - gap)));
      }
    }
    if (leader) lane = passLane(r, leader, traffic, clearance, limit, preferredSide);
    else if (style) r.passing = null;
    if (style) {
      // Hold the lane while doors overlap, even if a different car ahead
      // would make the other side tempting.
      let left = -limit, right = limit;
      for (const { car, d, clearance } of traffic) {
        if (abs(d) > 5.5) continue;
        if (r.x < car.x) right = min(right, car.x - clearance);
        else left = max(left, car.x + clearance);
      }
      lane = left <= right ? clamp(lane, left, right) : clamp(r.x, -limit, limit);
    }
    r.targetLane = approach(r.targetLane ?? r.x, lane, style ? 3.8 : 4.8, 0.04);
    let rate = guide(r, r.targetLane),
      k = sampleRoad(r.s + 5).k,
      corner = clamp((abs(k) - 0.004) * 71);
    let aim = Math.sign(k) * corner * (style?.angle ?? (0.29 + 0.036 * (4 - r.i))) * clamp((r.v - 7) / 6);
    if (style) {
      // Keep the rear in line in traffic and unwind the slide near a wall.
      aim *= (crowded ? 0.34 : 1) * clamp((limit + 0.4 - abs(r.x)) / 1.6);
      if (abs(r.slip) > 0.52) aim *= 0.5;
    }
    c.rate = rate;
    c.drift = aim;
    c.steer = clamp((rate * max(6, r.v)) / 10, -1, 1);
    c.gas = clamp(0.19 + (top - r.v) * 0.33 + corner * 0.26);
    c.brake = clamp((r.v - top - 0.35) * 0.27);
    c.hand = abs(aim) > 0.19 && abs(r.slip) < abs(aim) * 0.51 && abs(r.x) < 3 && r.v > 10 && r.cool <= 0 ? 0.58 : 0;
    if (c.hand) r.cool = 0.13;
    if (top < 1) {
      c.gas = 0;
      c.brake = 1;
      c.hand = 0;
    } else if (abs(r.slip) > 0.58) {
      c.gas = 0.12;
      c.hand = 0;
    }
    return c;
  }
  // Steering aid moves only the front wheels. It cannot change yaw or velocity.
  function steering(r, c, bot) {
    let u = r.forward,
      speed = r.v;
    const lock = (r.setup.lock * PI) / 180;
    const raw = c.steer * mix(lock, r.setup.fast, clamp(speed / 27));
    if ((!bot && !own(r).assist) || u < 2) return raw;
    const turn = bot
      ? c.rate
      : mix(ground.open ? 0 : guide(r, 0), (c.steer * 11.4) / max(speed, 6), 0.33 + 0.63 * abs(c.steer));
    const target = bot
      ? c.drift
      : clamp(
          (c.steer * (0.205 + 0.3 * r.gas + 0.34 * r.hand) + r.hand * Math.sign(r.slip || turn) * 0.21) *
            clamp((speed - 4) / 8),
          -0.825,
          0.825
        );
    let alpha = atan2(r.lat + r.rate * r.cfg.base * (1 - r.cfg.front), max(u, 1));
    const desire = turn + wrap(target - r.slip) * (bot ? 2.45 : 1.83);
    const feed = clamp(turn * speed * 0.0106, -0.137, 0.137);
    let delta = alpha + feed + clamp((desire - r.rate) * 0.255, -0.27, 0.27);
    return clamp(mix(raw, delta, clamp((speed - 2) / 4.5)), -lock, lock);
  }
  function integrate(r, c, dt) {
    const car = r.cfg,
      bot = isBot(r),
      m = car.mass,
      g = 9.81,
      t = r.road,
      { path, N, step } = ground;
    r.impact = max(0, r.impact - dt);
    r.cool -= dt;
    r.gas = approach(r.gas, c.gas, 10, dt);
    r.brake = approach(r.brake, c.brake, 16, dt);
    const setup = r.setup;
    r.hand = approach(r.hand, c.hand, setup.handRate, dt);
    let desired = steering(r, c, bot);
    const rate = setup.rack * dt;
    r.steer += clamp((desired - r.steer) * (1 - Math.exp(-setup.quick * dt)), -rate, rate);
    let sn = sin(r.heading),
      cs = cos(r.heading);
    let u = sn * r.vx - cs * r.vz,
      w = cs * r.vx + sn * r.vz;
    let totalX = 0,
      totalY = 0,
      yaw = 0,
      vertical = 0,
      rollMoment = 0,
      pitchMoment = 0,
      rearSlide = 0;

    let reverse = !bot && r.brake > 0.3 && r.gas < 0.05 && (u < 0.22 || r.reverse);
    r.reverse = !!reverse;
    let drive = transmission(r, dt, c);
    if (reverse) drive *= clamp((10 + u) / 3);
    let braking = reverse ? 0 : r.brake;
    const radius = car.radius,
      rearAvg = 0.5 * (r.rubber[2].omega + r.rubber[3].omega);
    for (let wheel of r.rubber) {
      let { front, a, b } = wheel;
      let dx = sn * a + cs * b,
        dz = -cs * a + sn * b;
      let ds = (dx * t.fx + dz * t.fz) / clamp(1 - t.k * r.x, 0.55, 1.6);
      let ri = mod((r.s + ds) / step, N),
        idx = Math.floor(ri);
      let roadY = mix(path[idx].y, path[(idx + 1) % N].y, ri - idx);
      // a place with a banked road says its own height, across the road too (place/build.mjs)
      if (ground.height) roadY = ground.height(r.s + ds, r.x + dz * t.fx - dx * t.fz);
      let h = roadY - r.pos.y;
      wheel.ground = h;
      let vy = wheel.prevGround === null ? r.vy : (roadY - wheel.prevGround) / dt;
      wheel.prevGround = roadY;
      let compression = h - r.pitch * a - r.roll * b;
      let damper = vy - r.vy - r.pitchVel * a - r.rollVel * b;
      let weight = m * (front ? car.front : 1 - car.front) * 0.5;
      let normal = clamp(
        weight * (g + setup.spring * compression + setup.damper * damper),
        0,
        weight * g * 3.1
      );
      wheel.load = normal;
      vertical += normal;
      rollMoment += normal * b;
      pitchMoment += normal * a;
      let delta = front ? atan2(car.base * sin(r.steer), car.base * cos(r.steer) - b * sin(r.steer)) : 0;
      // Reduce Ackermann near full drift lock so the inside tyre does not turn sideways.
      if (setup.ackermann < 1 && front) delta = mix(r.steer, delta, setup.ackermann);
      if (front) delta -= wheel.sign * setup.toe;
      wheel.angle = delta;
      let co = cos(delta),
        si = sin(delta),
        long = u - r.rate * b,
        lat = w + r.rate * a;
      let rolling = long * co + lat * si,
        sideways = -long * si + lat * co;
      const speedRef = max(2.3, abs(rolling), 0.33 * abs(wheel.omega * radius));
      let slipAngle = atan2(sideways, max(2.7, abs(rolling)));
      let ratio = (wheel.omega * radius - rolling) / speedRef;
      let capacity =
        normal *
        wheel.grip *
        car.grip *
        (weatherGrip * (ground.grip ?? 1)) *
        (front ? setup.gripFront : setup.gripRear) *
        (1 - 0.073 * clamp(normal / (weight * g) - 1, -1, 1));
      let forceX = 0,
        forceY = 0;
      if (capacity > 0) {
        let stiffness = clamp(1 + 0.12 * (wheel.pressure - 2.1), 0.87, 1.12);
        let sy = slipAngle * 8.15 * stiffness,
          sx = ratio * 9.85 * stiffness;
        let mag = Math.hypot(sx, sy);
        let factor = (capacity * sin(1.38 * Math.atan(mag))) / max(mag, 0.00001);
        forceX = sx * factor * (front ? setup.alongFront : setup.alongRear);
        forceY = -sy * factor * (front ? setup.sideFront : setup.sideRear);
      }
      let engine = front ? 0 : drive * 0.5 * radius;
      // The differential and a soft rev cut keep the rear tyres coupled.
      if (!front) {
        let spinCap = bot ? 1.22 : own(r).assist ? 1.34 : 1.85;
        if (engine > 0) engine *= clamp((max(11, abs(u)) * spinCap - wheel.omega * radius) / 3);
        engine += clamp((rearAvg - wheel.omega) * (drive < 0 ? setup.diff.coast : setup.diff.power), -setup.diff.cap, setup.diff.cap);
      }
      let fade = clamp(1 - max(wheel.disc - setup.fade, 0) * 0.0011, 0.48, 1);
      let drag =
        (braking * m * g * radius * (front ? setup.brakeFront : setup.brakeRear) +
          (front ? 0 : r.hand * m * g * radius * setup.hand)) *
        fade;
      wheel.travel = clamp(compression, -0.115, 0.112);
      wheel.slipRatio = ratio;
      wheel.slipAngle = slipAngle;
      let I = front ? 1.13 : 1.74;
      let torque = engine - forceX * radius - 0.024 * wheel.omega;
      let omega = wheel.omega + (dt * torque) / I;
      let match = rolling / radius;
      if ((omega - match) * (wheel.omega - match) < 0 && abs(engine) < abs(forceX * radius))
        omega = match + engine * 0.0008;
      omega -= clamp(omega, (-drag * dt) / I, (drag * dt) / I);
      if (!front && r.hand > 0.89) omega = 0;
      wheel.omega = clamp(omega, -125, 252);
      wheel.spin += wheel.omega * dt;
      heatTyre(r, wheel, dt, forceX, forceY, rolling, sideways, drag);
      wheel.skid = Math.hypot(sideways, rolling - radius * wheel.omega);
      if (!front) rearSlide += wheel.skid * 0.5;
      let fx = forceX * co - forceY * si,
        fy = forceX * si + forceY * co;
      totalX += fx;
      totalY += fy;
      yaw += a * fy - b * fx;
    }
    let drag = (0.429 * r.v + 131 / max(r.v, 1.8)) / m;
    r.vx += dt * ((totalX * sn + totalY * cs) / m - drag * r.vx - t.fx * g * t.grade);
    r.vz += dt * ((-totalX * cs + totalY * sn) / m - drag * r.vz - t.fz * g * t.grade);
    // a banked road pulls the car down its lean (`cross`: the fall of height for a metre to the right)
    if (ground.cross) {
      const lean = g * ground.cross(r.s) * dt;
      r.vx -= lean * t.fz;
      r.vz += lean * t.fx;
    }
    r.rate += dt * (yaw / car.inertia - 0.135 * r.rate);
    r.rate = clamp(r.rate, -4.6, 4.6);
    r.heading = wrap(r.heading + r.rate * dt);
    r.vy += dt * (vertical / m - g);
    r.pos.y += dt * r.vy;
    r.rollVel +=
      dt * ((rollMoment + totalY * (car.height - r.setup.drop * 0.001)) / (m * 0.45) - r.roll * 92 - 4.1 * r.rollVel);
    r.pitchVel += dt * ((pitchMoment + totalX * (car.height - r.setup.drop * 0.001)) / (m * 1.16) - 1.44 * r.pitchVel);
    r.roll = clamp(r.roll + r.rollVel * dt, -0.21, 0.21);
    r.pitch = clamp(r.pitch + r.pitchVel * dt, -0.32, 0.32);
    r.pos.x += dt * r.vx;
    r.pos.z += dt * r.vz;
    locate(r);
    const relative = barrier(r);
    updateVelocity(r);
    r.skidding = rearSlide;
    r.smoking = r.rubber.some(
      (t) => t.heatSlip > 0.145 && t.skid > 2.65 && (abs(r.slip) > 0.085 || abs(t.slipRatio) > 0.29)
    );
    if (bot) {
      r.stuck = r.v < 2.8 || abs(relative) > 1.47 || abs(r.x) > 5.44 ? r.stuck + dt : 0;
      if (r.stuck > 2.5) recoverCar(r, r.lane, 8);
    }
  }

  function barrier(r) {
    const t = r.road,
      relative = wrap(r.heading - t.yaw);
    // `wall(s, x)`: a place whose edges stand at their own distances, by the side the car is on
    r.x = wall(r, t.fx, t.fz, r.x, ground.wall ? ground.wall(r.s, r.x) : ground.half, relative);
    // A ground that is no loop also ends: the same wall, turned a quarter.
    if (ground.ends) {
      const [from, to] = ground.ends,
        mid = (from + to) / 2;
      r.s = mid + wall(r, t.fz, -t.fx, r.s - mid, (to - from) / 2, wrap(relative + PI / 2));
    }
    return relative;
  }
  // One pair of walls along the direction (fx, fz), `half` to each side of the line; x is where
  // the car is across it and `relative` its heading against it. Returns x, held inside.
  function wall(r, fx, fz, x, half, relative) {
    const car = r.cfg,
      bot = isBot(r);
    const bound = half - abs(sin(relative)) * (car.length + abs(car.offset)) - abs(cos(relative)) * car.half;
    if (abs(x) > bound) {
      let side = Math.sign(x),
        pen = abs(x) - bound;
      r.pos.x += side * pen * fz;
      r.pos.z -= side * pen * fx;
      x = side * bound;
      let closing = side * (r.vz * fx - r.vx * fz);
      if (closing > 0) {
        let bounce = closing * 1.245;
        r.vx += side * bounce * fz;
        r.vz -= side * bounce * fx;
        let friction = clamp(1 - 0.024 * closing, 0.55, 0.999);
        r.vx *= friction;
        r.vz *= friction;
        if (closing > 0.6) r.rate -= side * closing * 0.065 + relative * 0.32;
        if (r.impact <= 0 && closing > 1.3) {
          r.impact = 0.81;
          r.thud = closing;
          if (!bot) {
            (r.onHit || hit)('Leitplanke · Combo verloren', 0.9);
          }
        }
      }
    }
    return x;
  }

  function updateVelocity(r) {
    r.v = Math.hypot(r.vx, r.vz);
    const sn = sin(r.heading),
      cs = cos(r.heading);
    r.forward = sn * r.vx - cs * r.vz;
    r.lat = cs * r.vx + sn * r.vz;
    r.slip = r.v > 0.7 ? atan2(-r.lat, max(0.2, abs(r.forward))) : 0;
  }

  return {
    driver,
    wrap,
    place,
    integrate,
    pilot,
    contacts,
    recoverCar,
    changeGear,
    setMechanical,
    retune,
    body,
    transmission,
    setGround,
    setGrip
  };
}
