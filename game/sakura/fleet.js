import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset, data } from './resources.js';
import { T, V, scene, color } from './world.js';
import { part, cyl, shadowTex } from './parts.js';
import { enamel, importVehicle } from './motors.js';
export const names = [
  'AE86 Black Limited',
  'BMW M3 E96',
  'Silvia S14',
  'Skyline R34',
  'RX-7 FD',
  'MX-5 NA',
  'RX-7 FC',
  '911 Turbo 930',
  'AE86 Trueno',
  'Silvia S15 · Test'
];
const files = ['ae-black', 'bmw-m3', 's14', 'r34', 'rx7', 'mx5', 'fc', 'p930', 'ae86', 's15-test'];
const colours = [0, 0, 0xf6e6f4, 0x3371e3, 0xff9634, 0xf33b61, 0x5ac1bf, 0xcac0ff, 0xe3dbce, 0xc0e465];
const cache = new Map();
async function stock(index, detail) {
  const loader = new GLTFLoader();
  loader.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  const url = asset('assets/cars/' + files[index] + (detail ? '-hi' : '') + '.glb');
  const model = (await loader.loadAsync(url)).scene;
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
  const paint = enamel(colours[index]),
    glass = enamel(0x282039, true);
  const shiny = [paint, glass],
    lamps = [],
    lights = [],
    wheels = [];
  let turn = new T.Matrix4().makeRotationY(Math.PI);
  let front = model.getObjectByName('wheel_fl').getWorldPosition(new V());
  if (front.z < 0) turn.identity();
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
      const geo = o.geometry.clone().applyMatrix4(turn.clone().multiply(o.matrixWorld)).translate(-pos.x, -pos.y, -pos.z);
      part(spin, geo, index === 8 ? o.material : rubber);
    });
    if (index !== 8) {
      let disc = new T.MeshPhongMaterial({ color: 0x736776, side: T.DoubleSide });
      wheel.rotor = disc;
      cyl(spin, disc, 0.166, 0.024, 0, 0, 0);
      const edge = new T.TorusGeometry(pos.y * 0.686, 0.012, 6, 32).rotateY(Math.PI / 2);
      const rim = new T.MeshPhongMaterial({ color: 0xefdacd, shininess: 54 });
      const width = new T.Box3().setFromObject(spin).getSize(new V()).x;
      let x = wheel.side * (width * 0.49 + 0.006);
      part(spin, edge, rim, x);
      for (let i = 0; i < 3; i++)
        part(spin, new T.BoxGeometry(0.014, 0.034, pos.y * 1.33), rim, x).rotation.x = (i * Math.PI) / 3;
    }
  }
  model.traverse((o) => {
    if (!o.isMesh) return;
    for (let a = o; a; a = a.parent) if (a.name.startsWith('wheel_')) return;
    const geo = o.geometry.clone().applyMatrix4(turn.clone().multiply(o.matrixWorld));
    let key = o.material.name,
      mat = o.material;
    if (key.startsWith('rubber') || key.startsWith('plastic')) mat = rubber;
    if (key.startsWith('paint')) mat = paint;
    if (key.startsWith('glass')) mat = glass;
    if (/(lamp|light)_rear/.test(key)) {
      mat = new T.MeshPhongMaterial({ color: 0xff2944, emissive: 0xff0529, side: T.DoubleSide });
      lamps.push(mat);
    }
    if (/(lamp|light)_front/.test(key))
      mat = new T.MeshPhongMaterial({ color: 0xffecdf, emissive: 0xffc798, emissiveIntensity: 0.47 });
    part(hull, geo, mat);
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
      index < 2
        ? data('assets/cars/' + files[index] + '.json').then((pack) => importVehicle(index, pack))
        : stock(index, detail)
    );
  try {
    return await cache.get(key);
  } catch (e) {
    cache.delete(key);
    throw e;
  }
}
