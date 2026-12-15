// The Sakura pass's link to drift's server (docs/ARCHITECTURE.md section 11): who is playing, the pass's own world on the relay
// (the socket, the frames and the interpolation are drift's game/net/world.js, unchanged), the small JSON messages next to the frames
// (the room this page is in, and the four things a page may ask about the room's race: start, join, decline, leave; what the server
// answers is handed on as it came, the page that shows it is slice 6) and the result of a finished race.
// No DOM and no three.js in here: what the browser has (fetch, storage, the address) is handed in, so it runs in node.
import { WorldClient, BYE_UNREACHABLE } from './world.js';
import { cars } from '../sim/cars.js';
import { angDiff } from '../sim/rng.js';
import { GHOST_FLAG } from '../sim/netcontact.js';

/** How many car models the pass has: the garage's table (cars.js, plain data). The server knows the number of the whole table (PassEndpoint.Cars; net.test.mjs holds the two together). */
export const CARS = cars.length;
/** Where a restart puts the car: the grid of the pass (race.js: s = 23, x = 1.57). The relay accepts a jump back only to here (PassEndpoint.SpawnX, SpawnZ). */
export const START = { x: 6.4, z: -21.99 };
const START_NEAR = 45, JUMP = 30, FAR = 60, RESPAWN_EVERY = 3200, PING_EVERY = 4000, REJOIN_AFTER = 5000, FULL_RETRY = 30000;
const BYE_VIOLATIONS = 2, BYE_IDLE = 3, BYE_SILENT = 4, BYE_FULL = 5, BYE_SESSION = 7;
/** The longest text the server reads, in bytes (PassHub.MaxText); a longer one is not sent at all. */
export const TEXT_MAX = 512;
/** A car's visible parts are one whole number below this (view/workshop/look.js `pack`, 27 bits; PassHub.Looks on the server); 0 is the car as it came. */
export const LOOKS = 2 ** 27;
const LOOK_EVERY = 1000;   // ms between two messages about this car's parts: trying parts on in the workshop is no flood
const ROOM_KINDS = ['lobby', 'private', 'link'];
const RACE_PHASES = ['invite', 'grid', 'racing', 'result'];
const small = (v) => Number.isInteger(v) && v >= 0 && v <= 255;
/** The id of a private lobby as the rooms' endpoints give it (a uuid); null for anything else, so nothing but an id ever reaches the address of the socket. */
export const roomId = (v) => (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null);

/**
 * The race of a room as its message carries it: the phase (`invite`, `grid` with the countdown, `racing`, `result`), the laps (1 or 3), the relay
 * ids of the racers (so their cars can be marked) and a time in ms (left of the invitation or of the result, driven since "go").
 * Null for anything else.
 */
export function raceOf(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || !RACE_PHASES.includes(v.phase) || !Array.isArray(v.ids) || v.ids.length > 8 || !v.ids.every(small)) return null;
  return { phase: v.phase, laps: v.laps === 1 ? 1 : 3, ids: [...v.ids], ms: Number.isFinite(v.ms) && v.ms > 0 ? Math.round(v.ms) : 0 };
}

/** The server's `looks` message: the parts of the cars of this world by roster id. An id or a number that is none is left out, and that car is drawn as it came. */
export function looksOf(m) {
  const out = new Map();
  if (!m?.of || typeof m.of !== 'object' || Array.isArray(m.of)) return out;
  for (const [id, v] of Object.entries(m.of)) if (/^\d{1,3}$/.test(id) && small(+id) && Number.isInteger(v) && v > 0 && v < LOOKS) out.set(+id, v);
  return out;
}

/**
 * The server's `room` message as the page uses it: what kind of room this is, how many are in it, how many fit and the race that is on
 * (`raceOf`; null: none). Null for anything that is not such a message: what the socket brings is data.
 */
export function roomOf(m) {
  if (!m || m.t !== 'room' || !ROOM_KINDS.includes(m.kind) || !small(m.n) || !small(m.max)) return null;
  return { kind: m.kind, n: m.n, max: m.max, race: raceOf(m.race) };
}

/**
 * The wire pose of a car of the pass. The pass's nose points along (sin heading, -cos heading), the wire's along (sin h, cos h):
 * h = pi - heading, and the slip angle keeps its sign driving forwards. A car that is not being driven (the start picture, a pause,
 * the garage) is sent standing where it is, so the relay never sees a speed the car does not move at.
 */
export function poseOf(car, racing) {
  const forward = racing ? car.forward || 0 : 0;
  const slip = racing ? Math.max(-1.4, Math.min(1.4, car.slip || 0)) : 0;
  // a car nobody drives, or one in ghost mode (netcontact.js), says that it can be driven through: a free bit of the flags, the frame is the same
  const flags = !racing ? GHOST_FLAG : (car.hand > 0.5 ? 1 : 0) | (Math.abs(slip) > 0.188 && car.v > 7 ? 2 : 0) | (car.impact > 0 ? 4 : 0) | (car.ghost ? GHOST_FLAG : 0);
  return {
    s: { x: car.pos.x, z: car.pos.z, h: Math.PI - car.heading, vf: forward, steer: racing ? car.steer || 0 : 0 },
    beta: forward < 0 ? -slip : slip,
    flags,
    moving: racing && Math.abs(car.v || 0) > 0.3,
  };
}

/** A sampled remote pose (world.js) in the pass's own terms. */
export function fromWire(p) {
  return { id: p.id, x: p.x, z: p.z, heading: Math.PI - p.h, forward: p.vf, slip: p.vf < 0 ? -p.beta : p.beta, steer: p.steer, flags: p.flags };
}

const isJson = (r) => (r.headers?.get?.('content-type') || '').includes('json');

/**
 * Who is playing, asked the way drift's own start scripts ask (wwwroot/play/boot.js, boot-guest.js, boot-games.js): a guest of a link,
 * a games account, a signed-in person, or somebody without an account (a name and an id kept on the device). The page a player came from
 * (`from`) names the door; without it the signed-in person comes first, then a games account, then the visitor without an account. Returns the socket address
 * of the pass's world and, for people with an account, where the result goes; null when there is no drift server behind the page
 * (a plain static server, a file) or the session is gone: the pass then runs alone.
 * With `room` (the id `POST /api/sakura/rooms/join` answered for a code) a person or a games account gets the socket of that private lobby
 * and the answer says so (`room`); the server checks the session and the room again and refuses a room that is not live. A guest of a link
 * and a visitor without an account have no private lobbies: their answer carries no `room` and their socket is the one they always get.
 * @param {{fetch: Function, from?: string|null, lang?: string, world?: string|null, room?: string|null, host: string, secure?: boolean, storage?: Storage|null}} env
 */
export async function identify(env) {
  const { fetch, from = null, lang = 'de', world = null, host, secure = false, storage = null } = env;
  const base = `${secure ? 'wss' : 'ws'}://${host}`, room = roomId(env.room);
  const ask = async (url) => { try { return await fetch(url, { headers: { Accept: 'application/json' } }); } catch { return null; } };
  const keep = (key, make) => {
    let v = '';
    try { v = storage?.getItem(key) ?? ''; } catch { /* no storage */ }
    if (!v && make) { v = make(); try { storage?.setItem(key, v); } catch { /* not kept */ } }
    return v;
  };
  if (from === 'guest.html') {
    const r = await ask('/api/guest/me');
    return r?.ok && isJson(r) ? { kind: 'guest', socket: `${base}/api/guest/sakura/ws?lang=${lang}`, result: null } : null;
  }
  const games = async () => {
    const r = await ask('/api/games/garage');
    if (!r?.ok || !isJson(r)) return null;
    return { kind: 'games', socket: `${base}/api/games/play/sakura/ws${room ? '?room=' + room : ''}`, result: '/api/games/sakura/result', ...(room && { room }) };
  };
  if (from === 'games.html') return games();
  const r = await ask('/api/garage');
  if (r?.ok && isJson(r)) {
    const key = world && /^[0-9a-f-]{32,36}$/i.test(world) ? '?world=' + world : '';   // a private session of a guest link, as in boot.js
    if (room) return { kind: 'person', socket: `${base}/api/play/sakura/ws?room=${room}`, result: '/api/sakura/result', room };   // a private lobby comes before a link's world
    return { kind: 'person', socket: `${base}/api/play/sakura/ws${key}`, result: '/api/sakura/result' };
  }
  if (r?.status !== 401 || !isJson(r)) return null;   // 404 from a static server, no answer at all: alone
  // nobody of the app is signed in: a game account signed in on this device (in the game's own account panel, account.js, or on the accounts' page) plays as itself
  const account = await games();
  if (account) return account;
  // without an account: the name the visitor gave on drift's page (none: the server picks one) and the paint of the device. No id: on the pass the server makes
  // one for every socket of a visitor without an account and reads none from the address.
  const name = keep('drift.name'), paint = Number(keep('drift.paint') || NaN);
  const colour = Number.isInteger(paint) && paint >= 0 && paint <= 26 ? `&colour=${paint}` : '';
  return { kind: 'open', socket: `${base}/api/open/sakura/ws?lang=${lang}&name=${encodeURIComponent(name)}${colour}`, result: null };
}

/**
 * The link of one page to the pass's world. It starts without anybody (`join` comes when it is known who plays, or never) and every
 * method is safe to call in that state: no socket, no remote cars, no result sent.
 */
export class PassLink {
  /** @param {{fetch?: Function, make?: (o: object) => WorldClient, onMessage?: (m: {t: string}) => void}} [env] `onMessage` gets every JSON message of the server that has a type */
  constructor(env = {}) {
    this.fetch = env.fetch ?? ((...a) => globalThis.fetch(...a));
    this.make = env.make ?? ((o) => new WorldClient(o));
    this.onMessage = env.onMessage ?? (() => {});
    this.room = null;   // the last `room` message of this socket (roomOf), null while not in a room
    this.who = null; this.client = null; this.model = 0;
    this.last = null; this.wantSpawn = false; this.respawnAt = -Infinity;
    this.bye = 0; this.byeAt = 0; this.at = 0;
    this.now = env.now ?? (() => performance.now());
    this.pingAt = -Infinity; this.pinged = null; this.trips = [];   // the way to the server and back, measured with the room question (lead, below)
    this.look = 0; this.lookSent = 0; this.lookAt = -Infinity; this.looks = new Map();   // the visible parts of this page's car and of the others' (by roster id)
    this.refused = 0;   // how often in a row the socket closed without ever opening (a private lobby that is gone or full is refused like that; so are a banned address and no network)
  }
  /** The id of the private lobby this link drives in (what `identify` answered), null in the start lobby or a link's world. */
  get roomId() { return roomId(this.who?.room); }
  /** The server ended this socket for good: the session is over, or the private lobby was ended or ran out. The page asks `identify` again (without the room). */
  get ended() { return this.bye === BYE_SESSION; }
  get online() { return this.client?.connected === true; }
  /** How many are driving in this world (with this page's own car), 0 when alone. */
  get count() { return this.client?.count ?? 0; }

  join(who, model = 0) {
    this.who = who ?? null; this.model = model;
    if (this.who?.socket) this.open();
  }

  /** @param {boolean} [again] the link's own next round after world.js gave up (below): the count of refused tries goes on */
  open(again = false) {
    this.client?.close();
    this.last = null; this.wantSpawn = false; this.bye = 0; this.room = null; this.lookSent = 0; this.looks = new Map();
    if (!again) this.refused = 0;
    let up = false;
    const url = this.who.socket + (this.who.socket.includes('?') ? '&' : '?') + 'car=' + this.model;
    const c = (this.client = this.make({
      url,
      onFix: () => { this.wantSpawn = true; },   // the relay refused a pose: the pass is never pushed around, but a restart may need the grid (below)
      onBye: (reason) => { if (c === this.client) { this.bye = reason; this.byeAt = this.at; } },
      onJson: (m) => { if (c === this.client) this.receive(m); },
      onState: (state) => {
        if (c !== this.client) return;
        if (state === 'open') { up = true; this.refused = 0; return; }
        if (state !== 'closed') return;
        this.room = null;   // a new socket is a new room message
        this.lookSent = 0; this.looks = new Map();   // and tells and hears the cars' parts anew
        if (!up) this.refused++;
        up = false;
      },
    }));
    try { c.connect(); } catch { this.client = null; }   // no WebSocket here, or an address it refuses: alone
  }

  /**
   * A JSON text frame of the server (world.js parsed it). Only an object with a short type is a message; a `room` message that is none
   * is dropped. The rest goes to `onMessage` as it came: whoever shows it treats it as text, never as markup.
   */
  receive(m) {
    if (!m || typeof m !== 'object' || Array.isArray(m) || typeof m.t !== 'string' || !m.t || m.t.length > 32) return;
    if (m.t === 'looks') { this.looks = looksOf(m); return; }
    if (m.t === 'room') {
      const room = roomOf(m);
      if (!room) return;
      const asked = this.pinged !== null, same = JSON.stringify(room) === JSON.stringify(this.room);
      if (asked) {
        this.trips.push(this.now() - this.pinged); this.pinged = null;
        if (this.trips.length > 5) this.trips.shift();
      }
      this.room = room;
      if (asked && same) return;   // the answer to the link's own question, and nothing new in it: nobody is told
    }
    this.onMessage(m);
  }

  /** Sends a small JSON message (an object with a type `t`) to the server. False when it did not go out: alone, not connected, no type, or over the server's size limit. */
  send(message) {
    if (!this.client?.connected || !message || typeof message !== 'object' || typeof message.t !== 'string' || !message.t) return false;
    let text;
    try { text = JSON.stringify(message); } catch { return false; }
    if (new TextEncoder().encode(text).length > TEXT_MAX) return false;
    this.client.sendJson(message);
    return true;
  }

  /** The race that is on in this room (the last `room` message's, `raceOf`), null when none is or the page is alone. */
  get race() { return this.room?.race ?? null; }
  /**
   * The four things a page may ask about its room's race; each is false when it did not go out. The server decides and answers with messages
   * (`onMessage`): `race.wait` to the one who started and `race.invite` to the others, `race.joined`, `race.busy`, and `race.refused` or `back`
   * with a `code` the page has a text for. A start is for 1 or 3 laps; leaving a race that runs means "did not finish".
   */
  startRace(laps = 3) { return this.send({ t: 'race.start', laps: laps === 1 ? 1 : 3 }); }
  joinRace() { return this.send({ t: 'race.join' }); }
  declineRace() { return this.send({ t: 'race.decline' }); }
  leaveRace() { return this.send({ t: 'race.leave' }); }

  /** Call every frame: sends this page's pose when one is due (world.js keeps the rates). `car` is the pass's car state, `model` its index in fleet.js. */
  update(car, racing, model = this.model, now = performance.now()) {
    this.at = now;
    if (!this.client) return;
    if (this.bye) {
      // dropped for standing still, for silence (a hidden tab) or for too many refused poses: back in once somebody drives again; a full world: try later.
      // world.js gave up after five tries that never opened (no network, the server away, a refused door): the pass has no "tap to rejoin", so it tries
      // another round later by itself and `refused` goes on counting. Replaced by another tab or a session that ended: stay out.
      const later = [BYE_FULL, BYE_UNREACHABLE].includes(this.bye) && now - this.byeAt > FULL_RETRY;
      const again = (racing && [BYE_VIOLATIONS, BYE_IDLE, BYE_SILENT].includes(this.bye) && now - this.byeAt > REJOIN_AFTER) || later;
      if (again) { this.model = model; this.open(this.bye === BYE_UNREACHABLE); }
      return;
    }
    if (racing && model !== this.model) { this.model = model; this.open(); return; }   // another car from the garage: the others learn it from a new roster
    if (!this.client.connected) { this.last = null; return; }
    // the car's parts go out once after joining and when they change (a stock car says nothing); the server has put this page into its room when its room message is here
    if (this.room && this.look !== this.lookSent && now - this.lookAt > LOOK_EVERY && this.send({ t: 'look', v: this.look })) { this.lookSent = this.look; this.lookAt = now; }
    const p = poseOf(car, racing), near = Math.hypot(p.s.x - START.x, p.s.z - START.z) < START_NEAR;
    const jump = this.last ? Math.hypot(p.s.x - this.last.x, p.s.z - this.last.z) : 0;
    // The game put the car far away and not on the grid (a bay of the meeting place, meet.js). The relay takes that from nobody: its movement budget is 64 m
    // and a respawn only leads to the grid. So the link joins again: the first pose of a new socket may be anywhere, and the others get this car in a new roster.
    if (jump > FAR && !near) { this.open(); return; }
    if (jump > JUMP) this.wantSpawn = true;
    if (this.wantSpawn && near && now - this.respawnAt > RESPAWN_EVERY) {
      // a restart put the car back on the grid: the relay takes such a jump only as a respawn at its spawn place
      this.client.sendRespawn(); this.respawnAt = now; this.client.lastSend = 0;
    }
    if (near || !this.last) this.wantSpawn = false;
    // With somebody else in the world the link asks what its room is every few seconds: the answer comes at once, so the time to it is the
    // way to the server and back (`lead`). An answer that never comes is forgotten with the next question.
    if (this.client.count > 1 && now - this.pingAt > PING_EVERY) { this.pingAt = now; this.pinged = this.send({ t: 'room' }) ? this.now() : null; }
    const sent = this.client.framesOut;
    this.client.sendPose(p.s, p.beta, p.flags, p.moving, now);
    if (this.client.framesOut !== sent || !this.last) this.last = { x: p.s.x, z: p.s.z };
  }

  /** The other cars as they should be drawn now, in the pass's terms, with the name and the car model the roster gives. */
  remotes(now = performance.now()) {
    if (!this.client?.connected) return [];
    return this.client.sample(now).map((p) => {
      const who = this.client.roster.get(p.id);
      return { ...fromWire(p), name: who?.name ?? '', model: Math.min(CARS - 1, who?.car ?? 0), look: this.looks.get(p.id) ?? 0 };
    });
  }

  /**
   * How old a pose of somebody else is beyond its stamp, in seconds: its way up to the relay, the relay's wait for its next snapshot (half
   * a tick, 33 ms) and the way down. Nobody tells a page the other's way up, so its own way there and back stands for both
   * (the quickest of the last five answers; 60 ms before the first).
   */
  get lead() {
    return (Math.min(600, this.trips.length ? Math.min(...this.trips) : 60) + 33) / 1000;
  }

  /**
   * The newest pose of every other car near enough to get whole poses, for contact (netcontact.js): place, heading, speed over the ground
   * and turn rate in the pass's terms, `age` (s): how long ago the relay sent it, by this page's guess of the relay's clock,
   * and `was`: speed and flags of the pose before it.
   */
  latest(now = performance.now()) {
    const c = this.client;
    if (!c?.connected || c.offset === null) return [];
    const out = [];
    for (const [id, buf] of c.buffers) {
      const b = buf[buf.length - 1], a = buf[buf.length - 2];
      if (b.far || now - (c.lastSeen.get(id) ?? 0) > 1500) continue;   // only a short entry, or silent (a hidden tab): no body
      const hv = b.h + b.beta, sp = b.vf / Math.max(0.3, Math.cos(b.beta));
      const span = a && !a.far ? (b.t - a.t) / 1000 : 0;
      // the turn rate over the last three poses when they are close together (two headings 66 ms apart are a rough measure), else over two
      const o = buf[buf.length - 3], wide = o && !o.far ? (b.t - o.t) / 1000 : 0, from = wide > 0 && wide < 0.3 ? o : a, over = from === o ? wide : span;
      const rate = over > 0 && over < 0.4 ? Math.max(-4, Math.min(4, -angDiff(from.h, b.h) / over)) : 0;
      out.push({
        id, model: Math.min(CARS - 1, c.roster.get(id)?.car ?? 0), x: b.x, z: b.z, heading: Math.PI - b.h,
        vx: Math.sin(hv) * sp, vz: Math.cos(hv) * sp, rate, age: (now + c.offset - b.t) / 1000, flags: b.flags, stamp: b.t,
        // the pose before it, when it is the one a hit would lie behind: what the hit did to that car is the difference
        was: span > 0 && span < 0.4 ? { vx: Math.sin(a.h + a.beta) * (a.vf / Math.max(0.3, Math.cos(a.beta))), vz: Math.cos(a.h + a.beta) * (a.vf / Math.max(0.3, Math.cos(a.beta))), flags: a.flags } : null,
      });
    }
    return out;
  }

  /** A finished race: laps, time and drift score go to the server for people with an account. Resolves to the person's stored result, or null (a guest, alone, refused). */
  async finish({ laps, seconds, score, model }) {
    if (!this.who?.result) return null;
    try {
      const r = await this.fetch(this.who.result, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Base': '1' },
        body: JSON.stringify({ map: 'sakura', laps, ms: Math.round(seconds * 1000), score: Math.floor(score), car: model }),
      });
      return r.ok ? await r.json() : null;
    } catch { return null; }
  }

  close() { this.client?.close(); this.client = null; this.room = null; }
}
