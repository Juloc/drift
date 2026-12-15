// The other people on the pass (docs/ARCHITECTURE.md section 11): each one is drawn as one of the pass's own car models, built by fleet.js,
// with the name above it. Also the small glue between the page and net.js (which has no DOM). Nothing here touches the pass's own cars,
// physics or HUD; without a server no remote car is ever made.
import { T, V, scene, mod, clamp, cos, sin, atan2, route, N, step, glow } from './world.js';
import { vehicle } from './car/fleet.js';
import { cars as table } from '../sim/cars.js';
import { identify, PassLink } from '../net/net.js';
import { netContact, GHOST_FLAG } from '../sim/netcontact.js';
import { build } from '../sim/tuning.js';
import { look, pack, unpack } from './workshop/look.js';
import { wear, strip } from './workshop/fit.js';

const SHOWN = 8, RANGE = 150, NAME_RANGE = 95, NAME_HEIGHT = 0.027, FLASH = 650;
// Nearer than BODY_NEAR a car is drawn where it can be touched (its body, netcontact.js: where it is now); further than BODY_FAR where the
// smooth picture 140 ms behind has it; in between the two are mixed, so nothing jumps while a car comes nearer.
// The fitted parts of the others: the nearest DRESSED cars within DRESS_RANGE get them; a car that fell behind UNDRESSED or DRESS_FAR loses them again
// (the gap between the two keeps a car at the edge from changing to and fro).
const DRESSED = 4, UNDRESSED = 6, DRESS_RANGE = 70, DRESS_FAR = 95;
const BODY_NEAR = 35, BODY_FAR = 55, PALE = 0.36;

/**
 * A car that can be driven through for now (ghost mode) is drawn pale and half transparent: every part in one plain see-through colour of
 * its own (the paint keeps its colour), the shadow stays. `on` false gives the car its own materials back.
 */
export function pale(car, on) {
  if (!!car.pale === on) return;
  car.pale = on;
  car.ghosts ??= new Map();
  car.materials ??= [];
  const keep = new Set();
  car.shadows.traverse((o) => keep.add(o));
  car.root.traverse((o) => {
    if (!o.isMesh || keep.has(o)) return;
    if (!on) { if (o.userData.solid) o.material = o.userData.solid; return; }
    const from = o.material;
    if (!car.ghosts.has(from)) {
      const tint = from.uniforms?.tint ? new T.Color().copy(from.uniforms.tint.value).convertSRGBToLinear() : from.color ? from.color.clone() : new T.Color(0x9aa3b5);
      const mat = new T.MeshBasicMaterial({ color: tint.lerp(new T.Color(0xdfe6ff), 0.35), transparent: true, opacity: PALE, depthWrite: false });
      car.ghosts.set(from, mat);
      car.materials.push(mat);   // disposed with the car
    }
    o.userData.solid = from;
    o.material = car.ghosts.get(from);
  });
}

/**
 * Places beside the road (the meeting place, meet.js): each entry answers the ground under a point of the world as `{ y }`, or null when the
 * point is not on it. A remote car that stands on one is drawn level at that height instead of on the nearest piece of road.
 */
export const grounds = [];

/** The two headlights of a car model flashing: a wide shine and a bright core for each, at its nose, in the car's own frame (it drives towards -z). Hidden until shown. */
export function headFlare(model) {
  const flare = new T.Group(), [front, , half] = table[model].size;
  for (const side of [-1, 1]) {
    const at = new V(side * half * 0.66, 0.62, -front - 0.08);
    glow(flare, at, 2.4, 0xffe2a8, 0.5); // the wide shine
    glow(flare, at, 0.9, 0xfff6e0, 0.85); // the lamp itself
  }
  // The light on the ground ahead: a flat fan that fades out, in the pass's flat-shaded way. It is what one sees of a flash from behind and from the side.
  const near = front + 0.15, far = front + 9, fan = new T.BufferGeometry();
  fan.setAttribute('position', new T.Float32BufferAttribute([-half, 0.04, -near, half, 0.04, -near, half * 2.7, 0.04, -far, -half * 2.7, 0.04, -far], 3));
  fan.setAttribute('color', new T.Float32BufferAttribute([1, 0.92, 0.7, 1, 0.92, 0.7, 0, 0, 0, 0, 0, 0], 3));
  fan.setIndex([0, 1, 2, 0, 2, 3]);
  flare.add(new T.Mesh(fan, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.2, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false })));
  flare.visible = false;
  return flare;
}
/** Frees what a flare holds (the glows share the sprites' one geometry, which stays). */
export function dropFlare(flare) {
  for (const part of flare.children) {
    part.material.dispose();
    if (part.isMesh) part.geometry.dispose();
  }
}
/** True while a flash that ends at `until` shows its light: two short blinks. */
export const blink = (until, now) => until > now && Math.ceil((until - now) / (FLASH / 4)) % 2 === 0;

/** The road under a place: the nearest sample of the centre line (searched around `hint` first), its height there and its slope. */
function roadUnder(x, z, hint) {
  let best = -1, bd = Infinity;
  const scan = (from, n) => {
    for (let k = 0; k < n; k++) {
      const i = mod(from + k, N), p = route[i], d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
  };
  if (hint >= 0) scan(hint - 30, 61);
  if (bd > 900) scan(0, N);   // the first time, or the car is somewhere else now (a restart)
  let a = route[best], b = route[(best + 1) % N];
  let k = ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / ((b.x - a.x) ** 2 + (b.z - a.z) ** 2);
  if (k < 0) { b = a; a = route[mod(best - 1, N)]; k = clamp(1 + k); }
  k = clamp(k);
  return { index: best, y: a.y + (b.y - a.y) * k, grade: (b.y - a.y) / step, yaw: atan2(b.x - a.x, -(b.z - a.z)) };
}

/** A name as a small sign that always faces the camera and keeps its size on the screen. The text is drawn, never parsed. */
function nameSign(text) {
  const canvas = document.createElement('canvas'), font = '600 44px system-ui, sans-serif';
  let g = canvas.getContext('2d');
  g.font = font;
  canvas.width = Math.min(1024, Math.ceil(g.measureText(text).width) + 48);
  canvas.height = 72;
  g = canvas.getContext('2d');
  g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.lineWidth = 9; g.strokeStyle = 'rgba(38, 20, 48, 0.8)'; g.strokeText(text, canvas.width / 2, 38, canvas.width - 24);
  g.fillStyle = '#fff9fc'; g.fillText(text, canvas.width / 2, 38, canvas.width - 24);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const sign = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, sizeAttenuation: false, fog: false }));
  sign.center.set(0.5, 0);
  sign.scale.set((NAME_HEIGHT * canvas.width) / canvas.height, NAME_HEIGHT, 1);
  sign.renderOrder = 5;
  return sign;
}

/**
 * A car of its own for one remote player. fleet.js keeps one car per model (the bots drive them), so the remote car is a copy of that one:
 * the same geometry and paint, its own places for body and wheels, and its own lamp and brake-disc materials (those change while driving).
 */
async function copyOf(model) {
  const from = await vehicle(model, false), root = from.root.clone(true), twin = new Map();
  (function pair(a, b) { twin.set(a, b); a.children.forEach((c, i) => pair(c, b.children[i])); })(from.root, root);
  const live = new Set([...from.lamps, ...from.lights.map((l) => l.material), ...from.wheels.map((w) => w.rotor).filter(Boolean)]), own = new Map();
  root.traverse((o) => {
    if (o.isMesh && live.has(o.material)) { if (!own.has(o.material)) own.set(o.material, o.material.clone()); o.material = own.get(o.material); }
  });
  for (const w of from.wheels) own.get(w.rotor)?.emissive.setRGB(0, 0, 0);   // cold brake discs
  // what the copied car showed of its own driver's choices (exhaust flame, bolt-on arches) is not this player's
  for (const o of [from.tail?.pop, from.tail?.core, from.arches]) if (o && twin.get(o)) twin.get(o).visible = false;
  const wheels = from.wheels.map((w) => ({ ...w, pivot: twin.get(w.pivot), spin: twin.get(w.spin) }));
  const car = { root, model, shiny: from.shiny, hull: twin.get(from.hull), shadows: twin.get(from.shadows), wheels, lamps: from.lamps.map((m) => own.get(m)).filter(Boolean), materials: [...own.values()] };
  for (const w of wheels) { w.pivot.position.set(w.x0, w.y0, w.z0); w.pivot.scale.set(1, 1, 1); w.pivot.rotation.set(0, 0, 0, 'YXZ'); }
  car.hull.position.set(0, 0, 0);
  car.shadows.position.y = 0;
  root.visible = false;
  scene.add(root);
  return car;
}

/**
 * The visible parts of a remote car `e` (fit.js): `number` is what its player's page sent (look.js `pack`; 0: the car as it came). The part models are
 * fetched once and shared by every car. The pale ghost paint goes off first, so the kit meets the car's own materials; `show` puts it back on.
 */
function parts(e, number) {
  const car = e.car;
  if (number !== e.worn) { e.worn = number; e.look = number ? unpack(number) : null; } else if (!car.visual?.waiting) return;
  if (!e.look && !car.visual) return;
  pale(car, false);
  const { base, track } = table[e.model];
  const visual = wear(car, { cfg: { base, track, spacer: 0 } }, e.look);
  for (const w of car.wheels) w.pivot.position.x = w.x0 + w.side * (visual ? visual.out[w.front ? 0 : 1] : 0);
}

/** The remote cars in the scene (`dressed` false, on a phone: without their fitted parts). `show(list, focus)` puts the nearest ones where the link says they are and hides the rest. */
export function remoteCars(dressed = true) {
  const cars = new Map();   // id -> { model, name, car, sign, hint }
  let last = performance.now();
  const drop = (id) => {
    const e = cars.get(id);
    cars.delete(id);
    e.gone = true;
    if (e.flare) dropFlare(e.flare);
    if (e.car) { strip(e.car); scene.remove(e.car.root); for (const m of e.car.materials) m.dispose(); }
    if (e.sign) { scene.remove(e.sign); e.sign.material.map.dispose(); e.sign.material.dispose(); }
  };
  return {
    get size() { return cars.size; },
    /** Nobody is drawn for now (the garage); the cars are kept. */
    hide() { for (const e of cars.values()) { if (e.car) e.car.root.visible = false; if (e.sign) e.sign.visible = false; } },
    /** The driver with this number flashes the headlights (a sign of the lobby). */
    flash(id) { const e = cars.get(id); if (e) e.flash = performance.now() + FLASH; },
    show(list, focus, contact = null) {
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const near = list
        .map((p) => ({ p, d: Math.hypot(p.x - focus.x, p.z - focus.z) }))
        .filter((a) => a.d < RANGE).sort((a, b) => a.d - b.d).slice(0, SHOWN);
      const seen = new Set(near.map((a) => a.p.id));
      for (const [id, e] of cars) {
        if (!list.some((p) => p.id === id)) drop(id);   // gone from the world: the car goes
        else if (!seen.has(id)) { if (e.car) e.car.root.visible = false; if (e.sign) e.sign.visible = false; }
      }
      for (const [rank, { p, d }] of near.entries()) {
        let e = cars.get(p.id);
        if (e && e.model !== p.model) { drop(p.id); e = null; }   // somebody else has this number now, or another car
        if (!e) {
          cars.set(p.id, (e = { model: p.model, name: null, car: null, sign: null, hint: -1, worn: 0, look: null }));
          const entry = e;
          copyOf(p.model).then((car) => {
            if (entry.gone) { for (const m of car.materials) m.dispose(); scene.remove(car.root); } else entry.car = car;
          }).catch(() => {});   // a model that cannot be loaded: this player stays unseen, the pass drives on
        }
        if (e.name !== p.name) {
          if (e.sign) { scene.remove(e.sign); e.sign.material.map.dispose(); e.sign.material.dispose(); }
          e.name = p.name;
          e.sign = p.name ? nameSign(p.name) : null;
          if (e.sign) scene.add(e.sign);
        }
        // near enough to be touched: the car stands where its body is (netcontact.js)
        const body = contact?.of(p.id), mixIn = body ? clamp((BODY_FAR - d) / (BODY_FAR - BODY_NEAR)) : 0;
        if (body) {
          p.x += (body.pos.x - p.x) * mixIn;
          p.z += (body.pos.z - p.z) * mixIn;
          p.heading += atan2(sin(body.heading - p.heading), cos(body.heading - p.heading)) * mixIn;
        }
        let level = null;
        for (const under of grounds) if ((level = under(p.x, p.z))) break;
        const road = level ? { index: e.hint, y: level.y, grade: 0, yaw: 0 } : roadUnder(p.x, p.z, e.hint), rel = p.heading - road.yaw;
        e.hint = road.index;
        contact?.level(p.id, road.y);   // cars on two levels of the mountain never meet
        if (e.sign) {
          e.sign.visible = d < NAME_RANGE;
          e.sign.position.set(p.x, road.y + 1.62, p.z);
          e.sign.material.opacity = clamp((NAME_RANGE - d) / 20);
        }
        const car = e.car;
        if (!car) continue;
        // the same placing as the pass's own cars (race.js showChassis), without what only the physics knows (roll, suspension, tyre load)
        car.root.visible = true;
        if (dressed) {
          if (rank < DRESSED && d < DRESS_RANGE) parts(e, p.look ?? 0);
          else if (rank >= UNDRESSED || d > DRESS_FAR) parts(e, 0);
          else if (e.worn && e.worn !== p.look) parts(e, p.look ?? 0);
        }
        pale(car, !!(p.flags & GHOST_FLAG) || !!body?.ghost);
        car.root.position.set(p.x, road.y, p.z);
        car.root.rotation.set(0, -p.heading, 0, 'YXZ');
        car.hull.rotation.set(road.grade * cos(rel), 0, 0, 'YXZ');
        car.shadows.rotation.set(road.grade * cos(rel), 0, -road.grade * sin(rel), 'YXZ');
        for (const w of car.wheels) {
          if (w.front) w.pivot.rotation.y = -p.steer;
          w.spin.rotation.x -= (p.forward / Math.max(0.2, w.y0)) * dt;
        }
        for (const m of car.lamps) m.emissiveIntensity = 0.33 + (p.flags & 1 ? 0.43 : 0);
        if (e.flash > now && !e.flare) car.root.add((e.flare = headFlare(e.model)));
        if (e.flare) e.flare.visible = blink(e.flash, now);
      }
    },
  };
}

/**
 * The pass online, as race.js uses it: `pose` every frame (this page's car), `show` when the pass draws (the others' cars),
 * `finish` when a race ends. Who is playing is asked once; until then, and whenever there is no server, all three do nothing.
 */
export function passOnline(query, lang) {
  let heard = () => {};
  // A sign of somebody in this room (the server's `sign` message): the flash is drawn here, and whoever listens (meet.js) gets the kind and the place.
  const onMessage = (m) => {
    if (m.t !== 'sign' || !['horn', 'flash'].includes(m.k) || !Number.isInteger(m.id)) return;
    if (m.k === 'flash') view.flash(m.id);
    const from = link.remotes().find((p) => p.id === m.id);
    if (from) heard({ kind: m.k, x: from.x, z: from.z });
  };
  const link = new PassLink({ fetch: (...a) => fetch(...a), onMessage }), view = remoteCars(!matchMedia('(pointer:coarse)').matches);
  let built = null;   // the build whose parts the link has; sim/tuning.js makes a new object with every change
  let model = 0, storage = null, contact = null;
  const nobody = [];
  try { storage = localStorage; } catch { /* no storage */ }
  if (location.protocol.startsWith('http'))
    identify({
      fetch: (...a) => fetch(...a), from: query.get('from'), world: query.get('world'), lang, host: location.host, secure: location.protocol === 'https:', storage,
    }).then((who) => link.join(who, model)).catch(() => {});
  return {
    link,
    /** Once, when the pass's physics stands: contact with the others (netcontact.js). `body(model)` gives a model's size and weight. */
    physics(body) { contact = netContact(body); },
    pose(car, racing, selected) {
      model = selected;
      contact?.sync(racing ? link.latest() : nobody, car, link.lead, racing);   // before the pose goes out: it says whether this car is a ghost
      const now = build(selected);
      if (now !== built) link.look = pack(look((built = now)));   // goes out once, not with every pose
      link.update(car, racing, selected);
    },
    /** A place that is no part of the pass's world (the practice ground): nobody to touch. */
    alone(car) { contact?.sync(nobody, car, link.lead, true); },
    /** One physics step: the others as bodies for the contact loop (dynamics.js `contacts`). */
    bodies(dt) { return contact ? contact.before(dt) : nobody; },
    /** After the contact loop: the own car's ghost rule. `road` false on a place beside the road. */
    settle(car, dt, road) { contact?.after(car, dt, road); },
    /** True while this page's car can be driven through and somebody else is in this world to do so. */
    get ghost() { return !!contact?.ghost.on && link.count > 1; },
    show(focus, hidden) { if (hidden) view.hide(); else view.show(link.remotes(), focus, contact); },
    finish(result) { return link.finish(result); },
    /** Sends a sign of the lobby ('horn' or 'flash') to the others in this room; false when alone. */
    sign(kind) { return link.send({ t: 'sign', k: kind }); },
    /** `fn({ kind, x, z })` hears every sign of somebody else whose car is known, with the place of that car. */
    onSign(fn) { heard = fn; },
  };
}
