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
  door: { from: -0.4, to: 6.2, top: 3.6 },
  window: { from: -6.25, to: -4.05, sill: 1.25, top: 3.05 },
  // The car came in through the door at a slant and stands across the hall's long way: seen from
  // the back left corner, where the camera has the most room, the open door is behind it.
  bay: { x: 0.9, z: -0.1, yaw: Math.PI + 0.43 },
  // Where the evening sun stands, seen from inside: this far right of straight out of the door
  // (radians), and how steeply its light falls (the pass's sun lamp stands higher than its sun).
  sun: { right: 0.82, fall: 0.468 }
};

const S = Math.SQRT1_2;
// Where the camera may be: every entry is a wall of air, `n · p <= c`. Together they are one convex
// space (the hall without the furniture along its walls and in its corners), so the way from the
// car to the camera never crosses a wall and the distance never jumps while the camera turns.
export const space = [
  { n: [1, 0, 0], c: 5.85 },
  { n: [-1, 0, 0], c: 5.95 },
  { n: [0, 0, 1], c: 3.95 },
  { n: [0, 0, -1], c: 4.55 },
  { n: [S, 0, S], c: 5.1 }, // the engine on its stand
  { n: [-S, 0, S], c: 6.0 }, // the sofa and the shelves
  { n: [-0.42, 0, -0.91], c: 4.52 }, // drums and tyres left of the door
  { n: [0, -1, 0], c: -0.24 },
  { n: [0, 1, 0], c: 3.45 }
];

// A second hall: the model `assets/garage/workshop.glb` (12 x 9 m and 4 m high, a two-post lift in
// its middle, a door 6 m wide in the middle of one long wall, its show wall opposite). It is set
// into the room turned half round and moved, so that its door stands in the room's door wall in
// front of the same evening: a point (x, y, z) of the model is (at[0] - x, y, at[2] - z) in the
// room. The car stands straight between the posts, its nose to the door: beside the lift the hall
// is narrow (a rim stand, a tool cart), so the camera's room is a lane along the car that goes on
// through the door into the yard, and the first look is from out there, with the hall behind the
// car and the evening sun on its nose. The sun comes in more from the front, to reach the car.
export const modelHall = {
  at: [2.9, 0, -0.5],
  half: 6,
  deep: 4.5,
  eave: 3.6,
  door: { from: -0.1, to: 5.9, top: 3.4 },
  bay: { x: 2.9, z: -0.5, yaw: 0 },
  sun: { right: 0.3, fall: 0.468 },
  // The looks at the whole car that differ here: from the door on either side and from above the
  // nose (behind the car the hall has no room for the whole of it).
  looks: { car: { turn: -0.42, rise: 0.14 }, body: { turn: 0.42, rise: 0.2 }, weight: { turn: 0.12, rise: 0.32 } },
  sway: 0.4, // the camera sways less in the narrow lane
  post: 1.41, // the lift's posts stand this far from the middle of the car, on both sides
  pads: 1.18, // and its pads reach this far along the car
  out: 7.6 // the camera goes this far out of the door wall's side of the room (z = -out)
};
export const modelSpace = [
  { n: [1, 0, 0], c: 5.4 }, // the tool cart beside the lift, the door's post
  { n: [-1, 0, 0], c: -0.15 }, // the rim stand, the door's other post
  { n: [0, 0, 1], c: 3.4 },
  { n: [0, 0, -1], c: modelHall.out },
  { n: [S, 0, S], c: 4.5 }, // the workbench
  { n: [-S, 0, S], c: 0.8 }, // the compressor
  { n: [0, -1, 0], c: -0.24 },
  { n: [0, 1, 0], c: 2.2 } // under the lanterns in the door
];

// A post of the lift stands between the eye and the car when the eye is far enough to that side:
// `side` metres from the car's long axis and `along` metres along it from the car's middle. Then
// the room does not draw that post, nor its carriage and what of its arms shows beside the car.
export const postHides = (car, side, along, post = modelHall.post) => Math.abs(side) > post + 0.04 + (Math.abs(along) * (post - car.width / 2)) / (car.length / 2);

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

// The car's box as the camera sees it from `far` metres: how far it reaches to the left and right
// and down and up of the point the camera looks at (the middle of the box), as tangents. `turn` is
// the side the camera stands on (0 in front of the nose), `rise` its height as an angle.
export function extent(car, turn, rise, far) {
  const cT = Math.cos(turn),
    sT = Math.sin(turn),
    cR = Math.cos(rise),
    sR = Math.sin(rise),
    out = { left: 0, right: 0, down: 0, up: 0 };
  for (const x of [-car.width / 2, car.width / 2])
    for (const y of [-car.height / 2, car.height / 2])
      for (const z of [-car.length / 2, car.length / 2]) {
        const depth = Math.max(0.3, far - (x * sT * cR + y * sR - z * cT * cR)),
          side = (-x * cT - z * sT) / depth,
          high = (-x * sT * sR + y * cR + z * cT * sR) / depth;
        out.left = Math.min(out.left, side);
        out.right = Math.max(out.right, side);
        out.down = Math.min(out.down, high);
        out.up = Math.max(out.up, high);
      }
  return out;
}

// How wide the free part of the screen has to see for that (the tangent of half the upright
// angle of view), with a little air round the car.
export function needs(box, aspect, free) {
  return Math.max((box.right - box.left) / 2 / (0.9 * aspect * free.w), (box.up - box.down) / 2 / (0.8 * free.h));
}

// How far the camera stands back so that the whole car fits into the free part of the screen.
export function fitDistance(car, turn, rise, fov, aspect, free) {
  const t = Math.tan((fov * Math.PI) / 360);
  let near = 1.5,
    far = 16;
  for (let i = 0; i < 24; i++) {
    const mid = (near + far) / 2;
    if (needs(extent(car, turn, rise, mid), aspect, free) > t) near = mid;
    else far = mid;
  }
  return far;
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
  const whole = { at: [0, 0.5, 0], turn: 0.6, rise: 0.1, near: 1, lift: 0 },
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
