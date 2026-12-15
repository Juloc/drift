// Use the very same planting plan as the phone and the loading fallback.
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { T, sections } from './world.js';
import { loadRoadside, scatter } from '../kit/roadside/roadside.js';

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
  sections.forEach(({ group }) => {
    const { near, far, roadside: { trees, low } } = group.userData;
    for (const level of [near, far]) {
      for (const mesh of level.children) {
        if (mesh.userData.keep === undefined) continue;
        mesh.count = mesh.userData.keep;
        mesh.visible = mesh.count > 0;
      }
    }
    if (trees.length) group.add(scatter(T, kit, trees));
    if (low.length) near.add(scatter(T, kit, low));
  });
}
