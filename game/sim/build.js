// A build is what the player fitted to one car in the workshop: { v: 2, parts: { slot: part id }, tune: { slider: value } }.
// A slot that is missing holds its stock part; a slider value counts only while the part that allows it is fitted.
// Pure logic, no page: apply() turns a car's row of cars.js and a build into the figures the physics reads
// (dynamics.js keeps them as r.setup), summary() into the numbers of the workshop's stat bars.
//
// The figures, and what a stock car has (the physics ran on exactly these numbers before the workshop):
//   mass, front, power (kW), peak (Nm), final, fly    the car's row
//   clutch 1.5        torque the clutch holds, as a multiple of the stock engine's peak torque
//   grip 1            factor on the chassis grip;  gripFront 1.015, gripRear 1: per axle
//   sideFront/Rear 1, alongFront/Rear 1   camber: factor on a tyre's sideways and lengthways force
//   camberFront/Rear 0, toe 0             radians, for the wheels' picture and the front wheels' angle (toe-in positive)
//   drop 0 (mm), spring 184, damper 17.6  ride height and the suspension's rates per kg on the wheel
//   pressure 3.02     absolute tyre pressure at 60 °C, bar
//   spacer 0 (m a wheel), wide false      track and arches
//   lock 38 (°), rack 3.85 (rad/s), quick 14, fast 0.37 (rad at speed), ackermann 1, wheel 12 (turns of the steering wheel)
//   brakeFront 0.395, brakeRear 0.236, fade 485 (°C), hand 0.68, handRate 22
//   diff { power 29, coast 29, cap 365 }  coupling of the rear wheels under power and on overrun, and its limit (Nm)
//   turbo 0, boost 0 (bar), spool 0.52, lag 6, pipe 0    as tuning.js and exhaust.js read them
import { catalogue } from '../data/parts.js';

const SPRING = 184,
  DAMPER = 17.6,
  GRIP = 1.15; // the chassis grip of a car without hand-set figures (dynamics.js)
const { round, min, max, PI } = Math;
const clamp = (v, a, b) => min(b, max(a, v));
const slots = catalogue.flatMap((category) => category.slots);
const rad = (deg) => (deg * PI) / 180;

export const stockBuild = () => ({ v: 2, parts: {}, tune: {} });
// The part a build holds in a slot (the stock part when it names none or one that is gone).
export function fitted(build, slot) {
  return slot.parts.find((part) => part.id === build.parts?.[slot.id]) || slot.parts[0];
}
const slotOf = (id) => slots.find((slot) => slot.id === id);
// A part that needs another one (the boost controller needs a turbo) works only beside it.
export function usable(build, part) {
  return !part.needs || part.needs[1].includes(fitted(build, slotOf(part.needs[0])).id);
}
// The wheel rate of the stock front springs, N/mm: the spring slider is in this unit.
const wheelRate = (car) => (SPRING * car.mass * car.front) / 2000;

// The sliders a build allows, each with its range for this car and its value: only those of fitted parts.
// `start` is the value the part comes with, `stock` the value a stock car has (where the range holds it).
export function sliders(car, build) {
  const list = [];
  for (const slot of slots) {
    const part = fitted(build, slot);
    if (!usable(build, part)) continue;
    for (const def of part.tune || []) {
      let { min: low, max: high, value: start, stock } = def,
        owner = slot;
      if (def.by) {
        owner = slotOf(def.by[0]);
        if (fitted(build, owner).id !== def.by[1]) continue;
      }
      if (def.per === 'spring') [low, high, start, stock] = [low, high, start, stock].map((x) => round(x * wheelRate(car)));
      if (def.per === 'final') start = stock = car.final;
      const digits = (String(def.step).split('.')[1] || '').length;
      const raw = Number(build.tune?.[def.id]);
      const value = Number.isFinite(raw) ? clamp(low + round((raw - low) / def.step) * def.step, low, high) : start;
      list.push({ id: def.id, slot: owner.id, from: slot.id, part: fitted(build, owner), name: def.name, unit: def.unit, min: low, max: high, step: def.step, digits, start, stock, value: +value.toFixed(digits) });
    }
  }
  return list;
}

const adjust = {
  height: (w, v) => (w.drop = -v),
  spring: (w, v, car) => (w.stiff = v / wheelRate(car)),
  damping: (w, v) => (w.damp = 0.6 + 0.05 * v),
  camberF: (w, v) => (w.camberF = v),
  camberR: (w, v) => (w.camberR = v),
  toe: (w, v) => (w.toe = v),
  boost: (w, v) => (w.boost = v),
  ratio: (w, v) => (w.final = v),
  lock: (w, v) => (w.lock = v),
  pressure: (w, v) => {
    // Softer tyres grip a little more and answer later (the stiffness follows the pressure in dynamics.js).
    w.pressure = v + 1.02;
    w.grip *= 1 + 0.03 * (2 - v);
  },
  bias: (w, v) => {
    const total = w.brakeFront + w.brakeRear;
    w.brakeFront = (total * v) / 100;
    w.brakeRear = total - w.brakeFront;
  },
  lsd: (w, v) => {
    const lock = v / 100;
    w.diffPower = 29 + 171 * lock;
    w.diffCoast = 29 + 171 * lock * w.diffWay;
    w.diffCap = 365 + 3635 * lock;
  }
};
// Negative camber: the loaded tyre stands flatter in a corner (best near 2.5°), and bites less when rolling straight.
const side = (deg) => 1 + 0.024 * -deg - 0.0048 * deg * deg,
  along = (deg) => 1 - 0.008 * -deg;

export function apply(car, build = stockBuild()) {
  const w = {
    mass: car.mass,
    front: car.front,
    power: car.power,
    peak: car.peak,
    final: car.final,
    fly: car.fly ?? (0.195 * car.mass) / 1100,
    clutch: 1.5,
    grip: 1,
    gripFront: 1.015,
    gripRear: 1,
    camberF: 0,
    camberR: 0,
    toe: 0,
    drop: 0,
    stiff: 1,
    damp: 1,
    pressure: 3.02,
    spacer: 0,
    wide: false,
    lock: 38,
    rack: 3.85,
    quick: 14,
    fast: 0.37,
    ackermann: 1,
    wheel: 12,
    brakeFront: 0.395,
    brakeRear: 0.236,
    fade: 485,
    hand: 0.68,
    handRate: 22,
    diffPower: 29,
    diffCoast: 29,
    diffCap: 365,
    diffWay: 1,
    turbo: 0,
    boost: 0,
    spool: 0.52,
    lag: 6,
    pipe: 0
  };
  for (const slot of slots) {
    const part = fitted(build, slot);
    if (!usable(build, part)) continue;
    for (const key in part.mul) w[key] *= part.mul[key];
    for (const key in part.add) w[key] += part.add[key];
    Object.assign(w, part.set);
  }
  for (const s of sliders(car, build)) adjust[s.id](w, s.value, car);
  // A lighter car on the same springs and brakes: both act more strongly on each kilogram.
  const lighter = car.mass / w.mass;
  return {
    mass: w.mass,
    front: w.front,
    power: w.power,
    peak: w.peak,
    final: w.final,
    fly: w.fly,
    clutch: w.clutch,
    grip: w.grip,
    gripFront: w.gripFront,
    gripRear: w.gripRear,
    sideFront: side(w.camberF),
    sideRear: side(w.camberR),
    alongFront: along(w.camberF),
    alongRear: along(w.camberR),
    camberFront: rad(w.camberF),
    camberRear: rad(w.camberR),
    toe: rad(w.toe),
    drop: w.drop,
    spring: SPRING * w.stiff * lighter,
    damper: DAMPER * w.damp * lighter,
    pressure: w.pressure,
    spacer: w.spacer,
    wide: w.wide,
    lock: w.lock,
    rack: w.rack,
    quick: w.quick,
    fast: w.fast,
    ackermann: w.ackermann,
    wheel: w.wheel,
    brakeFront: w.brakeFront * lighter,
    brakeRear: w.brakeRear * lighter,
    fade: w.fade,
    hand: w.hand * lighter,
    handRate: w.handRate,
    diff: { power: w.diffPower, coast: w.diffCoast, cap: w.diffCap },
    turbo: w.turbo,
    boost: w.boost,
    spool: w.spool,
    lag: w.lag,
    pipe: w.pipe
  };
}

// The numbers of the stat bars. Power and torque are what the engine gives at full boost through this exhaust
// (the same factors as in dynamics.js and tuning.js); `holds` is the torque the clutch takes before it slips.
export function summary(car, build = stockBuild()) {
  const f = apply(car, build);
  const gain = (1 + 0.29 * f.boost) * (1 + f.pipe * 0.013);
  const kw = f.power * gain,
    nm = f.peak * gain;
  return {
    kw,
    ps: kw * 1.35962,
    nm,
    kg: f.mass,
    ratio: (kw / f.mass) * 1000,
    grip: (car.tuned?.grip ?? GRIP) * f.grip * (f.gripFront * f.sideFront + f.gripRear * f.sideRear) * 0.5,
    lock: f.lock,
    holds: car.peak * f.clutch
  };
}

// A build with one slot changed. Slider values stay: they count again when their part comes back.
export function fit(build, slotId, partId) {
  const parts = { ...build.parts, [slotId]: partId };
  if (partId === 'stock') delete parts[slotId];
  return clean({ v: 2, parts, tune: { ...build.tune } });
}
export function adjusted(build, id, value) {
  return { v: 2, parts: { ...build.parts }, tune: { ...build.tune, [id]: value } };
}

// The garage before the workshop kept { drift, wide, drop, pipe, turbo } under sakura.tune.<number>. The same car
// as parts: the drift kit is the angle kit stage 2, the lowering a coilover set at that height with the spring
// and damper rates the old slider gave (to the slider's step), and no camber or toe.
export function migrate(old, car) {
  const build = stockBuild(),
    level = (v, n) => (Number.isInteger(v) ? clamp(v, 0, n) : 0);
  if (!old || typeof old !== 'object') return build;
  if (old.drift === true) build.parts.steering = 'angle2';
  if (old.wide === true) build.parts.body = 'wide';
  const pipe = level(old.pipe, 2),
    turbo = level(old.turbo, 2),
    drop = level(old.drop, 65);
  if (pipe) build.parts.exhaust = ['', 'catback', 'straight'][pipe];
  if (turbo) build.parts.turbo = ['', 'small', 'big'][turbo];
  if (drop) {
    build.parts.suspension = 'coilovers';
    build.tune = {
      height: -drop,
      spring: round((wheelRate(car) * (SPRING + 1.6 * drop)) / SPRING),
      damping: round(((DAMPER + 0.054 * drop) / DAMPER - 0.6) / 0.05),
      camberF: 0,
      camberR: 0,
      toe: 0
    };
  }
  return build;
}

// Whatever was stored becomes a valid build: an old setup is migrated, unknown parts fall back to stock, a part
// whose partner is gone is taken off, and only numbers stay as slider values.
export function clean(raw, car) {
  if (!raw || typeof raw !== 'object') return stockBuild();
  if (raw.v !== 2) return migrate(raw, car);
  const build = stockBuild();
  for (const slot of slots) {
    const id = raw.parts?.[slot.id];
    if (id !== 'stock' && slot.parts.some((part) => part.id === id)) build.parts[slot.id] = id;
  }
  for (const slot of slots) if (!usable(build, fitted(build, slot))) delete build.parts[slot.id];
  const known = new Set(slots.flatMap((slot) => slot.parts.flatMap((part) => (part.tune || []).map((def) => def.id))));
  for (const id of known) if (Number.isFinite(raw.tune?.[id])) build.tune[id] = raw.tune[id];
  return build;
}
