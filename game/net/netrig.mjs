// A test rig for contact between people online (netcontact.test.mjs; docs/PLAN-SAKURA.md "Online contact"): two pages of the pass in one
// process, each with the pass's own physics, its own link (net.js, world.js: the real frames) and its own guess of the other, and between
// them a relay like drift's (the newest pose of each, a snapshot 15 times a second) behind a wire with a delay and jitter.
// Not part of the page.
import { dynamics } from '../sim/dynamics.js';
import { curvature, lengthM } from '../sim/road.js';
import { overlap } from '../sim/contact.js';
import { PassLink } from './net.js';
import { netContact } from '../sim/netcontact.js';
import { WorldClient, WELCOME, ROSTER, SNAPSHOT } from './world.js';

const STEP = 1 / 180, FRAME = 1000 / 60, TICK = 1000 / 15;

/** The straightest 110 m of the pass: where the rig's cars meet. */
export const straight = (() => {
  let best = null;
  for (let s = 0; s < lengthM; s += 5) {
    let m = 0;
    for (let k = 0; k < 110; k += 5) m = Math.max(m, Math.abs(curvature(s + k, 6)));
    if (!best || m < best.m) best = { s, m };
  }
  return best.s;
})();

/** How deep two bodies are in one another (m), 0 when they do not touch. */
export function depth(a, b) {
  if (!overlap(a, b, 0)) return 0;
  let lo = 0, hi = 3;
  for (let i = 0; i < 14; i++) { const m = (lo + hi) / 2; if (overlap(a, b, -m)) lo = m; else hi = m; }
  return lo;
}

/** A small random source of its own, so a run is the same every time. */
const dice = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

/**
 * Runs two pages against each other.
 * @param {{delay: number, jitter?: number, seconds?: number, off?: boolean,
 *   cars: Array<{model?: number, s: number, x?: number, speed: number, back?: boolean, lift?: boolean}>, each?: Function}} o
 *   `delay`: one way between a page and the relay (ms); `jitter`: up to so much more per message; `off`: no contact code at all (the pages
 *   as they were before); a car with `back` drives against the road; `lift`: off the throttle after the first touch (default true).
 * @returns what was measured: see `out` below.
 */
export function run(o) {
  const { delay, jitter = 0, seconds = 4, off = false } = o, rnd = dice(o.seed ?? 7);
  let clock = 1000;
  const real = globalThis.performance;
  Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true, writable: true });
  try {
    const queue = [];   // { at, to: 'relay' | page, data }
    const lastAt = new Map();
    const post = (to, from, data) => {
      // one ordered connection each way: a message never overtakes the one before it
      const key = from + '>' + to, at = Math.max(lastAt.get(key) ?? 0, clock + delay + rnd() * jitter);
      lastAt.set(key, at);
      queue.push({ at, to, from, data });
    };
    const newest = [null, null];
    const pages = o.cars.map((spec, id) => {
      const model = spec.model ?? 1;
      const sim = dynamics({ model, assist: true, automatic: true }, [], () => {});
      const net = netContact(sim.body);
      class Wired extends WorldClient {
        connect() {
          this.ws = { readyState: 1, bufferedAmount: 0, send: (data) => post('relay', id, data), close() {} };
          this.onState('open');
        }
      }
      const link = new PassLink({ make: (opt) => new Wired(opt), fetch: async () => null });
      sim.place(sim.driver, straight + spec.s, spec.x ?? 0, spec.speed);
      const d = sim.driver;
      if (spec.back) { d.heading += Math.PI; d.vx = -d.vx; d.vz = -d.vz; }
      link.join({ kind: 'open', socket: 'ws://rig/ws', result: null }, model);
      return { id, spec, model, sim, net, link, d, lane: spec.x ?? 0, dv: { x: 0, z: 0 }, hits: [], touched: false, wasGhost: false };
    });
    // what a relay says first: who you are, and who is here
    for (const p of pages) {
      p.link.client.handle(new Uint8Array([WELCOME, p.id, 0, 0]).buffer);
      const roster = [ROSTER, 2];
      for (const q of pages) roster.push(q.id, q.model, 0, 1, 65 + q.id);
      p.link.client.handle(new Uint8Array(roster).buffer);
    }
    const out = {
      screen: 0,          // the deepest a page ever saw its own car inside the other's (m), both solid
      truth: 0,           // the deepest the two cars really were in one another at the same moment (m), both solid by their own word
      apart: 0,           // how far a page's picture of the other was from where that car really was, at most (m), before the first touch
      jump: 0,            // the largest step of a drawn body in one picture beyond its own driving (m)
      hits: [[], []],     // per page: { t, closing } of every touch with a closing speed
      dv: [null, null],   // per page: the speed the touches took from its own car, along the road (m/s)
      ghost: [[], []],    // per page: [t, on] whenever its own ghost mode changed
      seen: [[], []],     // per page: [t, on] whenever it saw the other as passable
      end: null,          // the cars at the end: speeds, and the gap along the road
      first: null,        // the time of the first touch (s)
    };
    let nextTick = clock + 13, t0 = clock;
    const last = [null, null], sawGhost = [null, null];
    for (let f = 0; f < seconds * 60; f++) {
      clock += FRAME;
      // the wire
      queue.sort((a, b) => a.at - b.at);
      while (queue.length && queue[0].at <= clock) {
        const m = queue.shift();
        if (m.to === 'relay') {
          if (typeof m.data === 'string') post(m.from, 'relay', JSON.stringify({ t: 'room', kind: 'lobby', n: 2, max: 16, race: null }));
          else newest[m.from] = new Uint8Array(m.data);
        } else if (typeof m.data === 'string') pages[m.to].link.client.onJson(JSON.parse(m.data));
        else pages[m.to].link.client.handle(m.data);
      }
      while (nextTick <= clock) {
        for (const p of pages) {
          const other = newest[1 - p.id];
          if (!other) continue;
          const b = new Uint8Array(16), v = new DataView(b.buffer);
          b[0] = SNAPSHOT; b[1] = 1; v.setUint16(2, Math.round(nextTick) & 0xffff, true); b[4] = 1 - p.id;
          b.set(other.subarray(2, 13), 5);
          const data = b.buffer, at = clock;
          clock = nextTick; post(p.id, 'relay', data); clock = at;
        }
        nextTick += TICK;
      }
      // each page's picture
      for (const p of pages) {
        const { d, sim, net, link } = p;
        link.update(d, true, p.model, clock);
        if (!off) net.sync(link.latest(clock), d, link.lead, true);
        for (let k = 0; k < 3; k++) {
          const rel = Math.atan2(Math.sin(d.heading - d.road.yaw - (p.spec.back ? Math.PI : 0)), Math.cos(d.heading - d.road.yaw - (p.spec.back ? Math.PI : 0)));
          const side = p.spec.back ? -1 : 1, lifted = p.touched && p.spec.lift !== false;
          const steer = Math.max(-1, Math.min(1, -(0.25 * side * (d.x - p.lane) + 2 * rel)));
          sim.integrate(d, { steer, gas: !lifted && d.v < p.spec.speed ? 1 : 0, hand: 0, brake: 0, clutch: 0 }, STEP);
          const vx = d.vx, vz = d.vz;
          sim.contacts(off ? [] : net.before(STEP));
          p.dv.x += d.vx - vx; p.dv.z += d.vz - vz;
          if (d.netHit > 0) { p.hits.push({ t: (clock - t0) / 1000, closing: d.netHit }); p.touched = true; out.first ??= (clock - t0) / 1000; }
          if (!off) net.after(d, STEP, true);
        }
        if (!!d.ghost !== p.wasGhost) { p.wasGhost = !!d.ghost; out.ghost[p.id].push([(clock - t0) / 1000, p.wasGhost]); }
      }
      // what is measured, both pages at the same moment
      for (const p of pages) {
        const q = pages[1 - p.id];
        // where the page draws the other: its body (netcontact.js), or without contact code the pass's picture 140 ms behind
        const body = off ? null : p.net.of(q.id), far = off ? p.link.remotes(clock).find((r) => r.id === q.id) : null;
        const shown = body ? { pos: body.pos, heading: body.heading, cfg: body.cfg, ghost: body.ghost }
          : far ? { pos: { x: far.x, y: p.d.pos.y, z: far.z }, heading: far.heading, cfg: q.d.cfg, ghost: false } : null;
        if (!shown) continue;
        if (sawGhost[p.id] !== shown.ghost) { sawGhost[p.id] = shown.ghost; out.seen[p.id].push([(clock - t0) / 1000, shown.ghost]); }
        if (!shown.ghost && !p.d.ghost) out.screen = Math.max(out.screen, depth(p.d, shown));
        if (out.first === null) out.apart = Math.max(out.apart, Math.hypot(shown.pos.x - q.d.pos.x, shown.pos.z - q.d.pos.z));
        const was = last[p.id];
        if (was && body) out.jump = Math.max(out.jump, Math.hypot(body.pos.x - was.x - body.vx * FRAME / 1000, body.pos.z - was.z - body.vz * FRAME / 1000));
        last[p.id] = body ? { x: body.pos.x, z: body.pos.z } : null;
      }
      const [a, b] = pages;
      if (!a.d.ghost && !b.d.ghost) out.truth = Math.max(out.truth, depth(a.d, b.d));
    }
    const along = (p) => { const r = pages[0].d.road; return p.x * r.fx + p.z * r.fz; };
    pages.forEach((p, i) => { out.hits[i] = p.hits; out.dv[i] = along(p.dv); });
    out.end = { v: pages.map((p) => along({ x: p.d.vx, z: p.d.vz })), gap: along(pages[1].d.pos) - along(pages[0].d.pos), mass: pages.map((p) => p.d.cfg.mass), depth: depth(pages[0].d, pages[1].d) };
    return out;
  } finally {
    Object.defineProperty(globalThis, 'performance', { value: real, configurable: true, writable: true });
  }
}
