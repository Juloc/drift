// The meeting place (meet.json through meet-plan.js): where it lies beside the pass, its bays, what is solid and the way out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frame, route } from './road.js';
import { resolveContact } from './contact.js';
import { opponents } from './cars.js';
import { plan, freeBay, inside, leaving, atBoard, placing, solids, parkedBody, collide } from './meet-plan.js';

const file = JSON.parse(readFileSync(new URL('../data/meet.json', import.meta.url), 'utf8')),
  p = plan(file),
  w = placing(file);

/** A car of ordinary size standing in the place, as the contact rule sees one. */
function carAt(x, s, turn = 0, speed = 0) {
  const at = w.at(x, s),
    heading = w.heading(turn);
  return {
    pos: { x: at.x, y: file.level, z: at.z },
    heading,
    cfg: { length: 2.2, half: 0.92, offset: 0, mass: 1200, inertia: 1800 },
    vx: Math.sin(heading) * speed,
    vz: -Math.cos(heading) * speed,
    rate: 0
  };
}
const where = (car) => w.local(car.pos.x, car.pos.z);
/** Lets the car roll on for a while, held by the solid things only. */
function roll(car, seconds, list = solids(p)) {
  let worst = 0;
  for (let t = 0; t < seconds; t += 1 / 180) {
    car.pos.x += car.vx / 180;
    car.pos.z += car.vz / 180;
    worst = Math.max(worst, collide(car, list, resolveContact));
  }
  return worst;
}

test('the place has the direction of the pass at its start line, so the light falls as in the pass\'s picture', () => {
  assert.ok(Math.abs(file.yaw - frame(23).yaw) < 0.001);
});

test('the place and its lane stay clear of the pass and of the land the pass draws beside its road', () => {
  let nearest = Infinity;
  const check = (x, s) => {
    const at = w.at(x, s);
    for (const q of route) nearest = Math.min(nearest, Math.hypot(q.x - at.x, q.z - at.z));
  };
  for (let x = -p.half; x <= p.half; x += 2) for (const s of [file.ground.from, p.north, p.south]) check(x, s);
  for (let s = p.north; s <= p.south; s += 2) for (const x of [-p.half, p.half]) check(x, s);
  assert.ok(nearest > 26, `nearest point of the road is ${nearest.toFixed(1)} m away`);   // the pass's banks end 23 m from the middle of its road
});

test('there are bays for a full lobby beside the parked cars, all inside and none in another', () => {
  const bots = p.bays.filter((b) => b.bot);
  assert.ok(bots.length >= 3 && bots.length <= 5, 'three to five parked cars');
  assert.ok(bots.length <= opponents.length, 'a car of the table for every parked one');
  assert.ok(p.order.length >= 16, `${p.order.length} bays for players`);
  assert.ok(p.order.every((b) => !b.bot));
  for (const a of p.bays) {
    assert.ok(inside(p, a.x, a.s, -2.3), `bay ${a.row} ${a.n} is inside`);
    for (const b of p.bays) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.s - b.s) >= file.bay.wide - 1e-9);
  }
});

test('no bay has a solid thing in it', () => {
  const list = solids(p);
  for (const bay of p.bays) {
    const car = carAt(bay.x, bay.s, bay.turn);
    assert.equal(collide(car, list, resolveContact), 0, `bay ${bay.row} ${bay.n}`);
    const at = where(car);
    assert.ok(Math.abs(at.x - bay.x) < 1e-9 && Math.abs(at.s - bay.s) < 1e-9);
  }
});

test('players get the bays in arrival order, from the middle of the viewpoint row, never one that is taken', () => {
  const first = freeBay(p);
  assert.equal(first.row, 'view');
  assert.equal(first, p.order[0]);
  const parked = p.bays.filter((b) => b.bot);
  assert.equal(freeBay(p, parked), first, 'the parked cars stand in bays of their own');
  const second = freeBay(p, [...parked, first]);
  assert.equal(second, p.order[1]);
  assert.ok(Math.abs(second.n - first.n) === 1, 'the second one stands beside the first');
  // somebody stands a little off the middle of a bay: it still counts as taken
  assert.equal(freeBay(p, [{ x: first.x - 0.5, s: first.s - 1 }]), second);
  const full = freeBay(p, p.bays);
  assert.ok(full && !full.bot, 'a full place still answers a bay');
  const taken = [];
  for (let i = 0; i < 16; i++) taken.push(freeBay(p, taken));
  assert.equal(new Set(taken).size, 16, 'sixteen arrivals, sixteen bays');
});

test('the way out: through the gate and down the lane without touching anything, and only there', () => {
  const mid = (p.gate.from + p.gate.to) / 2,
    car = carAt(mid, p.north + 12, Math.PI, 9);
  let left = false,
    hit = 0;
  const list = solids(p);
  for (let i = 0; i < 180 * 3 && !left; i++) {
    hit = Math.max(hit, roll(car, 1 / 180, list));
    const at = where(car);
    left = leaving(p, at.x, at.s);
  }
  assert.ok(left, 'the car reaches the line where the pass takes over');
  assert.equal(hit, 0);
  assert.ok(where(car).s > file.ground.from + 2.2, 'before the end wall of the lane');
  assert.ok(!leaving(p, mid, p.north + 1), 'not yet in the gate');
  assert.ok(!leaving(p, p.gate.from - 3, p.gate.leave - 1), 'not beside the lane');
});

test('the north edge beside the gate holds a car, and so do the lane\'s sides', () => {
  const car = carAt(-8, p.north + 8, Math.PI, 12);
  assert.ok(roll(car, 3) > 2, 'a hard touch is told');
  assert.ok(where(car).s > p.north + 2.1, `held at s ${where(car).s.toFixed(2)}`);
  const side = carAt((p.gate.from + p.gate.to) / 2, p.north - 5, Math.PI / 2, 8);
  roll(side, 3);
  assert.ok(where(side).x < p.gate.to - 2.1, `held at x ${where(side).x.toFixed(2)}`);
});

test('the lamp post of the drift square, the island and a parked car are solid', () => {
  const post = carAt(file.square.x, file.square.s + 9, Math.PI, 10);
  assert.ok(roll(post, 2) > 2);
  assert.ok(where(post).s > file.square.s + file.square.post + 2.1);
  const island = carAt(file.island.x - 12, file.island.s, Math.PI / 2, 10);
  roll(island, 3);
  assert.ok(where(island).x < file.island.x - file.island.r - 2.1);
  // a parked car: a body made from a standing car of the game
  const bay = p.bays.find((b) => b.bot),
    standing = carAt(bay.x, bay.s, bay.turn),
    mine = carAt(bay.x, bay.s - 12, 0, 10),
    list = [parkedBody(standing)];
  assert.ok(roll(mine, 3, list) > 2);
  assert.ok(where(mine).s < bay.s - 4.3, 'bumper to bumper at the nearest');
  assert.deepEqual(where(standing), where(carAt(bay.x, bay.s, bay.turn)), 'the parked car has not moved');
});

test('a solid thing never moves, however often it is hit', () => {
  const list = solids(p),
    before = JSON.stringify(list.map((b) => [b.pos, b.vx, b.vz, b.rate]));
  for (let i = 0; i < 20; i++) roll(carAt(file.square.x + 0.2, file.square.s + 6, Math.PI, 14), 1, list);
  assert.equal(JSON.stringify(list.map((b) => [b.pos, b.vx, b.vz, b.rate])), before);
});

test('the board is near the gate, and the place knows what is inside it', () => {
  assert.ok(atBoard(p, (p.gate.from + p.gate.to) / 2, p.north + 4));
  assert.ok(!atBoard(p, 0, p.south - 6));
  assert.ok(inside(p, 0, 50) && inside(p, 14, 8) && !inside(p, 0, 8) && !inside(p, 40, 50) && !inside(p, 0, 110));
  // there and back again
  const at = w.at(7, 33),
    back = w.local(at.x, at.z);
  assert.ok(Math.abs(back.x - 7) < 1e-9 && Math.abs(back.s - 33) < 1e-9);
});
