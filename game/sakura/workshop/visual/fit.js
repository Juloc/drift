// Puts a build's visible parts on a car of fleet.js: the only file of this folder that draws (three.js); the
// shapes, the anchors, the look and the stance are pure and tested. The model itself is never changed: parts are
// added as own meshes beside it, and the model's wheel nodes are hidden (never removed) while the workshop's own
// wheels are fitted. Everything is rebuilt only when the build or its figures change; a frame costs one compare.
//
//   dress(car, r, build)   car: a car of fleet.js;  r: its driver's state (r.setup: the figures of build.js);
//                          build: the player's build, or null for a car that shows none (bots, other players)
//   -> car.visual: { out: [front, rear] how far the wheels stand out, count: { triangles, calls }, ... } or null
import { T } from '../../world.js';
import { environment } from '../../dome.js';
import { cars } from '../../cars.js';
import { anchors } from './anchors.js';
import { look, stockLook } from './look.js';
import { stance } from './stance.js';
import { Shape, tone } from './shape.js';
import { rim, tyre, brake, rimRadius, depth, paints, calipers } from './wheels.js';
import { lip, skirts, diffuser, wing, arches } from './body.js';
import { tips } from './pipes.js';
import { model, version } from './models.js';
import { rimModel, rimFrom, caliperFrom, tipFrom, wingFrom, skirtsFrom, diffuserFrom, archesFrom } from './fitted.js';

// Two materials for every part of every car: the colour is in the points (shape.js).
// (painted metal, not a mirror: bare metal would take the colour of the evening sky instead of the paint chosen)
const metal = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.34, side: T.DoubleSide }),
  satin = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.05, roughness: 0.58, side: T.DoubleSide });
// Metal mirrors the pass's sky, as the cars' own metal does (fleet.js).
environment().then((sky) => {
  for (const m of [metal, satin]) {
    m.envMap = sky;
    m.envMapIntensity = m === metal ? 0.7 : 0.45;
    m.needsUpdate = true;
  }
});
export const glows = { white: 0xf4f6ff, blue: 0x2f6bff, cyan: 0x18e0ff, green: 0x35ff6a, pink: 0xff3fa4, purple: 0x9a45ff, red: 0xff2a2a, amber: 0xffa320 };
let glowMap = null;
function glowTexture() {
  if (glowMap) return glowMap;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'),
    fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  for (const [p, s] of [
    [0, '#ffffffd0'],
    [0.5, '#ffffffa0'],
    [0.78, '#ffffff38'],
    [1, '#ffffff00']
  ])
    fill.addColorStop(p, s);
  g.fillStyle = fill;
  g.fillRect(0, 0, 128, 128);
  glowMap = new T.CanvasTexture(c);
  glowMap.colorSpace = T.SRGBColorSpace;
  return glowMap;
}

const BLACK = tone(0x121216);
function geometry(shape, tint) {
  const g = new T.BufferGeometry(),
    color = tint ? Float32Array.from({ length: shape.color.length }, (_, i) => tint[i % 3]) : new Float32Array(shape.color);
  g.setAttribute('position', new T.BufferAttribute(new Float32Array(shape.position), 3));
  g.setAttribute('color', new T.BufferAttribute(color, 3));
  g.setIndex(shape.index);
  g.computeVertexNormals();
  return g;
}
function mesh(group, parent, shape, material, tint) {
  if (!shape.triangles) return null;
  const m = new T.Mesh(geometry(shape, tint), material);
  m.userData.visual = true;
  parent.add(m);
  group.push(m);
  return m;
}
function clear(group) {
  for (const m of group) {
    m.removeFromParent();
    m.geometry.dispose();
    if (m.userData.ownMaterial) m.material.dispose();
  }
  group.length = 0;
}

// The car's paint: its enamel (fleet.js, motors.js), or a plain copy of a painted material that has a picture.
function paintOf(car, v) {
  if (v.paint) return v.paint;
  // the paint that covers most of the body (a car may have a second enamel for its trim)
  const points = new Map();
  let found = null;
  car.hull.traverse((o) => {
    if (!o.isMesh || o.userData.visual || Array.isArray(o.material)) return;
    points.set(o.material, (points.get(o.material) || 0) + o.geometry.attributes.position.count);
  });
  for (const m of car.shiny) if (!m.uniforms?.glass?.value && (points.get(m) || 0) > (points.get(found) || -1)) found = m;
  if (!found)
    for (const [m] of points)
      if (!found && /^paint/.test(m.name || '')) found = new T.MeshStandardMaterial({ color: m.color, metalness: m.metalness, roughness: m.roughness, envMap: m.envMap, side: T.DoubleSide });
  return (v.paint = found || satin);
}

// The model's own tyre in a wheel: the meshes that are a ring round the axle (no point near the hub) and reach
// the wheel's radius. Measured once a wheel; { meshes, bead: the ring's inner radius, width, middle: on the axle }.
function ownTyre(w, radius) {
  if (w.tyre !== undefined) return w.tyre;
  const inv = new T.Matrix4().copy(w.spin.matrixWorld).invert(),
    m = new T.Matrix4(),
    p = new T.Vector3(),
    found = { meshes: [], bead: Infinity, from: Infinity, to: -Infinity };
  w.spin.updateWorldMatrix(true, true);
  inv.copy(w.spin.matrixWorld).invert();
  w.spin.traverse((o) => {
    if (!o.isMesh || o.userData.visual) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const a = o.geometry.attributes.position;
    let near = Infinity,
      far = 0,
      from = Infinity,
      to = -Infinity;
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i).applyMatrix4(m);
      const d = Math.hypot(p.y, p.z);
      near = Math.min(near, d);
      far = Math.max(far, d);
      from = Math.min(from, p.x);
      to = Math.max(to, p.x);
    }
    if (near > radius * 0.5 && far > radius * 0.93 && far - near > 0.025) {
      found.meshes.push(o);
      found.bead = Math.min(found.bead, near);
      found.from = Math.min(found.from, from);
      found.to = Math.max(found.to, to);
    }
  });
  const scale = w.spin.scale.x || 1; // measured through the width the wheel had then
  w.tyre = found.meshes.length ? { meshes: found.meshes, bead: found.bead, width: (found.to - found.from) / scale, middle: (found.from + found.to) / 2 / scale } : null;
  return w.tyre;
}
function fitWheels(car, v, anchor, l, s) {
  clear(v.wheels);
  const own = !!l.rim,
    made = {}; // one set of shapes an axle: the left wheel is the right one mirrored
  car.wheels.forEach((w) => {
    const side = w.front ? s.front : s.rear,
      wider = side.width / anchor.wheel.width,
      // the model's own tyre stays under a workshop rim of the fitting size; another size needs another tyre
      kept = own && !l.inches ? ownTyre(w, anchor.wheel.radius) : null;
    w.spin.traverse((o) => {
      if (o.isMesh && !o.userData.visual) o.visible = !own || !!kept?.meshes.includes(o);
    });
    for (const o of w.pivot.children) if (o !== w.spin && !o.userData.visual) o.visible = !own;
    w.spin.scale.x = own && !kept ? 1 : wider; // the model's tyre (and the rim in it) as wide as the tyres fitted
    if (!own) return;
    const axle = (made[w.front] ||= wheelShapes(anchor, l, kept ? kept.width - 0.012 : side.width, w.front, kept));
    const flip = (m, onSpin) => {
      if (!m) return;
      m.scale.x = w.side < 0 ? -1 : 1;
      if (kept && onSpin) m.position.x = kept.middle; // the rim sits in the middle of the model's tyre
      else if (kept) m.position.x = kept.middle * wider;
    };
    flip(mesh(v.wheels, w.spin, axle.spinning, metal), true);
    if (axle.rubber) flip(mesh(v.wheels, w.spin, axle.rubber, satin), true);
    flip(mesh(v.wheels, w.pivot, axle.caliper, satin), false);
  });
}
// Rim with disc, tyre and caliper of one axle: the hand-made models where they are loaded, else made in code.
// `kept`: the model's own tyre stays, the rim is as big as its bead.
function wheelShapes(anchor, l, width, front, kept) {
  const R = anchor.wheel.radius,
    rimR = kept ? Math.min(kept.bead - 0.006, R - 0.03) : rimRadius(R, l.inches),
    paint = paints[l.rimPaint] ?? paints.silver,
    rimGroups = model(rimModel[l.rim]),
    caliperGroups = model(l.brake === 2 ? 'brake-large' : 'brake-normal'),
    // the disc's place on the axle, behind the spokes (a rim model's spokes end at 0.007 of its 0.45, the deep one's at 0.047)
    x = rimGroups ? -((l.rim === 'dish' ? 0.047 : 0.007) * width) / 0.45 - 0.05 : width / 2 - depth(l.rim, width) - 0.085,
    spinning = rimGroups ? rimFrom(rimGroups, { radius: rimR, width, paint }) : rim(l.rim, { radius: rimR, width, paint });
  let stopper = brake(l.brake, { rim: rimR, x, front });
  if (caliperGroups) {
    const fine = caliperFrom(caliperGroups, { rim: rimR, x, front, paint: calipers[l.brake], corner: l.brake === 2 ? 0.642 : 0.606 });
    // the code-made disc, no bigger than the model caliper takes
    stopper = { disc: brake(l.brake, { rim: Math.min(rimR, fine.disc / [0.72, 0.8, 0.96][l.brake] / (front ? 1 : 0.93) + 0.036), x, front }).disc, caliper: fine.caliper };
  }
  spinning.add(stopper.disc);
  return { spinning, rubber: kept ? null : tyre({ radius: R, rim: rimR, width }), caliper: stopper.caliper };
}

function fitBody(car, v, anchor, l, s) {
  clear(v.body);
  const paint = new Shape(),
    trim = new Shape(),
    own = anchor.own || {},
    take = (p) => {
      paint.add(p.paint);
      trim.add(p.trim);
    };
  if (l.lip && !own.lip) take(lip(anchor));
  if (l.skirts) take(model('skirt') ? skirtsFrom(model('skirt'), anchor) : skirts(anchor));
  if (l.diffuser) take(model('diffuser') ? diffuserFrom(model('diffuser'), anchor) : diffuser(anchor));
  if (l.wing && !own.wing) {
    const name = { mid: 'wing-sport', gt: 'wing-gt' }[l.wing], // the ducktail is code-made: it follows the lid
      groups = name && model(name),
      half = anchor.deck[2];
    take(groups ? wingFrom(groups, anchor, l.wing === 'gt' ? { span: 2 * Math.min(anchor.body.half - 0.02, half + 0.14), grow: 1.15 } : { span: 2 * half * 0.94, grow: 1.05, back: 0.09 }) : wing(l.wing, anchor));
  }
  if (l.wide && !own.wide) {
    // the wide arches are moulded to the body: always in the car's paint, whatever colour the kit has
    const flares = model('flare') ? archesFrom(model('flare'), anchor, [s.front.wing, s.rear.wing]) : arches(anchor, [s.front.wing, s.rear.wing]);
    if (l.kitPaint) take(flares);
    else {
      mesh(v.body, car.hull, flares.paint, paintOf(car, v));
      trim.add(flares.trim);
    }
  }
  if (l.kitPaint) mesh(v.body, car.hull, paint, paintOf(car, v));
  else mesh(v.body, car.hull, paint, satin, BLACK);
  mesh(v.body, car.hull, trim, satin);
}

function fitPipes(car, v, anchor, l) {
  clear(v.pipes);
  const twin = anchor.pipe.length === 1 && l.pipe === 1,
    groups = l.pipe ? model(twin ? 'exhaust-twin' : 'exhaust-large') : null;
  if (!groups) return void mesh(v.pipes, car.hull, tips(l.pipe, anchor.pipe), metal);
  const all = new Shape();
  for (const exit of anchor.pipe) all.add(tipFrom(groups, exit, twin ? { length: 0.225 } : { length: 0.255, scale: l.pipe === 2 && anchor.pipe.length === 1 ? 0.95 : 0.72, out: l.pipe === 2 ? 0.07 : 0.05 }));
  mesh(v.pipes, car.hull, all, metal);
}

// Underglow: a soft light on the road under the car and two glowing strips under the sills. No lamp: the road is
// not lit, the picture of the light lies on it.
function fitGlow(car, v, anchor, l) {
  clear(v.glow);
  const tint = glows[l.glow];
  if (!tint) return;
  const [zf, zr] = [anchor.nose[0], anchor.tail[0]],
    half = anchor.body.half,
    pool = new T.Mesh(new T.PlaneGeometry(2 * half + 1.5, zr - zf + 1.3), new T.MeshBasicMaterial({ map: glowTexture(), color: tint, transparent: true, opacity: 0.8, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.034, (zf + zr) / 2);
  pool.renderOrder = 1;
  pool.userData.visual = pool.userData.ownMaterial = true;
  car.shadows.add(pool);
  v.glow.push(pool);
  const strips = new Shape(),
    [y, xf, xr] = anchor.sill,
    from = anchor.wheel.z[0] + anchor.arch.r[0] + 0.08,
    to = anchor.wheel.z[1] - anchor.arch.r[1] - 0.08;
  for (const side of [-1, 1]) strips.box(side * (Math.min(xf, xr) - 0.09), y - 0.004, (from + to) / 2, 0.022, 0.014, to - from, [1, 1, 1]);
  strips.box(0, y - 0.004, anchor.nose[0] + 0.32, anchor.nose[2] * 1.3, 0.014, 0.022, [1, 1, 1]);
  strips.box(0, y - 0.004, anchor.tail[0] - 0.3, anchor.tail[2] * 1.3, 0.014, 0.022, [1, 1, 1]);
  const tube = mesh(v.glow, car.hull, strips, new T.MeshBasicMaterial({ color: tint, fog: false }));
  tube.userData.ownMaterial = true;
}

const groups = [
  ['wheels', fitWheels, (l, s) => [l.rim, l.inches, l.rimPaint, l.brake, s.front.width, s.rear.width]],
  ['body', fitBody, (l, s) => [l.lip, l.skirts, l.diffuser, l.wing, l.wide, l.kitPaint, s.front.wing, s.rear.wing]],
  ['pipes', fitPipes, (l) => [l.pipe]],
  ['glow', fitGlow, (l) => [l.glow]]
];

export function dress(car, r, build) {
  let v = car.visual;
  if (!v) {
    if (!build) return null; // nothing was ever fitted and nothing is now
    v = car.visual = { build: undefined, setup: null, out: [0, 0], keys: {}, wheels: [], body: [], pipes: [], glow: [], count: { triangles: 0, calls: 0 } };
  }
  if (v.build === build && v.setup === r.setup && v.models === version()) return v;
  v.build = build;
  v.setup = r.setup;
  v.models = version();
  const anchor = anchors[cars[car.model].key],
    l = build ? look(build) : stockLook(),
    s = stance(anchor, r.setup, l);
  v.look = l;
  v.out = [s.front.out, s.rear.out];
  for (const [name, fit, key] of groups) {
    const k = key(l, s).join('|') + '|' + version();
    if (v.keys[name] === k) continue;
    v.keys[name] = k;
    fit(car, v, anchor, l, s);
  }
  const all = [...v.wheels, ...v.body, ...v.pipes, ...v.glow];
  v.count = { calls: all.length, triangles: all.reduce((sum, m) => sum + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0) };
  return v;
}
// Where a car's exhaust flame starts (the first tail pipe), in the body's measure.
export const muzzle = (index) => anchors[cars[index].key].pipe[0];
