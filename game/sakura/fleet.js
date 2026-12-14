import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset, data } from './resources.js';
import { T, V, scene } from './world.js';
import { part, shadowTex } from './parts.js';
import { enamel, importVehicle } from './motors.js';
import { cars, fit } from './cars.js';
export const names = cars.map((car) => car.name);
const cache = new Map();
// glTF materials are lit by an environment map the pass does not have (metal would turn black):
// every material a model brings is rebuilt for the pass's own lights, as motors.js does for the packed cars.
function phong(src) {
  const gloss = (src.metalness ?? 0) * (1 - (src.roughness ?? 1));
  const m = new T.MeshPhongMaterial({
    name: src.name,
    color: src.color,
    map: src.map,
    normalMap: src.normalMap,
    side: T.DoubleSide,
    shininess: 32 + 30 * gloss,
    specular: 0x544350,
    transparent: src.transparent,
    opacity: src.opacity,
    alphaTest: src.alphaTest,
    depthWrite: src.depthWrite,
    vertexColors: src.vertexColors
  });
  if (src.normalMap) m.normalScale.copy(src.normalScale);
  if (src.emissive) {
    m.emissive.copy(src.emissive);
    m.emissiveMap = src.emissiveMap;
    m.emissiveIntensity = src.emissiveIntensity;
  }
  return m;
}
// A mesh's geometry in the car's own frame. A mirrored node turns its triangles round.
function baked(mesh, matrix) {
  const geo = mesh.geometry.clone().applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    const order = geo.index ? Array.from(geo.index.array) : Array.from({ length: geo.attributes.position.count }, (_, i) => i);
    for (let i = 0; i < order.length; i += 3) [order[i + 1], order[i + 2]] = [order[i + 2], order[i + 1]];
    geo.setIndex(order);
  }
  return geo;
}
async function stock(index) {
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
  const rubber = new T.MeshLambertMaterial({ color: 0x211c28, side: T.DoubleSide });
  const paint = enamel(cars[index].paint),
    glass = enamel(0x282039, true);
  const shiny = [paint, glass],
    lamps = [],
    lights = [],
    wheels = [],
    own = new Map();
  function material(src) {
    if (!own.has(src.uuid)) {
      const key = src.name;
      let mat;
      if (key.startsWith('paint')) mat = paint;
      else if (key.startsWith('glass')) mat = glass;
      else if (key.startsWith('rubber') || key.startsWith('plastic')) mat = rubber;
      else {
        mat = phong(src);
        if (/^(lamp|light)_rear/.test(key)) {
          if (!src.map) mat.color.set(0xff2944);
          mat.emissive.set(0xff0529);
          mat.emissiveMap = null;
          lamps.push(mat);
        }
        if (/^(lamp|light)_front/.test(key)) {
          if (!src.map) mat.color.set(0xffecdf);
          mat.emissive.set(0xffc798);
          mat.emissiveMap = null;
          mat.emissiveIntensity = 0.47;
        }
      }
      own.set(src.uuid, mat);
    }
    return own.get(src.uuid);
  }
  // The pass drives towards -z with the axle midpoint over the body's origin.
  const turn = new T.Matrix4();
  const hub = (side) => model.getObjectByName('wheel_' + side).getWorldPosition(new V());
  if (hub('fl').z > hub('rl').z) turn.makeRotationY(Math.PI);
  const hubs = ['fl', 'fr', 'rl', 'rr'].map((side) => hub(side).applyMatrix4(turn));
  turn.premultiply(new T.Matrix4().makeTranslation(0, 0, -(hubs[0].z + hubs[1].z + hubs[2].z + hubs[3].z) / 4));
  for (let side of ['fl', 'fr', 'rl', 'rr']) {
    let node = model.getObjectByName('wheel_' + side),
      pos = node.getWorldPosition(new V()).applyMatrix4(turn);
    let pivot = new T.Group(),
      spin = new T.Group();
    body.add(pivot);
    pivot.position.copy(pos);
    pivot.add(spin);
    let wheel = { pivot, spin, front: pos.z < 0, side: Math.sign(pos.x), x0: pos.x, y0: pos.y, z0: pos.z };
    wheels.push(wheel);
    node.traverse((o) => {
      if (!o.isMesh) return;
      part(spin, baked(o, turn.clone().multiply(o.matrixWorld)).translate(-pos.x, -pos.y, -pos.z), material(o.material));
    });
  }
  const [fl, fr, rl, rr] = wheels;
  fit(index, {
    base: (rl.z0 + rr.z0 - fl.z0 - fr.z0) / 2,
    track: (Math.abs(fl.x0 - fr.x0) + Math.abs(rl.x0 - rr.x0)) / 2,
    radius: (fl.y0 + fr.y0 + rl.y0 + rr.y0) / 4
  });
  model.traverse((o) => {
    if (!o.isMesh) return;
    for (let a = o; a; a = a.parent) if (a.name.startsWith('wheel_')) return;
    part(hull, baked(o, turn.clone().multiply(o.matrixWorld)), material(o.material));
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
export async function vehicle(index, detail = true) {
  const key = index + ':' + detail;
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
