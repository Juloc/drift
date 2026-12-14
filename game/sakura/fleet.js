import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset, data } from './resources.js';
import { T, V, scene } from './world.js';
import { part, shadowTex } from './parts.js';
import { enamel, importVehicle } from './motors.js';
import { environment } from './dome.js';
import { cars, fit } from './cars.js';
export const names = cars.map((car) => car.name);
const cache = new Map();
// A whole model as its author made it: every mesh, material and texture of the file stays. The pass
// only turns it its way, hangs the four wheel nodes on its own pivots, gives the materials the
// reflections of its sky (glTF materials are lit by an environment, and the pass has none), paints
// plain paint with its own shader in the model's colour, and lets the lamps glow.
async function stock(index) {
  const loader = new GLTFLoader();
  loader.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  const [file, sky] = await Promise.all([loader.loadAsync(asset(cars[index].file)), environment()]);
  const model = file.scene;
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
    wheels = [],
    own = new Map();
  function material(src) {
    if (own.has(src)) return own.get(src);
    let mat = src;
    if (src.name.startsWith('paint') && !src.map) {
      mat = enamel(src.color);
      shiny.push(mat);
    } else {
      src.envMap = sky;
      src.envMapIntensity = 1;
      if (src.transmission) {
        // Light through glass would cost a second drawing of the whole world in every frame:
        // the pane keeps the author's tint and transparency, without the refraction.
        if (!src.transparent) Object.assign(src, { transparent: true, opacity: 1 - 0.75 * src.transmission, depthWrite: false });
        src.transmission = 0;
      }
      const rear = /^(lamp|light)_rear/.test(src.name);
      if (rear || /^(lamp|light)_front/.test(src.name)) {
        // The lens stays; it glows in its own picture, or in the lamp's colour where it has none.
        src.emissiveMap ??= src.map;
        if (!src.emissive.getHex()) src.emissive.set(src.map ? 0xffffff : rear ? 0xff0529 : 0xffc798);
        src.emissiveIntensity = rear ? 0.33 : 0.47;
        if (rear) lamps.push(src);
      }
    }
    own.set(src, mat);
    return mat;
  }
  // The pass drives towards -z with the axle midpoint over the body's origin.
  const hub = (side) => model.getObjectByName('wheel_' + side).getWorldPosition(new V());
  if (hub('fl').z > hub('rl').z) model.rotation.y = Math.PI;
  model.updateMatrixWorld(true);
  model.position.z = -(hub('fl').z + hub('fr').z + hub('rl').z + hub('rr').z) / 4;
  hull.add(model);
  model.updateMatrixWorld(true);
  model.traverse((o) => {
    if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(material) : material(o.material);
  });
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
  let shadow = part(
    shadows,
    new T.PlaneGeometry(3.47, 5.86),
    new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.91, depthWrite: false }),
    0,
    0.026,
    0
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.userData.alpha = 0.91;
  root.visible = false;
  return { root, body, hull, cabin, steeringWheel, shadows, shiny, lamps, lights, wheels, model: index };
}
// `copy` names a further car of the same model: the second player may drive the model the first one drives (coop.js).
export async function vehicle(index, detail = true, copy = '') {
  const key = index + ':' + detail + copy;
  if (!cache.has(key))
    cache.set(
      key,
      cars[index].packed
        ? data(cars[index].file).then((pack) => importVehicle(index, pack))
        : stock(index)
    );
  try {
    return await cache.get(key);
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}
