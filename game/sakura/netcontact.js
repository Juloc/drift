// Contact between people online (docs/PLAN-SAKURA.md "Online contact"). Every page is the only authority over its own car and no server
// computes physics, so a page meets the others as bodies it guesses:
// - Each near car of another person is a body here: where its newest pose says it is NOW (the pose's age plus the way over the wire, driven
//   on along its speed and turn), not where the picture 140 ms behind would put it.
// - The page's own car and that body meet by the pass's own contact rule (contact.js) with both weights. The own car keeps its share; the
//   body's share is this page's guess of what the other page does to its car at the same moment, by the same rule against its guess of us.
//   So nobody is pushed twice and nobody is a wall.
// - After a real hit the body drives on by what the hit gave it until the other page's own answer can have arrived (`hold`); then it
//   follows the wire again, softly, never in a jump.
// - A car that is passable (ghost: hit hard, standing or across in the road, the wrong way, not driving, or just arrived inside another)
//   meets nobody. The page says so about its own car in a free bit of the pose's flags; nothing else of the frame changes.
// No DOM, no three.js: the rig in netcontact.test.mjs drives two pages of it against each other with a delay.
import { overlap } from './contact.js';

/** The bit of the pose's flags that says "this car can be driven through for now". The relay passes flags on as they come. */
export const GHOST_FLAG = 32;
const IMPACT_FLAG = 4, REACH = 2, CATCH_UP = 15;
/** The furthest a pose is driven on (s), how fast a body follows the wire (s), how near a car must be to become a body (m), a jump that is no driving (m). */
export const AHEAD = 0.7, FOLLOW = 0.1, NEAR = 60, JUMP = 8;
/** Closing speed (m/s) from which a hit lets the body drive on alone, and from which it is an accident. */
export const HIT = 1, HARD = 8;
/** Ghost times (s): after an accident; standing, across and the wrong way until the rule holds; how long it stays after the cause is gone. */
export const AFTER_HIT = 3, STILL = 2.5, ACROSS = 0.8, WRONG = 1.2, LINGER = 1.5;

const { sin, cos, abs, min, max, exp, hypot } = Math;
const clamp = (v, a, b) => max(a, min(b, v));
const turn = (a) => Math.atan2(sin(a), cos(a));

/**
 * A pose driven on for `t` seconds: the nose turns on at its rate, and the car goes on along its speed, which turns with the car, but
 * never faster than its tyres could bend its way (10 m/s2 across). A wild turn rate (the first moment of a slide, a hit) so turns the
 * picture of the car, and does not send it sideways at speed.
 */
export function ahead(n, t) {
  const bend = 10 / max(5, hypot(n.vx, n.vz)), a = clamp(n.rate, -bend, bend) * t;
  const c = cos(a / 2), s = sin(a / 2), c2 = cos(a), s2 = sin(a);
  return {
    x: n.x + (n.vx * c - n.vz * s) * t, z: n.z + (n.vz * c + n.vx * s) * t, heading: n.heading + clamp(n.rate * t, -0.6, 0.6),
    vx: n.vx * c2 - n.vz * s2, vz: n.vz * c2 + n.vx * s2, rate: n.rate,
  };
}

/** The rules of the own car's ghost mode as plain numbers in, state out (`g.on`). `i`: { hit, v, along, cross, road, overlap }. */
export function ghostStep(g, i, dt) {
  if (i.hit >= HARD) g.left = max(g.left, AFTER_HIT);
  g.still = i.road && i.v < 1.5 ? g.still + dt : 0;
  g.across = i.road && i.v < 4 && i.cross > 0.64 ? g.across + dt : 0;
  g.wrong = i.road && i.along < -4 ? g.wrong + dt : 0;
  if (g.still > STILL || g.across > ACROSS || g.wrong > WRONG) g.left = max(g.left, LINGER);
  g.left = max(0, g.left - dt);
  g.on = g.left > 0 || (g.on && i.overlap);   // never solid again inside somebody
  return g;
}
export const newGhost = () => ({ on: false, left: 0, still: 0, across: 0, wrong: 0 });

/**
 * The others as bodies, and the own car's ghost mode. `body(model)` gives a model's size and weight (dynamics.js).
 * A frame: `sync` once (what the wire knows now), then for every physics step `before` (the bodies move), the contact loop of
 * dynamics.js with `bodies`, and `after` (the own car's ghost rule).
 */
export function netContact(body) {
  const all = new Map(), bodies = [], ghost = newGhost();
  let lead = 0.09;
  const aim = (p) => ahead(p.net, min(max(0, p.age) + lead, AHEAD));
  const put = (p, t) => { p.pos.x = t.x; p.pos.z = t.z; p.heading = t.heading; p.vx = t.vx; p.vz = t.vz; p.rate = t.rate; p.kx = p.kz = p.kr = 0; p.hold = 0; p.clear = false; };
  return {
    bodies, ghost,
    get lead() { return lead; },
    /**
     * @param {Array} states the newest pose of every other car with its age (PassLink.latest)
     * @param car this page's car @param {number} leadSeconds the way of a pose over the wire @param {boolean} driving false: a pause, a menu
     */
    sync(states, car, leadSeconds, driving = true) {
      lead = clamp(leadSeconds, 0.03, 0.6);
      if (!driving) ghost.left = max(ghost.left, 1);   // a car nobody drives is no obstacle, and it comes back solid only when it is clear
      car.ghost = ghost.on || !driving;
      const seen = new Set();
      for (const s of states) {
        if (hypot(s.x - car.pos.x, s.z - car.pos.z) > NEAR) continue;
        seen.add(s.id);
        let p = all.get(s.id);
        if (p && p.model !== s.model) p = null;
        const fresh = !p;
        if (!p) {
          p = { id: s.id, model: s.model, cfg: body(s.model), pos: { x: 0, y: car.pos.y, z: 0 }, level: false, cool: 0, since: 9, edge: 0, mirror: null };
          p.touched = (closing) => {
            if (closing > HIT) p.since = 0;
            if (p.hold > 0) return;
            // a real hit: the other page feels it when its picture of us touches, which can be a little later, and its answer needs the
            // way back: twice the lead. The answer itself ends the wait earlier (the impact flag, sync).
            if (closing > HIT && p.cool <= 0) { p.hold = clamp(2 * lead + 0.1, 0.2, 1.4); p.cool = p.hold + 0.4; return; }
            const t = aim(p);   // a soft touch: the body keeps what it was given for a moment instead of being a wall
            p.kx = p.vx - t.vx; p.kz = p.vz - t.vz; p.kr = p.rate - t.rate;
          };
          all.set(s.id, p);
        }
        p.net = s; p.age = s.age;
        if (!p.level) p.pos.y = car.pos.y;
        const t = aim(p);
        if (fresh || (p.hold <= 0 && hypot(t.x - p.pos.x, t.z - p.pos.z) > JUMP)) put(p, t);   // new here, or put somewhere else: no driving, no push
        // The other car says it was just hit (the impact flag, new in this pose).
        if (s.was && s.stamp !== p.edge && s.flags & IMPACT_FLAG && !(s.was.flags & IMPACT_FLAG)) {
          p.edge = s.stamp;
          if (p.hold > 0) p.hold = min(p.hold, 0.03);   // its answer to the hit this page felt: the wire is right again
          else if (p.since > 2 * lead + 0.4 && !car.ghost && p.clear && overlap(car, p, REACH)) {
            // A hit this page did not feel: on the other page our picture touched that car, here its picture has not touched us (the
            // two pictures are never the same). It was our hit all the same, so the own car takes its side of it: what that car won
            // along the line between the two, by the weights. The same hit is then not felt a second time.
            const dx = p.pos.x - car.pos.x, dz = p.pos.z - car.pos.z, far = hypot(dx, dz) || 1;
            const won = ((s.vx - s.was.vx) * dx + (s.vz - s.was.vz) * dz) / far;
            if (won > 0.3) {
              const share = min(won, 30) * p.cfg.mass / car.cfg.mass;
              p.mirror = { car, x: (-dx / far) * share, z: (-dz / far) * share, closing: (won * (p.cfg.mass + car.cfg.mass)) / car.cfg.mass };
              p.since = 0; p.cool = 2 * lead + 0.4;
            }
          }
        }
        if (s.flags & GHOST_FLAG) p.clear = false;
        else if (!p.clear && !overlap(car, p, 0.25)) p.clear = true;
        p.ghost = !p.clear;
      }
      for (const id of [...all.keys()]) if (!seen.has(id)) all.delete(id);
      bodies.length = 0;
      bodies.push(...all.values());
    },
    /** One physics step of the bodies; returns them for the contact loop. */
    before(dt) {
      for (const p of bodies) {
        p.age += dt;
        p.since += dt;
        p.cool = max(0, p.cool - dt);
        if (p.hold > 0) {
          // just hit: on by what the hit gave it, until the other page's answer is here
          p.pos.x += p.vx * dt; p.pos.z += p.vz * dt; p.heading += p.rate * dt;
          p.rate *= exp(-3 * dt);
          if ((p.hold -= dt) <= 0) p.kx = p.kz = p.kr = 0;
          continue;
        }
        const t = aim(p), w = 1 - exp(-dt / FOLLOW), fade = exp(-dt / 0.25);
        p.kx *= fade; p.kz *= fade; p.kr *= fade;
        p.vx = t.vx + p.kx; p.vz = t.vz + p.kz; p.rate = t.rate + p.kr;
        p.pos.x += p.vx * dt; p.pos.z += p.vz * dt; p.heading += p.rate * dt;
        // towards the wire, never faster than a car could: a correction is a slide, not a jump
        const ex = t.x - p.pos.x, ez = t.z - p.pos.z, e = hypot(ex, ez), go = e > 0 ? min(w, (CATCH_UP * dt) / e) : 0;
        p.pos.x += ex * go; p.pos.z += ez * go; p.heading += turn(t.heading - p.heading) * w;
      }
      return bodies;
    },
    /** After the contact loop: the own car's ghost rule. `road`: the car is on the pass's road (a place beside it has no lane to stand across). */
    after(car, dt, road = true) {
      const t = car.road, hit = car.netHit || 0;
      car.netHit = 0;
      const inside = ghost.on && ghost.left <= dt && bodies.some((p) => overlap(car, p, 0.2));
      ghostStep(ghost, {
        hit, v: car.v, road: road && !!t && abs(car.x) < 7.5, overlap: inside,
        along: t ? car.vx * t.fx + car.vz * t.fz : 0, cross: t ? abs(sin(car.heading - t.yaw)) : 0,
      }, dt);
      car.ghost = ghost.on;
    },
    /** The body of the car with this number, or undefined when it is too far to be one. */
    of(id) { return all.get(id); },
    /** The height of the road under a body (the page knows it when it draws the car), so cars on two levels never meet. */
    level(id, y) { const p = all.get(id); if (p) { p.pos.y = y; p.level = true; } },
  };
}
