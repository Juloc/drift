// The controller mapping of the Sakura pass (pad.js): made-up pads in, the car's numbers, button edges and menu steps out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { B, FEEL, steering, pedal, look, drive, Edges, heading, Repeat, family, seats, rumble, KEYS, MANUAL_ONLY, LAYOUT } from './pad.js';

// a pad of the standard layout: fake({ axes: [x, y, rx, ry], a: 1, r2: 0.5 })
function fake({ axes = [0, 0, 0, 0], ...buttons } = {}) {
  const list = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const [name, v] of Object.entries(buttons)) list[B[name]] = { pressed: v > 0.5, value: v };
  return { index: 0, connected: true, mapping: 'standard', id: 'Made-up pad', axes, buttons: list };
}
const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);

test('pad: the stick is the wanted steering, with a small dead zone and a gentle curve', () => {
  assert.equal(steering(0), 0);
  assert.equal(steering(0.05), 0);
  assert.equal(steering(-FEEL.dead), 0);
  assert.equal(steering(1), 1);
  assert.equal(steering(-1), -1);
  assert.equal(steering(NaN), 0);
  assert.equal(steering(undefined), 0);
  near(steering(0.54), Math.pow(0.5, FEEL.curve));
  near(steering(-0.54), -Math.pow(0.5, FEEL.curve));
  assert.ok(steering(0.54) > 0.3 && steering(0.54) < 0.5, 'half the stick is less than half the lock, but not little');
  let before = 0;
  for (let x = 0; x <= 1.0001; x += 0.01) {
    const s = steering(x);
    assert.ok(s >= before && s <= 1, 'the steering rises with the stick');
    before = s;
  }
  assert.ok(Object.is(steering(-0.01), 0), 'a resting stick gives a plain zero');
});

test('pad: the triggers are analogue pedals, a resting trigger is no pedal', () => {
  assert.equal(pedal(0), 0);
  assert.equal(pedal(0.04), 0);
  assert.equal(pedal(1), 1);
  near(pedal(0.525), 0.5);
  assert.ok(pedal(0.3) < pedal(0.6));
  const d = drive(fake({ r2: 0.525, l2: 1 }));
  near(d.gas, 0.5);
  assert.equal(d.brake, 1);
  assert.equal(d.hand, 0);
});

test('pad: one pad gives steering, pedals, handbrake, clutch and the camera stick', () => {
  const d = drive(fake({ axes: [-1, 0, 0.6, -0.8], a: 1, b: 1 }));
  assert.equal(d.steer, -1);
  assert.equal(d.hand, 1);
  assert.equal(d.clutch, 1);
  near(Math.hypot(d.lookX, d.lookY), 1);
  assert.ok(d.lookX > 0 && d.lookY < 0);
  assert.equal(d.used, true);
  assert.deepEqual(drive(fake()), { steer: 0, gas: 0, brake: 0, hand: 0, clutch: 0, lookX: 0, lookY: 0, used: false });
  assert.deepEqual(drive(null), { steer: 0, gas: 0, brake: 0, hand: 0, clutch: 0, lookX: 0, lookY: 0, used: false });
  assert.deepEqual(drive({}), { steer: 0, gas: 0, brake: 0, hand: 0, clutch: 0, lookX: 0, lookY: 0, used: false }, 'a pad without axes and buttons is no error');
  assert.equal(drive(fake({ axes: [0.05, 0.03, 0.1, 0.1] })).used, false, 'resting sticks are not a use of the pad');
  assert.equal(drive(fake({ back: 1 })).used, true);
  assert.equal(drive({ axes: [0, 0, 0, 0], buttons: [1, 0, 0, 0, 0, 0, 0, 0.7] }).gas > 0.6, true, 'buttons as plain numbers work too');
});

test('pad: the camera stick has a round dead zone', () => {
  assert.deepEqual(look(0.1, 0.1), [0, 0]);
  assert.deepEqual(look(), [0, 0]);
  const [x, y] = look(1, 0);
  assert.equal(x, 1);
  assert.equal(y, 0);
  assert.ok(look(0.5, 0)[0] < 0.5);
});

test('pad: a button fires once per press', () => {
  const e = new Edges();
  assert.deepEqual(e.update(fake()), []);
  assert.deepEqual(e.update(fake({ a: 1 })), ['a']);
  assert.deepEqual(e.update(fake({ a: 1 })), []);
  assert.deepEqual(e.update(fake({ a: 1, start: 1 })), ['start']);
  assert.deepEqual(e.update(fake({ a: 0.2 })), []);
  assert.deepEqual(e.update(fake({ a: 0.9, r2: 0.8 })), ['a', 'r2'], 'a trigger pressed far enough is an edge too');
  assert.deepEqual(e.update(null), []);
  assert.deepEqual(e.update(fake({ a: 1 })), ['a'], 'a pad that came back starts fresh');
});

test('pad: d-pad and left stick point through a menu', () => {
  assert.deepEqual(heading(fake()), { x: 0, y: 0 });
  assert.deepEqual(heading(fake({ down: 1 })), { x: 0, y: 1 });
  assert.deepEqual(heading(fake({ up: 1 })), { x: 0, y: -1 });
  assert.deepEqual(heading(fake({ left: 1 })), { x: -1, y: 0 });
  assert.deepEqual(heading(fake({ axes: [0.2, 0.9, 0, 0] })), { x: 0, y: 1 });
  assert.deepEqual(heading(fake({ axes: [-0.8, 0.3, 0, 0] })), { x: -1, y: 0 });
  assert.deepEqual(heading(fake({ axes: [0.4, 0.4, 0, 0] })), { x: 0, y: 0 }, 'a stick moved a little does not step');
  assert.deepEqual(heading(fake({ axes: [0.9, 0, 0, 0], up: 1 })), { x: 0, y: -1 }, 'the d-pad wins');
  assert.deepEqual(heading(null), { x: 0, y: 0 });
});

test('pad: a held direction steps once, waits, then repeats', () => {
  const r = new Repeat(0.3, 0.1);
  const steps = [];
  for (let i = 0; i < 60; i++) steps.push(r.update(1, 1 / 60)); // one second held
  assert.equal(steps[0], 1, 'the first step is at once');
  assert.ok(steps.slice(1, 17).every((s) => s === 0), 'nothing during the pause');
  const count = steps.filter(Boolean).length;
  assert.ok(count >= 7 && count <= 9, `about eight steps in a second, got ${count}`);
  assert.equal(r.update(0, 1 / 60), 0);
  assert.equal(r.update(-1, 1 / 60), -1, 'the other way steps at once');
  assert.equal(r.update(-1, 5), -1, 'a long frame is one step');
  assert.equal(r.update(-1, 0.01), 0, 'and no burst after it');
});

test('pad: the signs follow the kind of pad', () => {
  assert.equal(family('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), 'ps');
  assert.equal(family('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)'), 'ps');
  assert.equal(family('Xbox 360 Controller (XInput STANDARD GAMEPAD)'), 'xbox');
  assert.equal(family('Some unknown pad'), 'xbox');
  assert.equal(family(), 'xbox');
});

test('pad: who uses which pad, for one player and for two', () => {
  assert.deepEqual(seats([]), [null, null]);
  assert.deepEqual(seats([2]), [2, null]);
  assert.deepEqual(seats([3, 1], false, 3), [3, null], 'one player: the pad used last');
  assert.deepEqual(seats([3, 1], false, 7), [1, null], 'a pad that is gone is not the last one');
  assert.deepEqual(seats([], true), [null, null]);
  assert.deepEqual(seats([2], true), [null, 2], 'one pad: player 1 has the keyboard, player 2 the pad');
  assert.deepEqual(seats([3, 1], true, 3), [1, 3], 'two pads: in their order, whoever was used last');
  assert.deepEqual(seats([0, 1, 2], true), [0, 1]);
});

test('pad: the rumble is gentle while sliding and one push at a hit', () => {
  assert.deepEqual(rumble(null), { weak: 0, strong: 0 });
  assert.deepEqual(rumble({ v: 30, skidding: 0, impact: 0 }), { weak: 0, strong: 0 });
  assert.deepEqual(rumble({ v: 0, skidding: 9, impact: 0 }), { weak: 0, strong: 0 }, 'a standing car does not rumble');
  const slide = rumble({ v: 25, skidding: 9, impact: 0 });
  assert.ok(slide.weak > 0.1 && slide.weak <= 0.3, `gentle: ${slide.weak}`);
  assert.equal(slide.strong, 0);
  assert.ok(rumble({ v: 25, skidding: 99, impact: 0 }).weak <= 0.3);
  const hit = rumble({ v: 25, skidding: 0, impact: 0.81 }, 0);
  assert.ok(hit.strong > 0.3 && hit.strong <= 0.65);
  assert.equal(rumble({ v: 25, skidding: 0, impact: 0.7 }, 0.81).strong, 0, 'a hit that fades is no new hit');
});

test('pad: every button that does something stands in the layout, in both languages', () => {
  const shown = new Set(LAYOUT.flatMap((row) => row.pad));
  for (const name of [...Object.keys(KEYS), 'a', 'b', 'l2', 'r2', 'ls', 'rs', 'dpad']) assert.ok(shown.has(name), `${name} is missing in the layout`);
  for (const row of LAYOUT) {
    assert.ok(row.de.trim() && row.en.trim() && row.keys.length === 2 && row.keys.every((k) => k.trim()), JSON.stringify(row));
    for (const name of row.pad) assert.ok(name in B || ['ls', 'rs', 'dpad'].includes(name), `unknown sign ${name}`);
  }
  for (const name of MANUAL_ONLY) assert.ok(KEYS[name]);
  for (const code of Object.values(KEYS)) assert.match(code, /^(Key[A-Z]|Escape)$/);
});
