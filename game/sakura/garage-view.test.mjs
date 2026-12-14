// The workshop room's camera in numbers: it stays inside the hall, the car fits the free part of
// the screen, every group of the workshop has a view.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hall, space, modelHall, modelSpace, postHides, reach, lens, freePart, fitDistance, extent, needs, looks, direction, place, ease, easeAngle } from './garage-view.js';

const car = { base: 2.5, track: 1.5, radius: 0.31, length: 4.3, width: 1.8, height: 1.28 };
const inside = (p) => space.every(({ n, c }) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] <= c + 1e-9);

test('the camera never leaves the hall, from any side and any height', () => {
  for (const group of Object.values(looks(car)))
    for (let turn = 0; turn < 6.3; turn += 0.1)
      for (const rise of [-0.04, 0.1, 0.5, 0.95]) {
        const from = place(group.at, hall.bay, group.lift),
          dir = direction(turn, rise, hall.bay.yaw),
          far = reach(from, dir, 30),
          eye = from.map((v, i) => v + dir[i] * far);
        assert.ok(inside(eye), `outside at turn ${turn.toFixed(1)}, rise ${rise}`);
        assert.ok(Math.abs(eye[0]) < hall.half && Math.abs(eye[2]) < hall.deep && eye[1] > 0 && eye[1] < hall.eave);
      }
});

test('the camera gets as far as it wants where there is room', () => {
  assert.equal(reach([0, 1, 0], [1, 0, 0], 3), 3);
  assert.ok(Math.abs(reach([0, 1, 0], [1, 0, 0], 30) - 5.85) < 1e-9);
});

test('the way to the wall changes smoothly while the camera turns', () => {
  const from = place([0, 0.5, 0], hall.bay);
  let last = null;
  for (let turn = 0; turn < 6.3; turn += 0.01) {
    const far = reach(from, direction(turn, 0.15, hall.bay.yaw), 30);
    if (last !== null) assert.ok(Math.abs(far - last) < 0.2, `a jump of ${(far - last).toFixed(2)} m at ${turn.toFixed(2)}`);
    last = far;
  }
});

test('the whole car fits the free part of the screen from every side, the lens opened by 45 % at most', () => {
  const screens = [
    [375 / 812, { bottom: 0.54 }],
    [812 / 375, { left: 0.42 }],
    [16 / 9, { left: 0.3 }],
    [16 / 9, {}]
  ];
  for (const [aspect, cover] of screens) {
    const free = freePart(cover),
      fov = lens(aspect),
      t = Math.tan((fov * Math.PI) / 360);
    for (let turn = 0; turn < 6.3; turn += 0.1) {
      const rise = 0.15,
        want = fitDistance(car, turn, rise, fov, aspect, free),
        far = reach(place([0, 0.5, 0], hall.bay), direction(turn, rise, hall.bay.yaw), want);
      assert.ok(needs(extent(car, turn, rise, want), aspect, free) <= t * 1.001);
      assert.ok(needs(extent(car, turn, rise, far), aspect, free) <= t * 1.45, `too near at turn ${turn.toFixed(1)}, aspect ${aspect.toFixed(2)}: ${far.toFixed(1)} of ${want.toFixed(1)} m`);
    }
    // The first look at the car needs no wider lens: the camera has the room.
    const hero = looks(car).car,
      want = fitDistance(car, hero.turn, hero.rise, fov, aspect, free);
    assert.equal(reach(place(hero.at, hall.bay), direction(hero.turn, hero.rise, hall.bay.yaw), want), want);
  }
});

test('the box of the car is seen as wide as it is', () => {
  const side = extent(car, Math.PI / 2, 0, 10);
  assert.ok(Math.abs(side.right - side.left - car.length / (10 - car.width / 2)) < 1e-9);
  assert.ok(Math.abs(side.left + side.right) < 1e-9);
  // From the front right, the nose is on the right, nearer, and reaches further out than the tail.
  const quarter = extent(car, 0.6, 0.1, 6);
  assert.ok(quarter.right > -quarter.left);
});

test('the lens keeps the picture as wide on an upright phone as on a wide screen', () => {
  assert.equal(Math.round(lens(16 / 9)), 40);
  const upright = lens(375 / 812),
    width = (fov, aspect) => Math.tan((fov * Math.PI) / 360) * aspect;
  assert.ok(upright > 80);
  assert.ok(Math.abs(width(upright, 375 / 812) - width(40, 1.42)) < 1e-9);
});

test('the free part of the screen is what the panel leaves', () => {
  assert.deepEqual(freePart(), { x: 0.5, y: 0.5, w: 1, h: 1 });
  const phone = freePart({ bottom: 0.5 });
  assert.equal(phone.y, 0.25);
  assert.equal(phone.h, 0.5);
  const wide = freePart({ left: 0.4 });
  assert.ok(Math.abs(wide.x - 0.7) < 1e-9 && Math.abs(wide.w - 0.6) < 1e-9);
});

test('every group of the workshop has a view, and an unknown one falls back on the car', () => {
  const views = looks(car);
  for (const id of ['engine', 'boost', 'exhaust', 'drivetrain', 'suspension', 'steering', 'brakes', 'tyres', 'wheels', 'weight', 'body', 'car']) {
    const v = views[id];
    assert.ok(v, id);
    assert.ok(v.near > 0.3 && v.near <= 1 && v.lift >= 0 && v.lift < 1);
  }
  // The engine is looked at from the front, the exhaust from behind, a wheel from its side.
  assert.ok(Math.cos(views.engine.turn) > 0.7 && views.engine.at[2] < 0);
  assert.ok(Math.cos(views.exhaust.turn) < -0.7 && views.exhaust.at[2] > 0);
  assert.ok(Math.sin(views.wheels.turn) > 0.8 && views.wheels.at[0] > 0);
});

test('the car stands nose into the room, its tail to the door', () => {
  const nose = place([0, 0, -2], hall.bay),
    tail = place([0, 0, 2], hall.bay);
  assert.ok(nose[2] > hall.bay.z + 1.5 && tail[2] < hall.bay.z - 1.5);
  assert.ok(tail[0] > hall.door.from && tail[0] < hall.door.to);
  // Seen from in front of the nose, the camera stands on the back wall's side.
  assert.ok(direction(0, 0, hall.bay.yaw)[2] > 0.85);
});

test('easing arrives, at any frame rate, and takes the short way round', () => {
  let a = 0,
    b = 0;
  for (let i = 0; i < 60; i++) a = ease(a, 1, 4, 1 / 60);
  for (let i = 0; i < 30; i++) b = ease(b, 1, 4, 1 / 30);
  assert.ok(Math.abs(a - b) < 1e-9 && a > 0.98);
  assert.ok(easeAngle(3.1, -3.1, 5, 0.1) > 3.1);
});

test('in the hall of the model the camera stays in its lane, inside or out through the door', () => {
  const within = (p) => modelSpace.every(({ n, c }) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] <= c + 1e-9),
    { at, deep, door, bay, out } = modelHall,
    look = modelHall.looks.car;
  assert.ok(within(place([0, 0.5, 0], bay)), 'the car itself stands in the space');
  for (const group of Object.values(looks(car)))
    for (let turn = 0; turn < 6.3; turn += 0.1)
      for (const rise of [-0.04, 0.1, 0.5, 0.95]) {
        const from = place(group.at, bay, group.lift),
          dir = direction(turn, rise, bay.yaw),
          eye = from.map((v, i) => v + dir[i] * reach(from, dir, 30, modelSpace));
        assert.ok(within(eye), `outside at turn ${turn.toFixed(1)}, rise ${rise}`);
        // Between the door's posts all the way, under its top, and not behind the show wall.
        assert.ok(eye[0] > door.from + 0.2 && eye[0] < door.to - 0.2 && eye[1] > 0 && eye[1] < door.top - 1);
        assert.ok(eye[2] < at[2] + deep - 0.5 && eye[2] >= -out - 1e-9);
      }
  // The first look has room for the whole car without a wide lens.
  const from = place([0, 0.5, 0], bay),
    far = reach(from, direction(look.turn, look.rise, bay.yaw), 30, modelSpace);
  assert.ok(far > 6, `only ${far.toFixed(2)} m`);
  assert.ok(from[2] - far * Math.cos(look.turn) < -hall.deep, 'it stands out in the yard');
  // The door of the model stands inside the room's own door, so the yard behind it is the same.
  assert.ok(door.from >= hall.door.from - 0.5 && door.to <= hall.door.to);
});

test('a post of the lift is left out only when it would stand in front of the car', () => {
  assert.equal(postHides(car, 0, 6), false); // straight in front
  assert.equal(postHides(car, 2.45, 5.5), false); // the first look: the post stands beside the car
  assert.equal(postHides(car, 2.5, 0), true); // from the side
  assert.equal(postHides(car, -2.5, 1.5), true);
  assert.equal(postHides(car, 1.2, 0.5), false); // between the posts
});
