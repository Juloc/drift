import { GLTFLoader } from '../../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset, data } from '../../data/resources.js';
import { T, V, scene } from '../world.js';
import { part, shadowTex } from '../parts.js';
import { importVehicle } from './motors.js';
import { kinds, special, level } from './carlook.js';
import { dress, glass, settle } from './carshine.js';
import { cars, fit } from '../../sim/cars.js';
export const names = cars.map((car) => car.name);
const cache = new Map();
// A whole model as its author made it: every mesh, material and texture of the file stays. The pass
// only turns it its way, hangs the four wheel nodes on its own pivots and treats every material as what
// it is on a car (below): the file is never changed, only how the game draws it. `detail` false is a car
// one does not drive: its paint has no second gloss layer.
async function stock(index, detail) {
  const loader = new GLTFLoader();
  loader.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  const model = (await loader.loadAsync(asset(cars[index].file))).scene;
  model.updateMatrixWorld(true);
  const root = new T.Group(),
    body = new T.Group(),
    hull = new T.Group(),
    cabin = new T.Group(),
    steeringWheel = new T.Group(),
    shadows = new T.Group();
  scene.add(root);
  root.add(body);
  body.add(hull, cabin, shadows);
  cabin.add(steeringWheel);
  steeringWheel.position.set(0.35, 0.8, -0.25);
  const shiny = [],
    lamps = [],
    lights = [],
    wheels = [];
  // The pass drives towards -z with the axle midpoint over the body's origin.
  const hub = (side) => model.getObjectByName('wheel_' + side).getWorldPosition(new V());
  if (hub('fl').z > hub('rl').z) model.rotation.y = Math.PI;
  model.updateMatrixWorld(true);
  model.position.z = -(hub('fl').z + hub('fr').z + hub('rl').z + hub('rr').z) / 4;
  hull.add(model);
  model.updateMatrixWorld(true);
  // Every material of the file is treated as what it is on the car (carlook.js says which kind, carshine.js
  // builds it): paint, glass, lamp, metal, rubber. Where it lies on the car is part of the answer.
  const key = cars[index].key,
    meshes = [],
    seen = new Map(),
    box = new T.Box3();
  model.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    let wheel = false;
    for (let p = o; p && p !== model; p = p.parent) wheel ||= /^wheel_/.test(p.name);
    o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    for (const src of [o.material].flat()) {
      const m = seen.get(src) || { src, on: 0, off: 0, box: new T.Box3() };
      m.box.union(box);
      m[wheel ? 'on' : 'off'] += o.geometry.attributes.position.count;
      seen.set(src, m);
    }
  });
  const found = [...seen.values()],
    wheelbase = Math.abs(hub('rl').z - hub('fl').z),
    roles = kinds(
      key,
      found.map(({ src, on, off, box }) => ({
        name: src.name,
        color: [src.color.r, src.color.g, src.color.b],
        metalness: src.metalness,
        roughness: src.roughness,
        opacity: src.opacity,
        transparent: src.transparent,
        transmission: src.transmission > 0,
        map: !!src.map,
        emissive: src.emissive.getHex() > 0 || !!src.emissiveMap,
        wheel: on > off, // most of it hangs on the wheels (a rim's metal may also be a badge on the body)
        box: [box.min.toArray(), box.max.toArray()]
      })),
      wheelbase
    );
  const car = { shiny, lamps, heads: [] },
    own = new Map(),
    notes = [];
  found.forEach(({ src }, i) => {
    const role = roles[i];
    if (role === 'lamp_atlas') {
      // One picture holds every lamp of this car: the faces behind the rear axle become the tail lamps.
      const tail = src.clone();
      let faces = 0;
      for (const mesh of meshes.filter((o) => o.material === src)) {
        const part = cut(mesh, (p) => p.z > wheelbase / 2 + 0.2);
        if (part) (part.material = tail), (faces += part.geometry.index.count / 3);
      }
      dress(tail, 'lamp_rear', key, car, detail);
      own.set(src, dress(src, 'lamp_front', key, car, detail));
      notes.push(`${src.name}: lamp picture, ${faces} faces behind the rear axle are the tail lamps`);
    } else if (role === 'panes') {
      // The windows share an opaque black with the trim: the faces of the cabin become glass.
      const { above, inside } = special[key].panes,
        window = glass(0.86, src.side);
      let faces = 0;
      for (const mesh of meshes.filter((o) => o.material === src)) {
        const part = cut(mesh, (p) => p.y > above && Math.abs(p.z) < inside);
        if (part) (part.material = window), (faces += part.geometry.index.count / 3);
      }
      own.set(src, dress(src, 'gloss', key, car, detail));
      notes.push(`${src.name}: opaque black shared with the trim, ${faces} faces of the cabin are glass now`);
    } else own.set(src, dress(src, role, key, car, detail));
  });
  for (const m of lamps) m.emissiveIntensity = level();
  for (const o of meshes) o.material = Array.isArray(o.material) ? o.material.map((m) => own.get(m)) : own.get(o.material) || o.material;
  for (let side of ['fl', 'fr', 'rl', 'rr']) {
    let node = model.getObjectByName('wheel_' + side),
      pos = node.getWorldPosition(new V());
    let pivot = new T.Group(),
      spin = new T.Group();
    body.add(pivot);
    pivot.position.copy(pos);
    pivot.add(spin);
    spin.attach(node);
    wheels.push({ pivot, spin, front: pos.z < 0, side: Math.sign(pos.x), x0: pos.x, y0: pos.y, z0: pos.z });
  }
  const [fl, fr, rl, rr] = wheels;
  fit(index, {
    base: (rl.z0 + rr.z0 - fl.z0 - fr.z0) / 2,
    track: (Math.abs(fl.x0 - fr.x0) + Math.abs(rl.x0 - rr.x0)) / 2,
    radius: (fl.y0 + fr.y0 + rl.y0 + rr.y0) / 4
  });
  // The wide soft dark round the car, as before but lighter: the sun's own shadow and the dark right under the
  // body and the tyres (settle, carshine.js) do the rest.
  let shadow = part(
    shadows,
    new T.PlaneGeometry(3.47, 5.86),
    new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.5, depthWrite: false }),
    0,
    0.026,
    0
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.userData.alpha = 0.5;
  settle({ hull, body, shadows, wheels, lights }, cars[index].size);
  root.visible = false;
  return { root, body, hull, cabin, steeringWheel, shadows, shiny, lamps, heads: car.heads, lights, wheels, model: index, size: cars[index].size, paint: shiny[0] || null, look: { roles: Object.fromEntries(found.map(({ src }, i) => [src.name, roles[i]])), notes } };
}
// The faces of a mesh whose middle (in the car's frame) passes the test, as a mesh of their own beside it.
function cut(mesh, test) {
  const g = mesh.geometry,
    at = g.attributes.position,
    index = g.index ? Array.from(g.index.array) : Array.from({ length: at.count }, (_, i) => i),
    keep = [],
    take = [],
    a = new V(),
    b = new V(),
    c = new V();
  for (let i = 0; i < index.length; i += 3) {
    a.fromBufferAttribute(at, index[i]);
    b.fromBufferAttribute(at, index[i + 1]);
    c.fromBufferAttribute(at, index[i + 2]);
    a.add(b).add(c).divideScalar(3).applyMatrix4(mesh.matrixWorld);
    (test(a) ? take : keep).push(index[i], index[i + 1], index[i + 2]);
  }
  if (!take.length) return null;
  const rest = g.clone(),
    part = new T.Mesh(g.clone(), mesh.material);
  rest.setIndex(keep);
  part.geometry.setIndex(take);
  mesh.geometry = rest;
  part.name = mesh.name + '_part';
  part.castShadow = mesh.castShadow;
  part.receiveShadow = mesh.receiveShadow;
  part.position.copy(mesh.position);
  part.quaternion.copy(mesh.quaternion);
  part.scale.copy(mesh.scale);
  mesh.parent.add(part);
  part.updateMatrixWorld(true);
  return part;
}
// `copy` names a further car of the same model: the second player may drive the model the first one drives (coop.js).
export async function vehicle(index, detail = true, copy = '') {
  const key = index + ':' + detail + copy;
  if (!cache.has(key))
    cache.set(
      key,
      cars[index].packed
        ? data(cars[index].file).then((pack) => importVehicle(index, pack))
        : stock(index, detail)
    );
  try {
    return await cache.get(key);
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}
