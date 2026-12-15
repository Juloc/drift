// The account panel's logic without a page (account.js, upper half): who plays, what a refusal says, and what goes to which door.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TEXT, PROBLEMS, guestName, whoOf, problemOf, problemText, hubProblem, safeAddress, tidyAddress, accountClient } from './account.js';
import { identify } from '../net/net.js';
import { Lobby } from './lobby.js';

const answer = (status, body = {}, json = true) => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: (k) => (k.toLowerCase() === 'content-type' && json ? 'application/json; charset=utf-8' : null) },
  json: async () => body
});
/** Doors that answer from a table (`'POST /api/games/login': [status, body]`; anything else: 401) and keep every request. */
function doors(table = {}) {
  const asked = [];
  const fetch = async (url, init = {}) => {
    asked.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {}, body: init.body });
    const [status, body] = table[`${init.method ?? 'GET'} ${url}`] ?? [401, { error: 'auth.none' }];
    return answer(status, body);
  };
  return { fetch, asked };
}
const SECRET = 'correct horse battery';

test('every text has German and English, and every refusal has words', () => {
  for (const [key, pair] of [...Object.entries(TEXT), ...Object.entries(PROBLEMS)]) {
    assert.equal(pair.length, 2, key);
    assert.ok(pair.every((s) => typeof s === 'string' && s.length > 0), key);
  }
  // the codes the game accounts' door, the name rules and the app's sign-in answer (GameAccountEndpoints, GameAccountService, SignupGuard, NameRules, AccountService)
  for (const code of ['login', 'banned', 'pow', 'signup_limit', 'signup_busy', 'signup_closed', 'name_taken', 'password_wrong', 'too_short', 'too_long', 'invalid', 'reserved', 'not_allowed', 'taken',
    'password.short', 'password.long', 'password.contains_name', 'password.simple', 'password.common', 'auth.failed', 'too_many', 'hub.off', 'hub.unreachable'])
    assert.ok(PROBLEMS[code], code);
});

test('a guest name is shown as the server will read it', () => {
  assert.equal(guestName('  Roter Fuchs  '), 'Roter Fuchs');
  assert.equal(guestName('Mi\nka\u0007'), 'Mika');                      // no line breaks or control characters
  assert.equal(guestName('x'), '');                                       // too short: the server picks a name
  assert.equal(guestName('abcdefghijklmnopqrstuvwxyz'), 'abcdefghijklmnopqrst');
  assert.equal(guestName('abcdefghijklmnopqrs tuv'), 'abcdefghijklmnopqrs');   // cut at 20, no space left at the end
  for (const bad of [null, undefined, 7, {}, []]) assert.equal(guestName(bad), '');
});

test('who plays follows the same order as the socket (net.js identify)', async () => {
  const me = { user: 'mika', roles: ['admin'], viaHub: true }, games = { name: 'Roter Fuchs', mustChange: false }, guest = { name: 'Gast 7' };
  assert.deepEqual(whoOf({ me, games }), { kind: 'person', name: 'mika', viaHub: true, admin: true });
  assert.deepEqual(whoOf({ me: { user: null }, games }), { kind: 'games', name: 'Roter Fuchs', mustChange: false });
  assert.deepEqual(whoOf({ from: 'games.html', me, games }), { kind: 'games', name: 'Roter Fuchs', mustChange: false });
  assert.deepEqual(whoOf({ from: 'guest.html', me, games, guest }), { kind: 'guest', name: 'Gast 7' });
  assert.deepEqual(whoOf({ me: { user: null }, stored: ' Mia ' }), { kind: 'open', name: 'Mia' });
  assert.deepEqual(whoOf(), { kind: 'open', name: '' });
  // the page a player came from names the door: without its session nobody is signed in there, whoever else is
  assert.equal(whoOf({ from: 'games.html', me }).kind, 'open');
  assert.equal(whoOf({ from: 'guest.html', me, games }).kind, 'open');
  // an answer is data: only a short plain name is a name
  for (const bad of [{ user: 7 }, { user: '' }, { user: 'x'.repeat(65) }, { user: { toString: () => 'admin' } }, 'mika', []]) assert.equal(whoOf({ me: bad }).kind, 'open');
  assert.equal(whoOf({ me: { user: null }, games: { name: ['a'] } }).kind, 'open');
  assert.equal(whoOf({ me: { user: 'mika', roles: 'admin' } }).admin, false);
  assert.equal(whoOf({ me: { user: null }, games: { name: 'Fuchs', mustChange: 'yes' } }).mustChange, false);

  // the same doors asked by net.js give the same kind
  for (const open of [['/api/garage', '/api/games/garage'], ['/api/games/garage'], []]) {
    const socket = await identify({ host: 'localhost', fetch: async (url) => answer(open.includes(url) ? 200 : 401) });
    const panel = whoOf({ me: { user: open.includes('/api/garage') ? 'mika' : null }, games: open.includes('/api/games/garage') ? games : null });
    assert.equal(panel.kind, socket.kind);
  }
});

test('a refusal is told by its code, in the words of this file only', () => {
  assert.deepEqual(problemOf(401, { error: 'games.login', message: 'Name or password is wrong.' }), { code: 'login' });
  assert.deepEqual(problemOf(409, { error: 'games.name_taken', fields: { name: 'taken' } }), { code: 'taken', field: 'name' });
  assert.deepEqual(problemOf(400, { error: 'invalid', fields: { password: 'password.short' } }), { code: 'password.short', field: 'password' });
  assert.deepEqual(problemOf(400, { error: 'invalid', fields: { name: 'invalid' } }), { code: 'invalid', field: 'name' });
  assert.deepEqual(problemOf(400, { error: 'invalid', fields: { user: 'required' } }), { code: 'required', field: 'user' });
  assert.deepEqual(problemOf(429, { error: 'too_many', retryAfter: 29.2 }), { code: 'too_many', wait: 30 });
  assert.deepEqual(problemOf(429, { error: 'games.signup_limit', retryAfter: 21600 }), { code: 'signup_limit', wait: 21600 });
  assert.deepEqual(problemOf(429, null), { code: 'too_many' });
  assert.deepEqual(problemOf(401, { error: 'auth.failed' }), { code: 'auth.failed' });
  assert.deepEqual(problemOf(0, null), { code: 'network' });
  // what is unknown, or not an answer at all, is one plain failure; a field's unknown code never becomes text
  for (const odd of [null, 'no', [], { error: 7 }, { error: '<b>x</b>' }, { error: 'invalid' }, { fields: { name: '<img src=x>' } }, { fields: 'name' }, { error: '__proto__' }, { error: 'constructor' }])
    assert.equal(problemOf(500, odd).code, 'failed');

  assert.equal(problemText({ code: 'login' }, true), 'Name oder Passwort stimmt nicht.');
  assert.equal(problemText({ code: 'login' }, false), 'Name or password is wrong.');
  assert.equal(problemText({ code: 'too_many', wait: 30 }, true), 'Zu viele Versuche. Warte 30 Sekunden.');
  assert.equal(problemText({ code: 'too_many', wait: 600 }, false), 'Too many tries. Wait 10 minutes.');
  assert.equal(problemText({ code: 'too_many' }, false), PROBLEMS.too_many[1]);
  for (const odd of [null, {}, { code: 'nope' }, { code: 'toString' }, { code: 7 }]) assert.equal(problemText(odd, false), PROBLEMS.failed[1]);
  // the sign-in of the app's own accounts never says which part was wrong (AUTH-08): one text for all three fields
  assert.match(problemText(problemOf(401, { error: 'auth.failed', message: 'The password is wrong.' }), false), /user name, password and code/);
});

test('a failed central sign-in is one of its fixed codes', () => {
  for (const code of ['hub.off', 'hub.state', 'hub.denied', 'hub.no_access', 'hub.unreachable']) assert.deepEqual(hubProblem(code), { code });
  for (const odd of ['', 'hub.failed', 'login', '<script>', null, 'constructor']) assert.deepEqual(hubProblem(odd), { code: 'hub.failed' });
  assert.ok(PROBLEMS[hubProblem('x').code]);
});

test('the page only goes to an http(s) address, and tidies its own', () => {
  assert.equal(safeAddress('https://hub.example.com/authorize?state=abc'), 'https://hub.example.com/authorize?state=abc');
  assert.equal(safeAddress('http://localhost:8090/authorize'), 'http://localhost:8090/authorize');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/authorize', '//hub.example.com', '', null, undefined, 7, {}, 'https://' + 'a'.repeat(5000)]) assert.equal(safeAddress(bad), null);
  assert.equal(tidyAddress('https://drift.example.com/play/?lang=de&hub_error=hub.denied'), 'https://drift.example.com/play/?lang=de');
  assert.equal(tidyAddress('https://drift.example.com/play/?from=games.html&lang=en'), 'https://drift.example.com/play/?from=games.html&lang=en');
  assert.equal(tidyAddress('https://drift.example.com/play/?from=games.html&lang=en', true), 'https://drift.example.com/play/?lang=en');
});

test('a password goes to its one door, in the body of a request from the app\'s own page, and nowhere else', async () => {
  const cases = [
    ['POST /api/games/login', (c) => c.signIn('Roter Fuchs', SECRET), { name: 'Roter Fuchs', password: SECRET }],
    ['POST /api/auth/login', (c) => c.familySignIn('mika', SECRET, '123456'), { user: 'mika', password: SECRET, code: '123456' }],
    ['POST /api/games/password', (c) => c.newPassword(SECRET, SECRET + '2'), { current: SECRET, next: SECRET + '2' }],
  ];
  for (const [door, call, body] of cases) {
    const d = doors({ [door]: [200, { name: 'x' }] });
    const r = await call(accountClient({ fetch: d.fetch }));
    assert.equal(r.ok, true, door);
    assert.equal(d.asked.length, 1, door);
    const [q] = d.asked;
    assert.equal(`${q.method} ${q.url}`, door);
    assert.equal(q.url.includes(SECRET), false);
    assert.equal(q.headers['X-Base'], '1');                      // the guard's sign of the app's own page (SEC-04)
    assert.equal(q.headers['Content-Type'], 'application/json');
    assert.equal(JSON.stringify(q.headers).includes(SECRET), false);
    assert.deepEqual(JSON.parse(q.body), body);
  }
  // a refusal comes back as a code; the secret is not in what the panel gets
  const d = doors({ 'POST /api/games/login': [401, { error: 'games.login', message: 'Name or password is wrong.' }] });
  const r = await accountClient({ fetch: d.fetch }).signIn('Roter Fuchs', SECRET);
  assert.deepEqual(r, { ok: false, status: 401, code: 'login' });
  // no answer at all: a failure, not an exception
  assert.deepEqual(await accountClient({ fetch: async () => { throw new TypeError('offline'); } }).signIn('a', SECRET), { ok: false, status: 0, code: 'network' });
  // the module keeps nothing: no storage and no cookie of its own, and it never writes a password into an address
  const source = readFileSync(new URL('./account.js', import.meta.url), 'utf8');
  assert.equal(/document\.cookie|sessionStorage|indexedDB/.test(source), false);
  assert.deepEqual([...source.matchAll(/setItem\('([^']+)'/g)].map((m) => m[1]), ['drift.name']);
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML|eval\(|new Function/.test(source), false);   // what a door answers is text, never markup or code
});

test('a new account: the challenge, the puzzle, then the sign-up; a closed sign-up costs no work', async () => {
  const challenge = { challenge: 'id.salt.17.999.SIG', salt: 'salt', difficulty: 17 };
  let solved = null;
  const solve = async (c, name) => { solved = { c, name }; return '4242'; };
  const d = doors({ 'GET /api/games/challenge': [200, { open: true, challenge }], 'POST /api/games/signup': [200, { name: 'Roter Fuchs' }] });
  const r = await accountClient({ fetch: d.fetch, solve }).signUp('Roter Fuchs', SECRET);
  assert.equal(r.ok, true);
  assert.deepEqual(solved, { c: challenge, name: 'Roter Fuchs' });            // the puzzle gets the salt and the name, never the password
  assert.deepEqual(d.asked.map((q) => `${q.method} ${q.url}`), ['GET /api/games/challenge', 'POST /api/games/signup']);
  assert.deepEqual(JSON.parse(d.asked[1].body), { name: 'Roter Fuchs', password: SECRET, challenge: 'id.salt.17.999.SIG', nonce: '4242' });
  assert.equal(d.asked[0].body, undefined);
  assert.equal(d.asked[1].headers['X-Base'], '1');

  const closed = doors({ 'GET /api/games/challenge': [200, { open: false, challenge }] });
  let worked = false;
  const c = accountClient({ fetch: closed.fetch, solve: async () => { worked = true; return '1'; } });
  assert.deepEqual(await c.signUp('Roter Fuchs', SECRET), { ok: false, status: 403, code: 'signup_closed' });
  assert.equal(await c.signUpOpen(), false);
  assert.equal(worked, false);
  assert.equal(closed.asked.some((q) => q.method === 'POST'), false);          // the password never left the page

  const broken = doors({ 'GET /api/games/challenge': [200, { open: true, challenge }] });
  assert.deepEqual(await accountClient({ fetch: broken.fetch, solve: async () => { throw new Error('no worker'); } }).signUp('Roter Fuchs', SECRET), { ok: false, status: 0, code: 'pow' });
  assert.equal(broken.asked.some((q) => q.method === 'POST'), false);

  const taken = doors({ 'GET /api/games/challenge': [200, { open: true, challenge }], 'POST /api/games/signup': [409, { error: 'games.name_taken', fields: { name: 'taken' } }] });
  assert.deepEqual(await accountClient({ fetch: taken.fetch, solve }).signUp('Roter Fuchs', SECRET), { ok: false, status: 409, code: 'taken', field: 'name' });
});

test('who is asked at the doors: the app first, the game accounts only when nobody of the app is signed in', async () => {
  const hub = { name: 'Zentrale' };
  let d = doors({ 'GET /api/auth/me': [200, { user: 'mika', roles: ['member'], viaHub: false, hub: null }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).who(null, 'Mia'), { server: true, hub: '', setup: false, kind: 'person', name: 'mika', viaHub: false, admin: false });
  assert.deepEqual(d.asked.map((q) => q.url), ['/api/auth/me']);

  d = doors({ 'GET /api/auth/me': [200, { user: null, hub }], 'GET /api/games/me': [200, { name: 'Roter Fuchs', mustChange: true }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).who(), { server: true, hub: 'Zentrale', setup: false, kind: 'games', name: 'Roter Fuchs', mustChange: true });

  d = doors({ 'GET /api/auth/me': [200, { user: null, hub: null, setupNeeded: true }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).who(null, 'Mia'), { server: true, hub: '', setup: true, kind: 'open', name: 'Mia' });
  assert.deepEqual(d.asked.map((q) => q.url), ['/api/auth/me', '/api/games/me']);
  assert.ok(d.asked.every((q) => q.method === 'GET' && !('X-Base' in q.headers)));

  d = doors({ 'GET /api/auth/me': [200, { user: 'mika' }], 'GET /api/guest/me': [200, { name: 'Gast 7' }] });
  assert.equal((await accountClient({ fetch: d.fetch }).who('guest.html')).kind, 'guest');

  // no drift server behind the page (a static preview answers a page or 404): nobody, and no forms
  for (const fetch of [async () => answer(404, {}, false), async () => answer(200, {}, false), async () => { throw new TypeError('offline'); }])
    assert.deepEqual(await accountClient({ fetch }).who(null, 'Mia'), { server: false, hub: '', setup: false, kind: 'open', name: 'Mia' });
});

test('signing out asks the door of the kind that is signed in; the central sign-in may name where to go', async () => {
  let d = doors({ 'POST /api/games/logout': [204] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).signOut('games'), { ok: true, to: null });
  assert.deepEqual(d.asked.map((q) => [q.method, q.url, q.headers['X-Base'], q.body]), [['POST', '/api/games/logout', '1', undefined]]);
  d = doors({ 'POST /api/auth/logout': [200, { hubLogoutUrl: 'https://hub.example.com/end?hint=abc' }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).signOut('person'), { ok: true, to: 'https://hub.example.com/end?hint=abc' });
  d = doors({ 'POST /api/auth/logout': [200, { hubLogoutUrl: 'javascript:alert(1)' }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).signOut('person'), { ok: true, to: null });
  d = doors();
  assert.equal((await accountClient({ fetch: d.fetch }).signOut('person')).ok, false);
});

test('the central sign-in begins at the server and leads only to the address it names', async () => {
  let d = doors({ 'POST /api/auth/hub/begin': [200, { url: 'https://hub.example.com/authorize?state=abc' }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).hubBegin(), { ok: true, to: 'https://hub.example.com/authorize?state=abc' });
  assert.deepEqual([d.asked[0].method, d.asked[0].headers['X-Base'], d.asked[0].body], ['POST', '1', undefined]);
  d = doors({ 'POST /api/auth/hub/begin': [200, { url: 'javascript:alert(1)' }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).hubBegin(), { ok: false, status: 200, code: 'hub.failed' });
  d = doors({ 'POST /api/auth/hub/begin': [409, { error: 'hub.off' }] });
  assert.deepEqual(await accountClient({ fetch: d.fetch }).hubBegin(), { ok: false, status: 409, code: 'hub.off' });
  d = doors({ 'POST /api/auth/hub/begin': [502, { error: 'hub.unreachable' }] });
  assert.equal((await accountClient({ fetch: d.fetch }).hubBegin()).code, 'hub.unreachable');
});

test('a new player is the lobby\'s to place: the link joins under the new identity and is not put back', async () => {
  const joined = [];
  const link = { who: null, model: 2, room: null, onMessage: null, join(who, model) { this.who = who; joined.push([who?.socket ?? null, model]); }, close() { joined.push('close'); } };
  const guest = { kind: 'open', socket: 'ws://localhost/api/open/sakura/ws?lang=de&name=', result: null },
    account = { kind: 'games', socket: 'ws://localhost/api/games/play/sakura/ws', result: '/api/games/sakura/result' };
  const lobby = new Lobby({ link, who: async () => guest });
  await lobby.start();
  assert.deepEqual(joined, [[guest.socket, 2]]);
  lobby.playAs(account);                                   // signed in inside the game
  assert.deepEqual(joined.at(-1), [account.socket, 2]);
  assert.equal(link.who.result, '/api/games/sakura/result');   // a result goes where the account keeps it
  lobby.tick(); lobby.tick();
  assert.equal(joined.length, 2);                          // the lobby's own look does not put the old player back
  lobby.playAs(account);
  assert.equal(joined.length, 2);                          // the same player again: no new socket
  lobby.playAs({ ...guest, socket: guest.socket + 'Roter%20Fuchs' });   // signed out, with a guest name
  assert.match(joined.at(-1)[0], /^ws:\/\/localhost\/api\/open\/sakura\/ws\?lang=de&name=Roter(%20|\+)Fuchs$/);
  // a private room was the other player's: the new one starts in the public world
  Object.assign(lobby.state, { mode: 'private', roomId: '0193b2c4-7a10-7e55-9c3d-0a1b2c3d4e5f' });
  lobby.playAs(account);
  assert.equal(lobby.state.mode, 'public');
  assert.equal(link.who.socket, account.socket);
  assert.equal('room' in link.who, false);
  lobby.playAs(null);                                      // no server any more: the link is closed, nobody is joined
  assert.deepEqual(joined.slice(-2), ['close', [null, 2]]);
  lobby.tick();
  assert.equal(link.who, null);
});

test('the driver name: read and kept in the garage of the account, with the rest of it as it was', async () => {
  for (const [kind, url] of [['games', '/api/games/garage'], ['person', '/api/garage']]) {
    const d = doors({ ['GET ' + url]: [200, { car: 1, colour: 17, glow: null, nick: null, name: 'White Fox' }], ['PUT ' + url]: [200, { nick: 'Night Owl', name: 'Night Owl' }] });
    const client = accountClient({ fetch: d.fetch });
    assert.equal((await client.driver(kind)).data.name, 'White Fox');
    assert.equal((await client.saveDriver(kind, 'Night Owl')).data.name, 'Night Owl');
    const put = d.asked.at(-1);
    assert.deepEqual([put.method, put.url, JSON.parse(put.body)], ['PUT', url, { car: 1, colour: 17, glow: null, nick: 'Night Owl' }]);
    assert.equal(put.headers['X-Base'], '1');
  }
  // a refusal names the field's problem, and nothing is written when the garage could not be read
  const bad = doors({ 'GET /api/garage': [200, { car: 1, colour: 1 }], 'PUT /api/garage': [400, { error: 'invalid', fields: { nick: 'not_allowed' } }] });
  assert.deepEqual(await accountClient({ fetch: bad.fetch }).saveDriver('person', 'x'), { ok: false, status: 400, code: 'not_allowed', field: 'nick' });
  const away = doors();
  assert.equal((await accountClient({ fetch: away.fetch }).saveDriver('person', 'x')).ok, false);
  assert.equal(away.asked.length, 1);
});
