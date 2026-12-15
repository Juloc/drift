// Puts a build's visible parts on a car of fleet.js or motors.js: the only file of this folder that draws.
// The parts, their places on each car and the fitting itself are the owner's kit (../fit/: workshop.js,
// profiles.js, fairings.js, used unchanged; the part models are game/assets/parts, docs/ASSETS.md). This file
// only joins the kit to the game's car:
//   - the kit works in the loaded model's own frame, so it is given the model itself (a GLB car) or a seat in
//     the hull (the packed AE86, whose hull is that frame);
//   - the kit builds its wheels in the body. The game's wheels are not in the body (the body rolls, pitches and
//     sinks on its springs, the wheels stay on the road), so after every fitting the kit's rim, tyre and disc
//     are moved into the game's own turning node of that wheel and its caliper into the game's steering node:
//     steering, camber, travel and spin are then the game's own, in every frame, without a second sum;
//   - a part model is fetched when a build first asks for it, so a stock car costs no download.
// The underglow is the game's own part (the kit has none).
//
//   dress(car, r, build) -> null (never dressed), or car.visual: { out: [front, rear] metres the wheels stand
//                           out, count: { calls, triangles }, look }
//   wear(car, r, seen)   -> the same for a look that is known without its build (another player's car)
//   strip(car)           frees what the fitting made for this car, before the car itself goes
import { GLTFLoader } from '../../../vendor/three/addons/loaders/GLTFLoader.js';
import { T } from '../world.js';
import { tend } from '../car/carshine.js';
import { asset } from '../../data/resources.js';
import { cars } from '../../sim/cars.js';
import { createWorkshop, profiles } from '../../kit/fit/workshop.js';
import { look, stockLook, lookKey, kitOf, rimSize, stockMask, nudgeOf, flushOut } from './look.js';

// --- the part models: one shared set of templates, each fetched once ---
const lib = {},
  asked = new Map();
// The models' metal mirrors what the cars mirror, the pass or the workshop room (carshine.js ambience). The kit's
// dark trim ('graphite') comes without a colour of its own in the files: it takes the kit's graphite, and is drawn
// from both sides, since an apron and an undertray are seen from inside too.
const GRAPHITE = 0x302d38;
function lit(scene) {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material.name === 'graphite') {
      o.material.color.setHex(GRAPHITE);
      o.material.side = T.DoubleSide;
    }
    tend(o.material, 0.7);
  });
}
const fileOf = (slot, value) => (value === 'street' ? slot : slot + '-' + value);
const names = (kit) => [...Object.entries(kit).map(([slot, value]) => fileOf(slot, value)), ...(kit.brake ? ['brake-disc'] : [])];
// (the app's content policy forbids blob: fetches: pictures inside a model go through ordinary images, as in fleet.js)
function loader() {
  const l = new GLTFLoader();
  l.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  return l;
}
// True once every model of the kit's choice is there; asks for the missing ones (a failed one is asked again
// with the next build, the car stays as it was meanwhile).
function ready(kit) {
  let all = true;
  for (const name of names(kit)) {
    if (lib[name]) continue;
    all = false;
    if (asked.has(name)) continue;
    asked.set(
      name,
      loader()
        .loadAsync(asset('assets/parts/' + name + '.glb'))
        .then((file) => {
          lit(file.scene);
          lib[name] = file.scene;
        })
        .catch(() => asked.delete(name))
    );
  }
  return all;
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
  return (v.paint = found || undefined); // none found: the kit's own paint
}


// --- the kit on one car ---
function workshop(car, key) {
  const packed = cars[car.model].packed,
    wheelMeshes = [];
  for (const w of car.wheels)
    w.pivot.traverse((o) => {
      if (o.isMesh) wheelMeshes.push(o);
    });
  let frame = car.hull.children.find((o) => !o.isMesh && o.getObjectByProperty('isMesh', true)); // the loaded model
  if (packed) {
    frame = new T.Group(); // the packed car's meshes lie in the hull itself
    car.hull.add(frame);
  }
  car.visual.frame = frame;
  car.visual.turn = profiles[key].turn;
  return createWorkshop(T, frame, key, lib, { wheelMeshes, paint: paintOf(car, car.visual) });
}
// The stock rim's share of the stock wheel's diameter, measured on the car's own wheel: its bright metal
// (carlook.js makes a rim full metal and glossy) against the whole wheel. 0 when the wheel shows no rim of its own.
const box = new T.Box3(),
  size = new T.Vector3();
function rimShare(w) {
  let rim = 0,
    wheel = 0;
  w.pivot.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    const h = box.setFromObject(o).getSize(size).y;
    wheel = Math.max(wheel, h);
    if (o.material.metalness >= 0.99 && o.material.roughness <= 0.37) rim = Math.max(rim, h);
  });
  return wheel > 0 ? rim / wheel : 0;
}
// The kit's tyre is one ring around the axle (x); its bore follows the larger rim, the tread stays where it is.
function bored(geometry, scale) {
  const g = geometry.clone(),
    at = g.attributes.position;
  let bore = Infinity;
  for (let i = 0; i < at.count; i++) bore = Math.min(bore, Math.hypot(at.getY(i), at.getZ(i)));
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i),
      z = at.getZ(i);
    if (Math.hypot(y, z) < bore + 1e-4) at.setY(i, y * scale).setZ(i, z * scale);
  }
  at.needsUpdate = true;
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
// The kit's wheels into the game's wheels (see the head of this file), each rim at its size (look.js rimSize).
function adopt(car, v, key) {
  for (const o of v.adopted) o.removeFromParent();
  for (const g of v.bored) g.dispose();
  v.adopted.length = v.bored.length = 0;
  v.track = [0, 0];
  for (const w of car.wheels) {
    const name = (w.front ? 'f' : 'r') + (w.side < 0 ? 'l' : 'r'),
      strut = v.shop.group.getObjectByName('steer_' + name);
    if (!strut) continue;
    const at = profiles[key].wheel[name],
      { scale } = rimSize(at[3], rimShare(w));
    // flush with the flare: the kit holds the wheel back inside a wide one (look.js flushOut)
    v.track[w.front ? 0 : 1] = flushOut(v.look.kit.flare, profiles[key].arch[w.front ? 0 : 1], Math.abs(at[0]), at[4], Math.abs(strut.position.x - at[0]));
    const roll = strut.getObjectByName('roll_' + name);
    for (const o of [...roll.children]) {
      if (o.name.startsWith('rim-')) (o.scale.y *= scale), (o.scale.z *= scale);
      else if (o.name.startsWith('rubber_')) v.bored.push((o.geometry = bored(o.geometry, scale)));
      w.spin.add(o);
      v.adopted.push(o);
    }
    for (const o of [...strut.children])
      if (o !== roll) {
        w.pivot.add(o);
        v.adopted.push(o);
      }
  }
}

// --- beside the kit's table (look.js stockMask, nudges) ---
// The kit's infill panels are made with one side; seen from under the car they would be holes.
// Then each part goes to its place on this car, and the stock faces a kit part stands in for are taken out.
const spot = new T.Vector3(),
  toFrame = new T.Matrix4();
function without(mesh, frame, turn, { behind, above }) {
  const g = mesh.geometry,
    at = g.attributes.position;
  if (!at || g.groups.length || mesh.isSkinnedMesh) return null;
  toFrame.copy(frame.matrixWorld).invert().multiply(mesh.matrixWorld);
  const index = g.index ? g.index.array : null,
    n = index ? index.length : at.count,
    kept = [];
  for (let i = 0; i < n; i += 3) {
    let y = 0,
      z = 0;
    for (let k = 0; k < 3; k++) {
      spot.fromBufferAttribute(at, index ? index[i + k] : i + k).applyMatrix4(toFrame);
      y += spot.y / 3;
      z += (spot.z * turn) / 3;
    }
    if (!(z > behind && y > above)) for (let k = 0; k < 3; k++) kept.push(index ? index[i + k] : i + k);
  }
  if (kept.length === n) return null;
  const cut = new T.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) cut.setAttribute(name, attr);
  cut.setIndex(kept);
  return cut;
}
function settleKit(car, v, key, kit) {
  for (const [mesh, g] of v.swapped) mesh.geometry = g;
  v.swapped.clear();
  for (const o of v.shop.group.children) {
    if (o.isMesh && /_transition$/.test(o.name)) o.material.side = T.DoubleSide;
    const d = nudgeOf(key, o.name);
    if (d) (o.position.y += d[0]), (o.position.z += d[1]);
  }
  const mask = kit.wing && stockMask[key]?.wing;
  if (!mask) return;
  car.root.updateMatrixWorld(true);
  const stock = [];
  car.hull.traverse((o) => {
    if (!o.isMesh || o.userData.visual || v.glow.includes(o)) return;
    for (let a = o; a; a = a.parent) if (a === v.shop.group) return;
    stock.push(o);
  });
  for (const mesh of stock) {
    if (!v.cuts.has(mesh)) v.cuts.set(mesh, without(mesh, v.frame, v.turn, mask));
    const cut = v.cuts.get(mesh);
    if (!cut) continue;
    v.swapped.set(mesh, mesh.geometry);
    mesh.geometry = cut;
  }
}

// --- underglow: a soft picture of light on the road under the car and two thin glowing strips under the sills.
// No lamp: the road is not lit. Kept low: a hint of colour, not a neon sign.
export const glowColours = { white: 0xf4f6ff, blue: 0x2f6bff, cyan: 0x18e0ff, green: 0x35ff6a, pink: 0xff3fa4, purple: 0x9a45ff, red: 0xff2a2a, amber: 0xffa320 };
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

function fitGlow(car, v, r, name) {
  for (const m of v.glow) {
    m.removeFromParent();
    m.geometry.dispose();
    m.material.dispose();
  }
  v.glow.length = 0;
  const tint = glowColours[name];
  if (!tint) return;
  const half = r.cfg.track / 2,
    long = r.cfg.base,
    pool = new T.Mesh(new T.PlaneGeometry(2 * half + 0.9, long + 1.5), new T.MeshBasicMaterial({ map: glowTexture(), color: tint, transparent: true, opacity: 0.34, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(0, 0.034, 0);
  pool.renderOrder = 1;
  car.shadows.add(pool);
  v.glow.push(pool);
  const tube = new T.MeshBasicMaterial({ color: new T.Color(tint).multiplyScalar(0.75), fog: false });
  for (const side of [-1, 1]) {
    const strip = new T.Mesh(new T.BoxGeometry(0.016, 0.01, long - 1.1), side < 0 ? tube : tube.clone());
    strip.position.set(side * (half - 0.06), 0.15, 0);
    car.hull.add(strip);
    v.glow.push(strip);
  }
}

function count(v) {
  let calls = 0,
    triangles = 0;
  const add = (o) => {
    if (!o.isMesh || !o.visible) return;
    calls++;
    triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
  };
  v.shop?.group.traverse(add);
  for (const o of v.adopted) o.traverse(add);
  v.glow.forEach(add);
  return { calls, triangles };
}

export const dress = (car, r, build) => fit(car, r, build, look);
const worn = (seen) => seen;
export const wear = (car, r, seen) => fit(car, r, seen, worn);
export function strip(car) {
  const v = car.visual;
  if (!v) return;
  for (const [mesh, g] of v.swapped) mesh.geometry = g;
  for (const cut of v.cuts.values())
    if (cut) {
      cut.attributes = {}; // they are the stock mesh's own, which other cars share: only the index is this car's
      cut.dispose();
    }
  for (const g of v.bored) g.dispose();
  for (const m of v.glow) m.geometry.dispose(), m.material.dispose();
  v.shop?.dispose();
  car.visual = null;
}
function fit(car, r, build, lookOf) {
  let v = car.visual;
  if (!v) {
    if (!build) return null; // nothing was ever fitted and nothing is now
    v = car.visual = { build: undefined, key: '', glowKey: '', shop: null, adopted: [], bored: [], glow: [], swapped: new Map(), cuts: new Map(), track: [0, 0], out: [0, 0], count: { calls: 0, triangles: 0 }, look: stockLook() };
  }
  if (v.build !== build || v.waiting) {
    v.build = build;
    const l = build ? lookOf(build) : stockLook(),
      key = kitOf(cars[car.model].key);
    v.look = l;
    if (l.glow !== v.glowKey) fitGlow(car, v, r, (v.glowKey = l.glow));
    v.waiting = false;
    if (key && lookKey(l) !== v.key) {
      if (!ready(l.kit)) v.waiting = true; // the models are on their way: the car stays as it was
      else {
        v.key = lookKey(l);
        try {
          v.shop ||= workshop(car, key);
          v.shop.apply(l.kit);
          settleKit(car, v, key, l.kit);
          adopt(car, v, key);
        } catch (e) {
          console.warn('workshop kit:', e.message); // the car stays stock; the frame goes on
        }
      }
    }
    v.count = count(v);
  }
  // how far out the wheels stand: the physics' track, and under the kit's arches as far as the arch takes them
  for (const i of [0, 1]) v.out[i] = Math.max(r.cfg.spacer, v.track[i]);
  return v;
}
