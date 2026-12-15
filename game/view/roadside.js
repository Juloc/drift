// The pass's roadside from the delivered kit (kit/roadside, models in assets/roadside): its cherries and pines take
// the places of the pass's own simple ones, a part of the shrubs becomes its bushes, and now and then a stone lantern
// or a group of rocks stands between them. Everything stands where the pass already planted something (world.js
// `plants`), so nothing floats, and every player sees the same. A phone keeps the simple plants.
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { T, V, sections } from './world.js';
import { loadRoadside, scatter } from '../kit/roadside/roadside.js';
import { spotsOf } from './roadside-plan.js';

// Pictures inside a model go through ordinary images: the app's content policy forbids blob: fetches (as in fleet.js).
function loader() {
  const l = new GLTFLoader();
  l.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  return l;
}

export async function dressRoadside() {
  const kit = await loadRoadside(T, loader(), new URL('../assets/roadside/', import.meta.url));
  const at = new V(),
    size = new V(),
    turn = new T.Quaternion(),
    euler = new T.Euler();
  sections.forEach(({ group }, n) => {
    const { near, far, plants = [] } = group.userData;
    const list = plants.flatMap(({ kind, mats }) =>
      mats.map((m) => {
        m.decompose(at, turn, size);
        return { kind, x: at.x, y: at.y, z: at.z, rotation: euler.setFromQuaternion(turn, 'YXZ').y, height: size.y, width: size.x };
      })
    );
    const { trees, low } = spotsOf(list, n);
    for (const level of [near, far]) for (const mesh of level.children) if (mesh.userData.kind === 'cherry' || mesh.userData.kind === 'pine') mesh.visible = false;
    if (trees.length) group.add(scatter(T, kit, trees));
    if (low.length) near.add(scatter(T, kit, low));
  });
}
