// The Sakura pass's link to drift's server (docs/ARCHITECTURE.md section 11): who is playing, the pass's own world on the relay
// (the socket, the frames and the interpolation are drift's game/net/world.js, unchanged) and the result of a finished race.
// No DOM and no three.js in here: what the browser has (fetch, storage, the address) is handed in, so it runs in node.
import { WorldClient } from '../net/world.js';

/** How many car models the pass has (fleet.js); the server knows the same number (PassEndpoint.Cars). */
export const CARS = 10;
/** Where a restart puts the car: the grid of the pass (race.js: s = 23, x = 1.57). The relay accepts a jump back only to here (PassEndpoint.SpawnX, SpawnZ). */
export const START = { x: 6.4, z: -21.99 };
const START_NEAR = 45, JUMP = 30, RESPAWN_EVERY = 3200, REJOIN_AFTER = 5000, FULL_RETRY = 30000;
const BYE_VIOLATIONS = 2, BYE_IDLE = 3, BYE_SILENT = 4, BYE_FULL = 5;

/**
 * The wire pose of a car of the pass. The pass's nose points along (sin heading, -cos heading), the wire's along (sin h, cos h):
 * h = pi - heading, and the slip angle keeps its sign driving forwards. A car that is not being driven (the start picture, a pause,
 * the garage) is sent standing where it is, so the relay never sees a speed the car does not move at.
 */
export function poseOf(car, racing) {
  const forward = racing ? car.forward || 0 : 0;
  const slip = racing ? Math.max(-1.4, Math.min(1.4, car.slip || 0)) : 0;
  const flags = !racing ? 0 : (car.hand > 0.5 ? 1 : 0) | (Math.abs(slip) > 0.188 && car.v > 7 ? 2 : 0) | (car.impact > 0 ? 4 : 0);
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
 * a games account, a signed-in person, or somebody without an account (a name and an id kept on the device). Returns the socket address
 * of the pass's world and, for people with an account, where the result goes; null when there is no drift server behind the page
 * (a plain static server, a file) or the session is gone: the pass then runs alone.
 * @param {{fetch: Function, from?: string|null, lang?: string, world?: string|null, host: string, secure?: boolean, storage?: Storage|null, uuid?: () => string}} env
 */
export async function identify(env) {
  const { fetch, from = null, lang = 'de', world = null, host, secure = false, storage = null } = env;
  const base = `${secure ? 'wss' : 'ws'}://${host}`;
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
  if (from === 'games.html') {
    const r = await ask('/api/games/garage');
    return r?.ok && isJson(r) ? { kind: 'games', socket: `${base}/api/games/play/sakura/ws`, result: '/api/games/sakura/result' } : null;
  }
  const r = await ask('/api/garage');
  if (r?.ok && isJson(r)) {
    const key = world && /^[0-9a-f-]{32,36}$/i.test(world) ? '?world=' + world : '';   // a private session of a guest link, as in boot.js
    return { kind: 'person', socket: `${base}/api/play/sakura/ws${key}`, result: '/api/sakura/result' };
  }
  if (r?.status !== 401 || !isJson(r)) return null;   // 404 from a static server, no answer at all: alone
  // without an account: the name the visitor gave on drift's page (none: the server picks one), an id made once, the paint of the device
  const name = keep('drift.name'), paint = Number(keep('drift.paint') || NaN);
  let id = keep('drift.id');
  if (!/^[0-9a-f-]{36}$/i.test(id)) { id = (env.uuid ?? (() => globalThis.crypto.randomUUID()))(); try { storage?.setItem('drift.id', id); } catch { /* not kept */ } }
  const colour = Number.isInteger(paint) && paint >= 0 && paint <= 26 ? `&colour=${paint}` : '';
  return { kind: 'open', socket: `${base}/api/open/sakura/ws?lang=${lang}&name=${encodeURIComponent(name)}&id=${id}${colour}`, result: null };
}

/**
 * The link of one page to the pass's world. It starts without anybody (`join` comes when it is known who plays, or never) and every
 * method is safe to call in that state: no socket, no remote cars, no result sent.
 */
export class PassLink {
  /** @param {{fetch?: Function, make?: (o: object) => WorldClient}} [env] */
  constructor(env = {}) {
    this.fetch = env.fetch ?? ((...a) => globalThis.fetch(...a));
    this.make = env.make ?? ((o) => new WorldClient(o));
    this.who = null; this.client = null; this.model = 0;
    this.last = null; this.wantSpawn = false; this.respawnAt = -Infinity;
    this.bye = 0; this.byeAt = 0; this.at = 0;
  }
  get online() { return this.client?.connected === true; }
  /** How many are driving in this world (with this page's own car), 0 when alone. */
  get count() { return this.client?.count ?? 0; }

  join(who, model = 0) {
    this.who = who ?? null; this.model = model;
    if (this.who?.socket) this.open();
  }

  open() {
    this.client?.close();
    this.last = null; this.wantSpawn = false; this.bye = 0;
    const url = this.who.socket + (this.who.socket.includes('?') ? '&' : '?') + 'car=' + this.model;
    const c = (this.client = this.make({
      url,
      onFix: () => { this.wantSpawn = true; },   // the relay refused a pose: the pass is never pushed around, but a restart may need the grid (below)
      onBye: (reason) => { if (c === this.client) { this.bye = reason; this.byeAt = this.at; } },
    }));
    try { c.connect(); } catch { this.client = null; }   // no WebSocket here, or an address it refuses: alone
  }

  /** Call every frame: sends this page's pose when one is due (world.js keeps the rates). `car` is the pass's car state, `model` its index in fleet.js. */
  update(car, racing, model = this.model, now = performance.now()) {
    this.at = now;
    if (!this.client) return;
    if (this.bye) {
      // dropped for standing still, for silence (a hidden tab) or for too many refused poses: back in once somebody drives again; a full world: try later.
      // Replaced by another tab or a session that ended: stay out.
      const again = (racing && [BYE_VIOLATIONS, BYE_IDLE, BYE_SILENT].includes(this.bye) && now - this.byeAt > REJOIN_AFTER) || (this.bye === BYE_FULL && now - this.byeAt > FULL_RETRY);
      if (again) { this.model = model; this.open(); }
      return;
    }
    if (racing && model !== this.model) { this.model = model; this.open(); return; }   // another car from the garage: the others learn it from a new roster
    if (!this.client.connected) { this.last = null; return; }
    const p = poseOf(car, racing), near = Math.hypot(p.s.x - START.x, p.s.z - START.z) < START_NEAR;
    if (this.last && Math.hypot(p.s.x - this.last.x, p.s.z - this.last.z) > JUMP) this.wantSpawn = true;
    if (this.wantSpawn && near && now - this.respawnAt > RESPAWN_EVERY) {
      // a restart put the car back on the grid: the relay takes such a jump only as a respawn at its spawn place
      this.client.sendRespawn(); this.respawnAt = now; this.client.lastSend = 0;
    }
    if (near || !this.last) this.wantSpawn = false;
    const sent = this.client.framesOut;
    this.client.sendPose(p.s, p.beta, p.flags, p.moving, now);
    if (this.client.framesOut !== sent || !this.last) this.last = { x: p.s.x, z: p.s.z };
  }

  /** The other cars as they should be drawn now, in the pass's terms, with the name and the car model the roster gives. */
  remotes(now = performance.now()) {
    if (!this.client?.connected) return [];
    return this.client.sample(now).map((p) => {
      const who = this.client.roster.get(p.id);
      return { ...fromWire(p), name: who?.name ?? '', model: Math.min(CARS - 1, who?.car ?? 0) };
    });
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

  close() { this.client?.close(); this.client = null; }
}
