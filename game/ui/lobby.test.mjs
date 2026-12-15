// The choice "public or private" (lobby.js): its pure parts and the Lobby itself with a made-up link and server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TEXT, Lobby, codeOf, codeFromAddress, inviteLink, socketFor, placeOf, roomsPath, makePath, joinPath, roomView, recall, label, errorText } from './lobby.js';

const ID = '0a1b2c3d-0000-4000-8000-00000000000a', ID2 = '0a1b2c3d-0000-4000-8000-00000000000b';

test('lobby: every text is there in German and English', () => {
  for (const [key, pair] of Object.entries(TEXT)) assert.ok(Array.isArray(pair) && pair.length === 2 && pair.every((s) => typeof s === 'string' && s.trim()), key);
  assert.equal(errorText('room_full', 'en'), TEXT.errFull[1]);
  assert.equal(errorText('whatever'), TEXT.errNet[0]);
});

test('lobby: a code is six of the 32 characters, however it was typed, and it is found in the address', () => {
  assert.equal(codeOf('k7qm2p'), 'K7QM2P');
  assert.equal(codeOf(' K7Q-M2P '), 'K7QM2P');
  for (const bad of [null, 7, '', 'K7QM2', 'K7QM2PX', 'K7QM2O', 'K7QM21', 'K7QM2I', 'K7QM20', '<b>K7Q', 'x'.repeat(41)]) assert.equal(codeOf(bad), null, String(bad));
  assert.equal(codeFromAddress({ hash: '#room=k7qm2p', search: '?lang=en' }), 'K7QM2P');
  assert.equal(codeFromAddress({ hash: '', search: '?lang=en&room=K7QM2P' }), 'K7QM2P');
  assert.equal(codeFromAddress({ hash: '#room=nonsense', search: '?room=ABCDEF' }), 'ABCDEF');
  assert.equal(codeFromAddress({ hash: '#room=' + ID, search: '' }), null);
  assert.equal(codeFromAddress({}), null);
});

test('lobby: the link to pass on carries the code in the fragment and nothing of the one who made it', () => {
  assert.equal(inviteLink('https://example.com/play/?from=games.html&world=abc&mode=practice#room=OLDOLD', 'K7QM2P'), 'https://example.com/play/#room=K7QM2P');
  assert.equal(inviteLink('http://localhost:8080/play/', 'K7QM2P', 'en'), 'http://localhost:8080/play/?lang=en#room=K7QM2P');
  assert.equal(codeFromAddress(new URL(inviteLink('https://example.com/play/', 'K7QM2P'))), 'K7QM2P');
});

test('lobby: the socket address of a place and a room', () => {
  const open = 'wss://example.com/api/open/sakura/ws?lang=de&name=Kim';
  assert.equal(socketFor(open), open);
  assert.equal(socketFor(open, { place: 'practice' }), open + '&place=practice');
  assert.equal(socketFor(open + '&place=practice&room=' + ID, { place: 'meet' }), open + '&place=meet');
  assert.equal(socketFor(open, { place: 'room:1' }), open);
  assert.equal(socketFor('ws://localhost/api/play/sakura/ws', { room: ID.toUpperCase(), place: 'pass' }), 'ws://localhost/api/play/sakura/ws?room=' + ID);
  // a room comes before a guest link's world; what is no id is no room
  assert.equal(socketFor('ws://localhost/api/play/sakura/ws?world=' + ID2, { room: ID, place: 'meet' }), `ws://localhost/api/play/sakura/ws?room=${ID}&place=meet`);
  assert.equal(socketFor('ws://localhost/api/play/sakura/ws?world=' + ID2, { room: 'K7QM2P' }), 'ws://localhost/api/play/sakura/ws?world=' + ID2);
  assert.deepEqual(['free', 'practice', 'race', 'garage', null].map(placeOf), ['meet', 'practice', 'pass', 'pass', 'pass']);
  assert.deepEqual(['person', 'games', 'guest', 'open'].map(roomsPath), ['/api/sakura/rooms', '/api/games/sakura/rooms', null, null]);
  assert.deepEqual(['person', 'games', 'guest', 'open'].map(makePath), ['/api/sakura/rooms', '/api/games/sakura/rooms', '/api/open/sakura/rooms', '/api/open/sakura/rooms']);
  assert.deepEqual(['person', 'games', 'guest', 'open'].map(joinPath), ['/api/sakura/rooms/join', '/api/games/sakura/rooms/join', '/api/open/sakura/rooms/join', '/api/open/sakura/rooms/join']);
});

test('lobby: a room message is data, and the button says what is chosen', () => {
  const m = { t: 'room', kind: 'private', n: 2, max: 8, race: null, place: 'meet', names: ['Ada', 'Kim (Gast)'], all: 3, away: [{ name: 'Ben', place: 'practice' }] };
  assert.deepEqual(roomView(m), { kind: 'private', place: 'meet', n: 2, max: 8, names: ['Ada', 'Kim (Gast)'], all: 3, away: [{ name: 'Ben', place: 'practice' }] });
  // an older server: no place, no names
  assert.deepEqual(roomView({ t: 'room', kind: 'lobby', n: 4, max: 16, race: null }), { kind: 'lobby', place: null, n: 4, max: 16, names: [], all: 4, away: [] });
  const odd = roomView({ t: 'room', kind: 'lobby', n: 1, max: 16, place: 'moon', names: ['x'.repeat(90), 7, null, { a: 1 }, ...Array(30).fill('N')], all: 'many', away: [null, 3, { name: 5 }, { name: 'Cem', place: '<i>' }] });
  assert.equal(odd.place, null);
  assert.equal(odd.names[0].length, 40);
  assert.ok(odd.names.length <= 16 && odd.names.every((n) => typeof n === 'string'));
  assert.deepEqual(odd.away, [{ name: 'Cem', place: 'pass' }]);
  assert.equal(odd.all, 1);
  for (const bad of [null, 'room', [], { t: 'race' }, { t: 'room', kind: 'x', n: 1, max: 2 }, { t: 'room', kind: 'lobby', n: -1, max: 2 }, { t: 'room', kind: 'lobby', n: 1 }]) assert.equal(roomView(bad), null);

  assert.equal(label({ mode: 'public', room: null }), 'Öffentlich');
  assert.equal(label({ mode: 'public', room: roomView({ t: 'room', kind: 'lobby', n: 3, max: 16 }) }, 'en'), 'Public · 3');
  assert.equal(label({ mode: 'private', code: 'K7QM2P', room: roomView(m) }), 'Privat · K7QM2P · 3');
  assert.equal(label({ mode: 'private', code: null, room: null }, 'en'), 'Private');
  assert.deepEqual(recall('{"mode":"private","code":"k7qm2p"}'), { mode: 'private', code: 'K7QM2P' });
  assert.deepEqual(recall('{"mode":"private","code":"nope"}'), { mode: 'public', code: null });
  assert.deepEqual(recall('{"mode":"public","code":"K7QM2P"}'), { mode: 'public', code: 'K7QM2P' });
  for (const bad of [null, '', '{', '7', '"private"']) assert.equal(recall(bad).mode, 'public');
});

// ---- the Lobby with a made-up link and server
function rig({ kind = 'person', rooms = [], codes = {}, kept = null, mode = null, limit = false } = {}) {
  const calls = [], store = new Map(kept ? [['sakura.lobby', JSON.stringify(kept)]] : []);
  const link = {
    who: null, model: 3, room: null, ended: false, refused: 0, joins: [], heard: [],
    onMessage(m) { link.heard.push(m); },
    join(who, model) { link.who = who; link.room = null; link.joins.push([who.socket, model]); },
  };
  const answer = (status, json) => ({ ok: status < 300, status, json: async () => json });
  const env = {
    link, mode: () => env.now, now: mode, changes: 0, changed() { env.changes++; },
    storage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    who: async () => (kind ? { kind, socket: `ws://localhost/api/${kind}/sakura/ws`, result: null } : null),
    async fetch(path, o) {
      const body = o.body ? JSON.parse(o.body) : null;
      calls.push([o.method, path, body]);
      assert.equal(o.headers['X-Base'], '1');
      if (path.endsWith('/join')) return codes[body.code] === 'full' ? answer(409, { error: 'room_full' }) : codes[body.code] ? answer(200, { id: codes[body.code], max: 16, n: 1 }) : answer(404, { error: 'room_unknown' });
      if (o.method === 'GET') return answer(200, { rooms });
      return limit ? answer(409, { error: 'room_limit' }) : answer(200, { id: ID2, code: 'NEWNEW', max: 16 });
    },
  };
  return { lobby: new Lobby(env), link, env, calls, store };
}
const said = (link, m) => { link.room = { kind: m.kind, n: m.n, max: m.max, race: null }; link.onMessage({ t: 'room', ...m }); };

test('lobby: public follows the place, and the practice ground is only "there" once the server said so', async () => {
  const { lobby, link, env } = rig();
  await lobby.start();
  assert.deepEqual(link.joins, [['ws://localhost/api/person/sakura/ws', 3]]);
  lobby.tick();
  assert.equal(link.joins.length, 1);                       // nothing to correct
  env.now = 'practice'; lobby.moved();
  assert.equal(link.joins.at(-1)[0], 'ws://localhost/api/person/sakura/ws?place=practice');
  assert.equal(lobby.there('practice'), false);             // the socket is not open yet
  said(link, { kind: 'lobby', n: 2, max: 16, names: ['Ada', 'Ben'] });
  assert.equal(lobby.there('practice'), false);             // an older server names no place: stay apart
  said(link, { kind: 'lobby', n: 2, max: 16, place: 'practice', names: ['Ada', 'Ben'] });
  assert.equal(lobby.there('practice'), true);
  assert.equal(link.heard.length, 2);                       // whoever listened before still hears every message
  assert.equal(label(lobby.state), 'Öffentlich · 2');
  link.room = null; lobby.tick();                           // the socket closed
  assert.equal(lobby.there('practice'), false);
  assert.equal(lobby.state.room, null);
  env.now = 'free'; lobby.moved();
  assert.equal(link.joins.at(-1)[0], 'ws://localhost/api/person/sakura/ws?place=meet');
  env.now = 'garage'; lobby.moved(); env.now = null; lobby.moved();
  assert.equal(link.joins.at(-1)[0], 'ws://localhost/api/person/sakura/ws');
  assert.equal(link.joins.length, 4);                       // garage and menu are both the pass: one move
  // somebody else joined the link elsewhere (remote.js answering late): corrected at the next tick
  link.who = { socket: 'ws://localhost/api/person/sakura/ws?place=practice' };
  lobby.tick();
  assert.equal(link.who.socket, 'ws://localhost/api/person/sakura/ws');
});

test('lobby: private makes a room with an account, keeps its code across the places and comes back to it', async () => {
  const { lobby, link, env, calls, store } = rig({ codes: { NEWNEW: ID2 } });
  await lobby.start();
  assert.equal(await lobby.goPrivate(), true);
  assert.deepEqual(calls.map((c) => c.slice(0, 2)), [['GET', '/api/sakura/rooms'], ['POST', '/api/sakura/rooms']]);
  assert.deepEqual([lobby.state.mode, lobby.state.code, lobby.state.roomId], ['private', 'NEWNEW', ID2]);
  assert.equal(link.who.socket, 'ws://localhost/api/person/sakura/ws?room=' + ID2);
  assert.equal(link.who.room, ID2);
  env.now = 'practice'; lobby.moved();
  assert.equal(link.who.socket, `ws://localhost/api/person/sakura/ws?room=${ID2}&place=practice`);
  assert.equal(lobby.state.code, 'NEWNEW');
  assert.deepEqual(JSON.parse(store.get('sakura.lobby')), { mode: 'private', code: 'NEWNEW' });
  lobby.goPublic();
  assert.equal(link.who.socket, 'ws://localhost/api/person/sakura/ws?place=practice');
  assert.equal(link.who.room, undefined);
  assert.equal(await lobby.goPrivate(), true);              // back into the same room, by its code
  assert.deepEqual(calls.at(-1), ['POST', '/api/sakura/rooms/join', { code: 'NEWNEW' }]);
  assert.equal(lobby.state.roomId, ID2);

  // the next visit: the device kept the choice
  const again = rig({ kept: { mode: 'private', code: 'NEWNEW' }, codes: { NEWNEW: ID2 }, mode: 'free' });
  await again.lobby.start();
  assert.deepEqual(again.link.joins, [[`ws://localhost/api/person/sakura/ws?room=${ID2}&place=meet`, 3]]);
  // a room I already have is taken instead of a new one
  const have = rig({ rooms: [{ id: ID, code: 'MYR22M', max: 16, n: 0 }] });
  await have.lobby.start(); await have.lobby.goPrivate();
  assert.deepEqual([have.lobby.state.code, have.calls.length], ['MYR22M', 1]);
  // no room is free
  const none = rig({ limit: true });
  await none.lobby.start();
  assert.equal(await none.lobby.goPrivate(), false);
  assert.deepEqual([none.lobby.state.error, none.lobby.state.roomId], ['room_limit', null]);
  assert.equal(none.link.who.socket, 'ws://localhost/api/person/sakura/ws');
});

test('lobby: a link or a friend\'s code leads into the room, also without an account; a wrong one says why', async () => {
  const { lobby, link, calls } = rig({ kind: 'open', codes: { K7QM2P: ID, FULLFU: 'full' } });
  await lobby.start('k7qm2p');                               // the page was opened with #room=k7qm2p
  assert.deepEqual(calls, [['POST', '/api/open/sakura/rooms/join', { code: 'K7QM2P' }]]);
  assert.deepEqual(link.joins, [['ws://localhost/api/open/sakura/ws?room=' + ID, 3]]);
  assert.equal(lobby.canMake, false);
  said(link, { kind: 'private', n: 2, max: 16, place: 'pass', names: ['Ada', 'Kim (Gast)'], all: 3, away: [{ name: 'Ben', place: 'meet' }] });
  assert.equal(label(lobby.state), 'Privat · K7QM2P · 3');
  assert.equal(await lobby.enter('FULLFU'), false);
  assert.equal(lobby.state.error, 'room_full');
  assert.equal(await lobby.enter('ZZZZZZ'), false);
  assert.equal(lobby.state.error, 'room_unknown');
  assert.equal(await lobby.enter('no'), false);
  assert.equal(lobby.state.error, 'code');
  assert.equal(lobby.state.roomId, ID);                      // a try that fails leaves the room one is in
  assert.equal(link.joins.length, 1);

  // without an account "private" asks for a code or an own room: nothing is made by itself and the link stays
  const guest = rig({ kind: 'guest' });
  await guest.lobby.start();
  assert.equal(await guest.lobby.goPrivate(), false);
  assert.deepEqual([guest.lobby.state.mode, guest.lobby.state.roomId, guest.calls.length], ['private', null, 0]);
  assert.equal(guest.link.joins.length, 1);
  // ... until they ask for a room of their own
  const own = rig({ kind: 'open' });
  await own.lobby.start(); await own.lobby.goPrivate();
  assert.equal(await own.lobby.makeOwn(), true);
  assert.deepEqual(own.calls.map((c) => c.slice(0, 2)), [['POST', '/api/open/sakura/rooms']]);
  assert.deepEqual([own.lobby.state.mode, own.lobby.state.code, own.lobby.state.roomId], ['private', 'NEWNEW', ID2]);
  const many = rig({ kind: 'open', limit: true });
  await many.lobby.start(); await many.lobby.goPrivate();
  assert.equal(await many.lobby.makeOwn(), false);
  assert.deepEqual([many.lobby.state.error, many.lobby.state.roomId], ['room_limit', null]);
  // a kept room that is gone: public, without a word
  const gone = rig({ kept: { mode: 'private', code: 'ZZZZZZ' } });
  await gone.lobby.start();
  assert.deepEqual([gone.lobby.state.mode, gone.lobby.state.error, gone.link.who.socket], ['public', null, 'ws://localhost/api/person/sakura/ws']);
  // no server: alone, nothing is asked or joined, and the choice does not throw
  const alone = rig({ kind: null });
  await alone.lobby.start('K7QM2P');
  assert.equal(await alone.lobby.goPrivate(), false);
  alone.lobby.goPublic(); alone.lobby.tick(); alone.lobby.moved();
  assert.deepEqual([alone.link.joins.length, alone.calls.length, alone.lobby.there('pass')], [0, 0, false]);
});

test('lobby: a room that ended or refuses the socket sends the player back to the public world with a word', async () => {
  const { lobby, link } = rig({ codes: { K7QM2P: ID } });
  await lobby.start('K7QM2P');
  link.ended = true; lobby.tick();
  assert.deepEqual([lobby.state.mode, lobby.state.error, link.who.socket], ['public', 'ended', 'ws://localhost/api/person/sakura/ws']);

  const full = rig({ codes: { K7QM2P: ID } });
  await full.lobby.start('K7QM2P');
  full.link.refused = 1; full.lobby.tick();
  assert.equal(full.lobby.state.mode, 'private');           // one refused try may be the network
  full.link.refused = 2; full.lobby.tick(); full.lobby.tick();
  await new Promise((r) => setTimeout(r, 5));
  assert.equal(full.lobby.state.mode, 'private');           // the door by code still knows the room: keep trying
  assert.equal(full.calls.length, 2);
  full.link.refused = 0; full.lobby.tick();
  const gone = rig({ codes: { K7QM2P: ID } });
  await gone.lobby.start('K7QM2P');
  delete gone.lobby.env; gone.lobby.env = { ...rig().env, fetch: async () => ({ ok: false, json: async () => ({ error: 'room_full' }) }) };
  gone.link.refused = 2; gone.lobby.tick();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([gone.lobby.state.mode, gone.lobby.state.error], ['public', 'room_full']);
});
