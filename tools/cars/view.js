// A plain page to check one imported car by eye or by screenshot.
//   view.html?file=/game/assets/cars/real/s13.glb&view=front|rear|side|top|low&wheels=1&roles=1&env=0
// wheels=1 marks the wheel nodes with small axes (fl red, fr green, rl blue, rr yellow balls);
// roles=1 paints the materials the game replaces in loud colours, to check a config.
import * as T from '../../vendor/three/three.module.js';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from '../../vendor/three/addons/environments/RoomEnvironment.js';

const query = new URLSearchParams(location.search);
const file = query.get('file') || '/game/assets/cars/real/s13.glb';
const facts = document.getElementById('facts');
const renderer = new T.WebGLRenderer({ canvas: document.getElementById('stage'), antialias: true });
renderer.setPixelRatio(1);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
const scene = new T.Scene();
scene.background = new T.Color(0xc9ccd1);
if (query.get('env') !== '0') {
  scene.environment = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;
}
scene.add(new T.HemisphereLight(0xffffff, 0x8a8f99, 0.8));
const sun = new T.DirectionalLight(0xffffff, 1.8);
sun.position.set(4, 7, 5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
scene.add(sun);
const ground = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshStandardMaterial({ color: 0xa9adb3, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const grid = new T.GridHelper(10, 10, 0x666a70, 0x8f949b);
grid.position.y = 0.002;
scene.add(grid);

const camera = new T.PerspectiveCamera(32, 1, 0.1, 100);
// The car's front is at +z. Each view is a place for the camera, in car lengths.
const views = { front: [-0.85, 0.42, 1.25], rear: [0.85, 0.42, -1.25], side: [-1.7, 0.25, 0], top: [0.001, 2.2, 0], low: [-0.6, 0.12, 1.4] };
const loud = [[/^paint/, 0xff00c8], [/^glass/, 0x00d5ff], [/^(rubber|plastic)/, 0x222222], [/(lamp|light)_rear/, 0xff0000], [/(lamp|light)_front/, 0xffff00]];

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

new GLTFLoader().load(file, (gltf) => {
  const car = gltf.scene;
  scene.add(car);
  car.updateMatrixWorld(true);
  let triangles = 0, meshes = 0;
  const names = new Set();
  car.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    triangles += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3;
    o.castShadow = true;
    names.add(o.material.name);
    if (query.get('roles') === '1') {
      const hit = loud.find(([test]) => test.test(o.material.name));
      o.material = new T.MeshLambertMaterial({ color: hit ? hit[1] : 0xdddddd, side: T.DoubleSide });
    }
  });
  const box = new T.Box3().setFromObject(car), size = box.getSize(new T.Vector3());
  const lines = [file, triangles + ' triangles, ' + meshes + ' meshes, ' + names.size + ' materials',
    'size x ' + size.x.toFixed(3) + ' y ' + size.y.toFixed(3) + ' z ' + size.z.toFixed(3) + ', lowest y ' + box.min.y.toFixed(3)];
  const marks = { fl: 0xff2020, fr: 0x20c020, rl: 0x2040ff, rr: 0xffd000 };
  for (const side in marks) {
    const node = car.getObjectByName('wheel_' + side);
    if (!node) { lines.push('wheel_' + side + ' MISSING'); continue; }
    const p = node.getWorldPosition(new T.Vector3());
    lines.push('wheel_' + side + ' x ' + p.x.toFixed(3) + ' y ' + p.y.toFixed(3) + ' z ' + p.z.toFixed(3));
    if (query.get('wheels') !== '1') continue;
    const axes = new T.AxesHelper(0.45);
    axes.material.depthTest = false;
    axes.renderOrder = 10;
    const ball = new T.Mesh(new T.SphereGeometry(0.05), new T.MeshBasicMaterial({ color: marks[side], depthTest: false }));
    ball.renderOrder = 11;
    ball.position.x = Math.sign(p.x) * 0.2;
    axes.add(ball);
    axes.position.copy(p);
    scene.add(axes);
  }
  facts.textContent = lines.join('\n');
  const at = views[query.get('view')] || views.front, reach = Math.max(size.z, 3) * 1.05;
  camera.position.set(at[0] * reach, at[1] * reach + size.y * 0.4, at[2] * reach);
  camera.lookAt(0, size.y * 0.42, 0);
  renderer.setAnimationLoop(() => renderer.render(scene, camera));
  document.title = 'ready';
}, undefined, (error) => {
  facts.textContent = 'could not load ' + file + '\n' + error;
  document.title = 'failed';
});
