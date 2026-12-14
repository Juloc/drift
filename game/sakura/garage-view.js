// The workshop room in numbers: how big the hall is, where the camera may stand in it, how far it
// has to stand back for the car to fit into the free part of the screen, and where it looks for
// each group of parts. No drawing here, so `node --test` can check it (garage-view.test.mjs).
// Room coordinates in metres: x across (the door wall seen from inside runs from -7 to 7), y up,
// z from the door (-5) to the back wall (5). The car stands at `bay`, its nose into the room.

export const hall = {
  half: 7,
  deep: 5,
  eave: 4.2,
  ridge: 5.9,
  door: { from: -3.2, to: 3.8, top: 3.6 },
  window: { from: -6.25, to: -4.05, sill: 1.25, top: 3.05 },
  bay: { x: 0, z: 0.15, yaw: Math.PI - 0.14 }
};

const S = Math.SQRT1_2;
// Where the camera may be: every entry is a wall of air, `n · p <= c`. Together they are one convex
// space (the hall without the furniture along its walls and without its corners), so the way from
// the car to the camera never crosses a wall and the distance never jumps while the camera turns.
export const space = [
  { n: [1, 0, 0], c: 5.95 },
  { n: [-1, 0, 0], c: 5.95 },
  { n: [0, 0, 1], c: 3.95 },
  { n: [0, 0, -1], c: 4.55 },
  { n: [S, 0, S], c: 6.7 },
  { n: [-S, 0, S], c: 6.7 },
  { n: [S, 0, -S], c: 7.0 },
  { n: [-S, 0, -S], c: 7.0 },
  { n: [0, -1, 0], c: -0.24 },
  { n: [0, 1, 0], c: 3.45 }
];

// How far the camera can go from `from` in the direction `dir` (a unit vector) before it leaves
// the space, at most `want`.
export function reach(from, dir, want, walls = space) {
  let far = want;
  for (const { n, c } of walls) {
    const along = n[0] * dir[0] + n[1] * dir[1] + n[2] * dir[2];
    if (along <= 1e-6) continue;
    const room = c - (n[0] * from[0] + n[1] * from[1] + n[2] * from[2]);
    far = Math.min(far, Math.max(0, room / along));
  }
  return far;
}

// The lens of the room: 40 degrees upright on a wide screen; an upright phone keeps the width of
// the picture instead, as the pass does.
export const lens = (aspect) => (360 / Math.PI) * Math.atan(Math.tan((40 * Math.PI) / 360) * Math.max(1, 1.42 / aspect));

// The part of the screen the workshop's panel leaves free, from what it covers on each side (parts
// of the screen, 0 to 1): its middle (from the left and the top) and its size.
export function freePart(cover = {}) {
  const left = cover.left || 0,
    right = cover.right || 0,
    top = cover.top || 0,
    bottom = cover.bottom || 0,
    w = Math.max(0.2, 1 - left - right),
    h = Math.max(0.2, 1 - top - bottom);
  return { x: left + w / 2, y: top + h / 2, w, h };
}

// How far the camera stands back so that the whole car fits into the free part of the screen. The
// car is `length` x `width` x `height` metres, seen from `turn` (0 in front of the nose) and from
// `rise` above; the camera looks at the car's middle.
export function fitDistance(car, turn, rise, fov, aspect, free) {
  const t = Math.tan((fov * Math.PI) / 360),
    s = Math.abs(Math.sin(turn)),
    c = Math.abs(Math.cos(turn)),
    across = (s * car.length + c * car.width) / 2,
    depth = (c * car.length + s * car.width) / 2,
    up = car.height / 2 + Math.sin(Math.max(0, rise)) * depth;
  return 1.12 * Math.max(across / (t * aspect * free.w), up / (t * free.h)) + 0.5 * depth;
}

// Where the camera looks for each group of parts, in the car's own measure: `at` is the point it
// looks at (x to the car's right, y up, z to its tail; the middle between the axles is 0),
// `turn` the side it stands on (0 in front of the nose, a quarter turn at the right door, half a
// turn behind the tail), `rise` its height as an angle, `near` its distance as a part of the
// distance that shows the whole car, `lift` how high the lift raises the car (metres).
export function looks(car) {
  const b = car.base / 2,
    t = car.track / 2,
    r = car.radius;
  const whole = { at: [0, 0.5, 0], turn: 0.6, rise: 0.15, near: 1, lift: 0 },
    wheel = { at: [t, r, -b], turn: 1.2, rise: 0.07, near: 0.47, lift: 0.55 },
    front = { at: [0, 0.72, -b - 0.2], turn: 0.42, rise: 0.4, near: 0.6, lift: 0 },
    rear = { at: [0, 0.42, b + 0.55], turn: Math.PI - 0.5, rise: 0.12, near: 0.6, lift: 0.3 },
    side = { at: [t * 0.5, 0.36, 0], turn: Math.PI / 2 - 0.1, rise: 0.03, near: 0.86, lift: 0.55 };
  return {
    car: whole,
    body: { ...whole, turn: 0.95, rise: 0.2 },
    weight: { ...whole, turn: 2.2, rise: 0.3 },
    engine: front,
    boost: { ...front, turn: 0.2, rise: 0.5 },
    exhaust: rear,
    rear,
    drivetrain: { at: [0, 0.3, b * 0.6], turn: Math.PI - 0.95, rise: 0.02, near: 0.7, lift: 0.75 },
    suspension: side,
    side,
    steering: { at: [t * 0.6, r + 0.1, -b], turn: 0.55, rise: 0.12, near: 0.55, lift: 0.4 },
    brakes: { ...wheel, near: 0.4 },
    tyres: { ...wheel, turn: 1.0 },
    wheels: wheel
  };
}

// The camera's place from where it looks: a unit vector from the car to the camera, in the room,
// for a car that stands turned by `yaw`.
export function direction(turn, rise, yaw) {
  const a = turn + yaw;
  return [Math.sin(a) * Math.cos(rise), Math.sin(rise), -Math.cos(a) * Math.cos(rise)];
}

// A point of the car in the room.
export function place(at, bay, height = 0) {
  const c = Math.cos(bay.yaw),
    s = Math.sin(bay.yaw);
  return [bay.x + c * at[0] - s * at[2], height + at[1], bay.z + s * at[0] + c * at[2]];
}

// A value on its way to a goal: the same step at any frame rate.
export const ease = (value, goal, rate, dt) => goal + (value - goal) * Math.exp(-rate * dt);
export function easeAngle(value, goal, rate, dt) {
  const d = Math.atan2(Math.sin(goal - value), Math.cos(goal - value));
  return value + d * (1 - Math.exp(-rate * dt));
}
