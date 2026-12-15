import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodePose, decodeEntry, interpolate, POSE } from './world.js';
import { frame } from '../sim/road.js';
import { dynamics } from '../sim/dynamics.js';
import { poseOf, fromWire, identify, PassLink, roomOf, looksOf, LOOKS, raceOf, roomId, START, CARS, TEXT_MAX } from './net.js';
import { cars, garage } from '../sim/cars.js';

/** A car of the pass as dynamics.js keeps it: on the road at `s`, `x` metres off the middle, drifting by `drift` rad. */
function carAt(s, x = 0, speed = 20, drift = 0) {
  const { driver, place } = dynamics({ model: 1, assist: true, automatic: true }, [], () => {});
  place(driver, s, x, speed, drift);
  return driver;
}

/** A socket that opens at once and keeps what was sent. */
class FakeSocket {
  static made = [];
  constructor(url) { this.url = url; this.readyState = 1; this.bufferedAmount = 0; this.sent = []; FakeSocket.made.push(this); queueMicrotask(() => this.onopen?.()); }
  send(data) { this.sent.push(data); }
  close() { this.readyState = 3; this.onclose?.(); }
}
const withSocket = async (fn) => {
  const old = globalThis.WebSocket;
  globalThis.WebSocket = FakeSocket; FakeSocket.made = [];
  try { await fn(); } finally { globalThis.WebSocket = old; }
};
const answer = (status, json = true) => ({ ok: status >= 200 && status < 300, status, headers: { get: () => (json ? 'application/json' : 'text/html') }, json: async () => ({}) });
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };

test('the grid of the pass is where the server puts the spawn place', () => {
  const f = frame(23), n = Math.hypot(f.f.x, f.f.z);   // race.js: s = 23, x = 1.57
  assert.ok(Math.abs(f.p.x - (1.57 * f.f.z) / n - START.x) < 0.05, 'x');
  assert.ok(Math.abs(f.p.z + (1.57 * f.f.x) / n - START.z) < 0.05, 'z');
});

test('a driving car becomes a pose frame: place, heading, speed, slip and steering', () => {
  const car = carAt(400, 1.2, 31, 0.4);
  car.steer = -0.3; car.hand = 1; car.impact = 0;
  const p = poseOf(car, true);
  const frameBytes = encodePose(7, p.s, p.beta, p.flags), v = new DataView(frameBytes);
  assert.equal(frameBytes.byteLength, 13);
  assert.equal(v.getUint8(0), POSE);
  const back = fromWire({ id: 3, ...decodeEntry(v, 2) });
  assert.ok(Math.abs(back.x - car.pos.x) <= 0.026 && Math.abs(back.z - car.pos.z) <= 0.026, 'position within 2.5 cm');
  const turn = Math.atan2(Math.sin(back.heading - car.heading), Math.cos(back.heading - car.heading));
  assert.ok(Math.abs(turn) < 0.001, 'heading');
  assert.ok(Math.abs(back.forward - car.forward) < 0.011 && Math.abs(back.slip - car.slip) < 0.013 && Math.abs(back.steer + 0.3) < 0.005);
  assert.equal(p.flags, 1 | 2);   // handbrake and drifting
  assert.equal(p.moving, true);
});

test('the others draw the car moving the way it really moves', () => {
  // world.js works the velocity out of heading, slip and forward speed: it must be the pass's own vx, vz (the two worlds turn the other way round)
  for (const drift of [0, 0.45, -0.6]) {
    const car = carAt(900, -1, 24, drift), p = poseOf(car, true);
    const e = decodeEntry(new DataView(encodePose(0, p.s, p.beta, p.flags)), 2);
    const a = { ...e, t: 0 }, b = { ...e, t: 100 };
    const later = interpolate([a, b], 200);   // 100 ms past the last snapshot: along the velocity
    assert.ok(Math.abs((later.x - e.x) / 0.1 - car.vx) < 0.5, `vx at drift ${drift}`);
    assert.ok(Math.abs((later.z - e.z) / 0.1 - car.vz) < 0.5, `vz at drift ${drift}`);
  }
});

test('a car that is not being driven is sent standing where it is', () => {
  const car = carAt(23, 1.57, 34, 0.51), p = poseOf(car, false);   // the start picture: a frozen drift
  assert.deepEqual([p.s.vf, p.beta, p.flags, p.moving, p.s.steer], [0, 0, 32, false, 0]);
  assert.ok(Math.abs(p.s.x - car.pos.x) < 1e-9 && Math.abs(p.s.z - car.pos.z) < 1e-9);
});

test('no drift server behind the page: nobody is asked twice and the pass stays alone', async () => {
  const env = { host: 'localhost:8080', storage: memory() };
  assert.equal(await identify({ ...env, fetch: async () => answer(404, false) }), null);            // a plain static server
  assert.equal(await identify({ ...env, fetch: async () => answer(200, false) }), null);            // a server that answers everything with a page
  assert.equal(await identify({ ...env, fetch: async () => { throw new TypeError('offline'); } }), null);
  assert.equal(await identify({ ...env, from: 'guest.html', fetch: async () => answer(401) }), null);   // the guest link ended
  const link = new PassLink({ fetch: async () => { throw new Error('must not be called'); } });
  link.join(null);
  link.update(carAt(23), true, 4, 1000);
  assert.deepEqual(link.remotes(1000), []);
  assert.equal(await link.finish({ laps: 3, seconds: 200, score: 5000, model: 4 }), null);
  assert.equal(link.online, false);
  assert.equal(link.count, 0);
});

test('who is playing decides the socket and whether a result is kept', async () => {
  const asked = [], env = { host: 'drift.example.com', secure: true, storage: memory() };
  const fetch = (status) => async (url) => { asked.push(url); return answer(status); };
  assert.deepEqual(await identify({ ...env, fetch: fetch(200) }), { kind: 'person', socket: 'wss://drift.example.com/api/play/sakura/ws', result: '/api/sakura/result' });
  assert.deepEqual(await identify({ ...env, from: 'games.html', fetch: fetch(200) }), { kind: 'games', socket: 'wss://drift.example.com/api/games/play/sakura/ws', result: '/api/games/sakura/result' });
  const guest = await identify({ ...env, from: 'guest.html', lang: 'en', fetch: fetch(200) });
  assert.deepEqual(guest, { kind: 'guest', socket: 'wss://drift.example.com/api/guest/sakura/ws?lang=en', result: null });
  env.storage.setItem('drift.name', 'Mia & Co');
  const open = await identify({ ...env, fetch: fetch(401) });
  assert.equal(open.kind, 'open');
  assert.equal(open.result, null);   // without an account nothing is kept
  env.storage.setItem('drift.id', '11111111-2222-4333-8444-555555555555');   // what drift's own page keeps for its lobby is not the pass's: no id in the address
  assert.equal((await identify({ ...env, fetch: fetch(401) })).socket, open.socket);
  assert.equal(open.socket, 'wss://drift.example.com/api/open/sakura/ws?lang=de&name=Mia%20%26%20Co');
  // nobody of the app is signed in: the games door is asked before the visitor drives without an account
  assert.deepEqual(asked, ['/api/garage', '/api/games/garage', '/api/guest/me', '/api/garage', '/api/games/garage', '/api/garage', '/api/games/garage']);
});

test('a game account signed in on this device plays as itself on the plain address, after the app\'s own person', async () => {
  const env = { host: 'drift.example.com', secure: true, storage: memory() };
  const doors = (open) => async (url) => answer(open.includes(url) ? 200 : 401);
  const games = { kind: 'games', socket: 'wss://drift.example.com/api/games/play/sakura/ws', result: '/api/games/sakura/result' };
  assert.deepEqual(await identify({ ...env, fetch: doors(['/api/games/garage']) }), games);
  assert.equal((await identify({ ...env, fetch: doors(['/api/garage', '/api/games/garage']) })).kind, 'person');
  assert.equal((await identify({ ...env, fetch: doors([]) })).kind, 'open');
  // a games door that answers a page, or nothing: no account, the visitor drives without one
  assert.equal((await identify({ ...env, fetch: async (url) => (url === '/api/garage' ? answer(401) : answer(200, false)) })).kind, 'open');
  assert.equal((await identify({ ...env, fetch: async (url) => { if (url === '/api/garage') return answer(401); throw new TypeError('offline'); } })).kind, 'open');
  const id = '0193b2c4-7a10-7e55-9c3d-0a1b2c3d4e5f';
  assert.equal((await identify({ ...env, room: id, fetch: doors(['/api/games/garage']) })).socket, `wss://drift.example.com/api/games/play/sakura/ws?room=${id}`);
});

test('a private lobby is in the socket address only for people with an account, and only as an id', async () => {
  const env = { host: 'drift.example.com', secure: true, storage: memory() };
  const fetch = (status) => async () => answer(status);
  const id = '0193B2C4-7A10-7E55-9C3D-0A1B2C3D4E5F', low = id.toLowerCase();
  assert.deepEqual(await identify({ ...env, room: id, fetch: fetch(200) }), { kind: 'person', socket: `wss://drift.example.com/api/play/sakura/ws?room=${low}`, result: '/api/sakura/result', room: low });
  assert.deepEqual(await identify({ ...env, room: id, from: 'games.html', fetch: fetch(200) }),
    { kind: 'games', socket: `wss://drift.example.com/api/games/play/sakura/ws?room=${low}`, result: '/api/games/sakura/result', room: low });
  // the room comes before a guest link's world: one socket is in one world
  assert.equal((await identify({ ...env, room: id, world: 'a'.repeat(32), fetch: fetch(200) })).socket, `wss://drift.example.com/api/play/sakura/ws?room=${low}`);
  // a guest of a link and a visitor without an account have no private lobbies: the room is not sent and the answer does not claim it
  const guest = await identify({ ...env, room: id, from: 'guest.html', fetch: fetch(200) });
  assert.equal(guest.socket, 'wss://drift.example.com/api/guest/sakura/ws?lang=de');
  assert.equal('room' in guest, false);
  const open = await identify({ ...env, room: id, fetch: fetch(401) });
  assert.equal(open.kind, 'open');
  assert.equal(open.socket.includes('room'), false);
  assert.equal('room' in open, false);
  // what is no id never reaches the address: a code, a path, more parameters
  for (const bad of ['K7M2QX', `${low}&world=x`, `../${low}`, `${low} `, '', 7, null, {}]) {
    assert.equal(roomId(bad), null);
    assert.deepEqual(await identify({ ...env, room: bad, fetch: fetch(200) }), { kind: 'person', socket: 'wss://drift.example.com/api/play/sakura/ws', result: '/api/sakura/result' });
  }
});

test('the link keeps its private lobby over a new socket, counts refused tries and knows when the server ended it', async () => {
  const id = '0193b2c4-7a10-7e55-9c3d-0a1b2c3d4e5f';
  await withSocket(async () => {
    const link = new PassLink();
    assert.equal(link.roomId, null);
    link.join({ kind: 'person', socket: `ws://localhost/api/play/sakura/ws?room=${id}`, result: null, room: id }, 3);
    await null;
    const ws = FakeSocket.made[0];
    assert.equal(ws.url, `ws://localhost/api/play/sakura/ws?room=${id}&car=3`);
    assert.equal(link.roomId, id);
    assert.equal(link.refused, 0);
    assert.equal(link.ended, false);
    ws.onmessage({ data: new Uint8Array([0x84, 7]).buffer });   // BYE 7: the room was ended (or the session): the link stays out
    assert.equal(link.ended, true);
    link.update(carAt(23), true, 3, 60000);
    assert.equal(FakeSocket.made.length, 1);
    link.close();
  });
  // a socket the server refuses before it opens (a room that is gone, a full one) is counted; one that opens is not
  const old = globalThis.WebSocket;
  const made = [];
  globalThis.WebSocket = class { constructor() { made.push(this); } close() {} };
  try {
    const link = new PassLink();
    link.join({ kind: 'person', socket: `ws://localhost/api/play/sakura/ws?room=${id}`, result: null, room: id }, 0);
    made[0].onclose();
    assert.equal(link.refused, 1);
    link.close();   // also stops world.js from trying again
    assert.equal(link.refused, 1);
  } finally { globalThis.WebSocket = old; }
});

test('after five tries that never opened the link waits and tries another round by itself, and goes on counting', () => {
  const made = [], timers = [], oldWs = globalThis.WebSocket, oldTimeout = globalThis.setTimeout;
  globalThis.WebSocket = class { constructor() { made.push(this); } close() {} };
  globalThis.setTimeout = (fn) => { timers.push(fn); return 0; };
  try {
    const link = new PassLink();
    link.join({ kind: 'open', socket: 'ws://localhost/api/open/sakura/ws?lang=de', result: null }, 0);
    link.update(carAt(23), false, 0, 1000);
    for (let i = 0; i < 4; i++) { made.at(-1).onclose(); timers.shift()(); }   // world.js tries again with its back-off
    made.at(-1).onclose();                                                     // the fifth: world.js gives up (its Bye 255) and asks for no further try
    assert.equal(made.length, 5);
    assert.equal(timers.length, 0);
    assert.equal(link.refused, 5);
    assert.equal(link.ended, false);
    link.update(carAt(23), false, 0, 20000);                                   // not yet
    assert.equal(made.length, 5);
    link.update(carAt(23), false, 0, 32000);                                   // 30 s later, also while nobody drives: another round
    assert.equal(made.length, 6);
    made.at(-1).onclose();
    assert.equal(link.refused, 6);                                             // still in a row: the menu can tell a door that stays shut
    timers.shift()();
    made.at(-1).onopen();
    assert.equal(link.refused, 0);                                             // one that opens ends the row
    link.close();
  } finally { globalThis.WebSocket = oldWs; globalThis.setTimeout = oldTimeout; }
});

test('the link sends 13-byte poses with the car model in the address, and survives a socket that cannot be made', async () => {
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 7);
    await null;
    const ws = FakeSocket.made[0];
    assert.equal(ws.url, 'ws://localhost/api/play/sakura/ws?car=7');
    const car = carAt(300, 0, 30, 0.3);
    link.update(car, true, 7, 1000);
    link.update(car, true, 7, 1010);   // too soon: world.js keeps the rate (66 ms while moving)
    link.update(car, true, 7, 1070);
    assert.deepEqual(ws.sent.map((f) => f.byteLength), [13, 13]);
    assert.equal(link.online, true);
  });
  const old = globalThis.WebSocket;
  globalThis.WebSocket = class { constructor() { throw new Error('no sockets here'); } };
  try {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 0);
    link.update(carAt(23), true, 0, 1000);
    assert.deepEqual(link.remotes(1000), []);
  } finally { globalThis.WebSocket = old; }
});

test('a restart on the grid asks the relay for the spawn place before the next pose', async () => {
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'open', socket: 'ws://localhost/api/open/sakura/ws?lang=de', result: null }, 2);
    await null;
    const ws = FakeSocket.made[0];
    assert.equal(ws.url, 'ws://localhost/api/open/sakura/ws?lang=de&car=2');
    link.update(carAt(1200, 0, 30), true, 2, 1000);
    link.update(carAt(1150, 0, 9), true, 2, 3000);     // "back to track" far from the grid is no respawn: the relay's movement budget covers it
    assert.deepEqual(ws.sent.map((f) => f.byteLength), [13, 13]);
    link.update(carAt(23, 1.57, 0), false, 2, 5000);   // reset(): back on the grid, a jump of hundreds of metres
    assert.deepEqual(ws.sent.map((f) => f.byteLength), [13, 13, 2, 13]);
    assert.equal(new Uint8Array(ws.sent[2])[0], 2);   // Wire.Respawn
    assert.equal(FakeSocket.made.length, 1);
  });
});

test('a far jump that does not lead to the grid (a bay of the meeting place) joins again, and from there the grid is a respawn', async () => {
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 4);
    await null;
    const grid = carAt(23, 1.57, 0), bay = carAt(23, 1.57, 0);
    bay.pos.x -= 70; bay.pos.z += 20;                  // a bay beside the pass, 73 m from the grid: more than the relay's movement budget
    link.update(grid, false, 4, 1000);                  // the menu: the car stands on the grid
    link.update(bay, false, 4, 2000);                   // the mode put it into the bay
    assert.equal(FakeSocket.made.length, 2, 'a new socket');
    assert.equal(FakeSocket.made[0].readyState, 3, 'the old one is closed');
    assert.deepEqual(FakeSocket.made[0].sent.map((f) => f.byteLength), [13], 'the far pose never went to the old socket');
    await null;
    link.update(bay, false, 4, 2100);
    link.update(bay, true, 4, 4000);
    const ws = FakeSocket.made[1];
    assert.deepEqual(ws.sent.map((f) => f.byteLength), [13, 13], 'the first pose of the new socket is the bay');
    link.update(grid, true, 4, 8000);                   // through the gate: onto the grid of the pass
    assert.deepEqual(ws.sent.map((f) => f.byteLength), [13, 13, 2, 13]);
    assert.equal(FakeSocket.made.length, 2);
    link.close();
  });
});

test('dropped for standing still, the page joins again when somebody drives; another car is a new roster entry', async () => {
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 1);
    await null;
    const car = carAt(500, 0, 20);
    link.update(car, true, 1, 1000);
    FakeSocket.made[0].onmessage({ data: new Uint8Array([0x84, 3]).buffer });   // BYE idle
    link.update(car, false, 1, 20000);
    assert.equal(FakeSocket.made.length, 1, 'not while nobody drives');
    link.update(car, true, 1, 21000);
    assert.equal(FakeSocket.made.length, 2);
    await null;
    link.update(car, true, 5, 22000);   // the garage gave another car
    assert.equal(FakeSocket.made.length, 3);
    assert.equal(FakeSocket.made[2].url, 'ws://localhost/api/play/sakura/ws?car=5');
    FakeSocket.made[2].onmessage({ data: new Uint8Array([0x84, 6]).buffer });   // BYE replaced by another tab: stay out
    link.update(car, true, 5, 90000);
    assert.equal(FakeSocket.made.length, 3);
    link.close();
  });
});

test('remote cars come back in the terms of the pass, with name and model from the roster', async () => {
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 0);
    await null;
    const ws = FakeSocket.made[0], name = new TextEncoder().encode('Teal Otter');
    ws.onmessage({ data: new Uint8Array([0x80, 0, 0, 3]).buffer });
    ws.onmessage({ data: new Uint8Array([0x81, 2, 0, 0, 3, 2, 77, 101, 1, CARS + 5, 9, name.length, ...name]).buffer });   // a car number the pass does not have is clamped
    const car = carAt(700, 0.5, 22, 0.2), p = poseOf(car, true), pose = new Uint8Array(encodePose(0, p.s, p.beta, p.flags));
    for (const stamp of [1000, 1066, 1133, 1200]) {
      const snap = new Uint8Array(16); snap[0] = 0x82; snap[1] = 1; new DataView(snap.buffer).setUint16(2, stamp, true); snap[4] = 1; snap.set(pose.subarray(2), 5);
      ws.onmessage({ data: snap.buffer });
    }
    const [other] = link.remotes(performance.now());
    assert.equal(other.name, 'Teal Otter');
    assert.equal(other.model, CARS - 1);
    assert.ok(Math.hypot(other.x - car.pos.x, other.z - car.pos.z) < 0.1);
    assert.equal(link.count, 2);
  });
});

test('a finished race is posted as laps, milliseconds, score and car, with the header of the page', async () => {
  const calls = [];
  const link = new PassLink({ fetch: async (url, o) => { calls.push([url, o]); return { ok: true, json: async () => ({ ms: 201500 }) }; } });
  link.join({ kind: 'person', socket: null, result: '/api/sakura/result' }, 3);
  assert.deepEqual(await link.finish({ laps: 3, seconds: 201.4996, score: 18234.9, model: 3 }), { ms: 201500 });
  assert.equal(calls[0][0], '/api/sakura/result');
  assert.equal(calls[0][1].headers['X-Base'], '1');
  assert.deepEqual(JSON.parse(calls[0][1].body), { map: 'sakura', laps: 3, ms: 201500, score: 18234, car: 3 });
  const refused = new PassLink({ fetch: async () => ({ ok: false, json: async () => ({}) }) });
  refused.join({ kind: 'person', socket: null, result: '/api/sakura/result' });
  assert.equal(await refused.finish({ laps: 3, seconds: 1, score: 0, model: 0 }), null);
});

test('the room message of the server is kept and handed on; what is no message is dropped', async () => {
  await withSocket(async () => {
    const got = [], link = new PassLink({ onMessage: (m) => got.push(m) });
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 0);
    await null;
    const ws = FakeSocket.made[0], text = (data) => ws.onmessage({ data });
    assert.equal(link.room, null);
    text('{"t":"room","kind":"lobby","n":2,"max":16,"race":null}');
    assert.deepEqual(link.room, { kind: 'lobby', n: 2, max: 16, race: null });
    assert.equal(got.length, 1);
    // not JSON, not an object, no type, a type that is no text, a room that is none: nothing changes and nothing is handed on
    for (const bad of ['not json', '[1,2]', 'null', '7', '{"kind":"lobby"}', '{"t":5}', '{"t":""}', `{"t":"${'x'.repeat(33)}"}`,
      '{"t":"room","kind":"castle","n":2,"max":16}', '{"t":"room","kind":"lobby","n":-1,"max":16}', '{"t":"room","kind":"lobby","n":"3","max":16}', '{"t":"room","kind":"lobby","n":2}']) text(bad);
    assert.deepEqual(link.room, { kind: 'lobby', n: 2, max: 16, race: null });
    assert.equal(got.length, 1);
    text('{"t":"room","kind":"link","n":3,"max":16,"race":{"phase":"invite","laps":3,"ids":[2,5],"ms":4200}}');
    assert.deepEqual(link.room, { kind: 'link', n: 3, max: 16, race: { phase: 'invite', laps: 3, ids: [2, 5], ms: 4200 } });
    text('{"t":"race.busy","n":4}');   // a message of a later slice: handed on as it came
    assert.deepEqual(got.at(-1), { t: 'race.busy', n: 4 });
    assert.equal(got.length, 3);
    assert.equal(roomOf({ t: 'room', kind: 'private', n: 1, max: 4, race: [1] }).race, null);
    link.close();   // the socket is gone: so is the room
    assert.equal(link.room, null);
    ws.onmessage?.({ data: '{"t":"room","kind":"lobby","n":9,"max":16}' });   // a late frame of the closed socket
    assert.equal(link.room, null);
  });
});

test('the page sends JSON only as a small object with a type, and only while connected', async () => {
  const alone = new PassLink();
  assert.equal(alone.send({ t: 'room' }), false);
  await withSocket(async () => {
    const link = new PassLink();
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 0);
    await null;
    const ws = FakeSocket.made[0];
    assert.equal(link.send({ t: 'room' }), true);
    assert.deepEqual(ws.sent, ['{"t":"room"}']);
    assert.equal(link.send({ t: 'note', text: 'x'.repeat(TEXT_MAX) }), false);     // over the server's limit
    assert.equal(link.send({ t: 'note', text: 'ä'.repeat(260) }), false);          // the limit counts bytes, not characters
    assert.equal(link.send({ t: 'note', text: 'x'.repeat(400) }), true);
    for (const bad of [null, 'room', ['room'], {}, { t: 5 }, { t: '' }]) assert.equal(link.send(bad), false);
    const loop = { t: 'loop' }; loop.self = loop;
    assert.equal(link.send(loop), false);
    assert.equal(ws.sent.length, 2);
    link.close();
    assert.equal(link.send({ t: 'room' }), false);
  });
});

test('the page and the server count the same cars: every car of the garage can be driven online and its result is taken', async () => {
  const { readFileSync } = await import('node:fs');
  assert.equal(CARS, cars.length);   // what this page can draw of the others
  const server = readFileSync(new URL('../../src/Drift/Play/PassEndpoint.cs', import.meta.url), 'utf8').match(/public const int Cars = (\d+);/);
  assert.ok(server, 'PassEndpoint.Cars');
  assert.equal(Number(server[1]), garage(true).length);   // the socket's ?car= and the result's car are refused above this number
});

test('the race of a room is read as data, and the page asks for a race with four small messages', async () => {
  assert.deepEqual(raceOf({ phase: 'racing', laps: 1, ids: [0, 3], ms: 81234.6 }), { phase: 'racing', laps: 1, ids: [0, 3], ms: 81235 });
  assert.deepEqual(raceOf({ phase: 'grid', laps: 7, ids: [], ms: -5 }), { phase: 'grid', laps: 3, ids: [], ms: 0 });   // only 1 or 3 laps, never a time before zero
  for (const bad of [null, 'racing', [], {}, { phase: 'party', ids: [] }, { phase: 'invite' }, { phase: 'invite', ids: [1, 'x'] }, { phase: 'invite', ids: [1, 300] }, { phase: 'invite', ids: [0, 1, 2, 3, 4, 5, 6, 7, 8] }])
    assert.equal(raceOf(bad), null);
  const alone = new PassLink();
  assert.equal(alone.race, null);
  assert.equal(alone.startRace(), false);
  await withSocket(async () => {
    const got = [], link = new PassLink({ onMessage: (m) => got.push(m) });
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 0);
    await null;
    const ws = FakeSocket.made[0], text = (data) => ws.onmessage({ data });
    assert.equal(link.startRace(1), true);
    assert.equal(link.startRace('many'), true);
    assert.equal(link.joinRace() && link.declineRace() && link.leaveRace(), true);
    assert.deepEqual(ws.sent, ['{"t":"race.start","laps":1}', '{"t":"race.start","laps":3}', '{"t":"race.join"}', '{"t":"race.decline"}', '{"t":"race.leave"}']);
    // what the server answers is handed on as it came; the room's message says which race is on, and a race that is none is no race
    text('{"t":"room","kind":"lobby","n":3,"max":16,"race":{"phase":"grid","laps":3,"ids":[0,2],"ms":0}}');
    assert.deepEqual(link.race, { phase: 'grid', laps: 3, ids: [0, 2], ms: 0 });
    text('{"t":"grid","slot":1,"x":2.99,"z":-21.42,"h":2.8748,"laps":3,"racers":["A","B"],"ids":[0,2]}');
    text('{"t":"race.refused","code":"race_wait","wait":12}');
    assert.deepEqual(got.slice(1), [{ t: 'grid', slot: 1, x: 2.99, z: -21.42, h: 2.8748, laps: 3, racers: ['A', 'B'], ids: [0, 2] }, { t: 'race.refused', code: 'race_wait', wait: 12 }]);
    text('{"t":"room","kind":"lobby","n":3,"max":16,"race":{"phase":"lunch","ids":[0]}}');
    assert.equal(link.race, null);
    link.close();
    assert.equal(link.race, null);
    assert.equal(link.joinRace(), false);
  });
});

test('the parts of a car go out once after joining and when they change, never in a pose; what the server tells of the others is checked', async () => {
  const { readFileSync } = await import('node:fs');
  const { pack, unpack, packBits } = await import('../view/workshop/look.js');
  assert.equal(LOOKS, 2 ** packBits);
  assert.match(readFileSync(new URL('../../src/Drift/Race/PassHub.cs', import.meta.url), 'utf8'), new RegExp(`const int Looks = 1 << ${packBits};`));
  const full = { kit: { rim: 'mesh', wing: 'gt' }, glow: 'blue' }, n = pack(full);
  assert.deepEqual(unpack(n), full);
  await withSocket(async () => {
    const link = new PassLink(), car = carAt(400), told = () => ws.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.t === 'look');
    link.join({ kind: 'person', socket: 'ws://localhost/api/play/sakura/ws', result: null }, 1);
    await null;
    let ws = FakeSocket.made[0];
    link.look = n;
    link.update(car, true, 1, 1000);
    assert.deepEqual(told(), [], 'not before the server has put the page into its room');
    const room = { t: 'room', kind: 'lobby', n: 1, max: 16, race: null };
    link.receive(room);
    for (let t = 1100; t < 4000; t += 100) link.update(car, true, 1, t);
    assert.deepEqual(told(), [{ t: 'look', v: n }]);
    link.look = 0;
    link.update(car, true, 1, 4100);
    assert.deepEqual(told().at(-1), { t: 'look', v: 0 });
    link.look = n;
    link.update(car, true, 1, 4200);
    assert.equal(told().length, 2, 'at most one a second');
    link.receive({ t: 'looks', of: { 3: n, 4: LOOKS, 5: -1, 6: 'x', 7: 1.5, 300: 1, x: 1 } });
    assert.deepEqual([...link.looks], [[3, n]]);
    link.update(car, true, 2, 6000);   // another car: a new socket, everything is told and heard anew
    assert.equal(link.looks.size, 0);
    await null;
    ws = FakeSocket.made[1];
    link.receive(room);
    link.update(car, true, 2, 6100);
    assert.deepEqual(told(), [{ t: 'look', v: n }]);
    link.close();
  });
  for (const bad of [null, {}, { of: null }, { of: [1] }, { of: 5 }]) assert.equal(looksOf(bad).size, 0);
});
