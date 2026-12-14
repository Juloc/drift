// The hand-made part models of game/assets/parts (docs/ASSETS.md): rims, calipers, tips, wings, skirt, diffuser,
// arch. A model is fetched the first time a build asks for it; until it is there, and if it never comes, the
// part is made in code (wheels.js, body.js, pipes.js). A loaded model is kept as plain arrays, one group per
// material name, so shape.js can scale it, set it on the car's anchors and colour it like any other part.
//
//   model(name) -> null (not there yet, or failed), or [{ material, position, color (or null), index }]
//   version     counts up whenever a model arrives or fails: fit.js builds the parts again then
import { GLTFLoader } from '../../../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset } from '../../resources.js';
import { T } from '../../world.js';

const loaded = new Map(),
  asked = new Set();
let count = 0;
export const version = () => count;

function groups(scene) {
  const list = [],
    p = new T.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry,
      a = g.attributes.position,
      position = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) p.fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld).toArray(position, i * 3);
    const c = g.attributes.color,
      color = c ? Float32Array.from({ length: a.count * 3 }, (_, i) => c.getComponent((i / 3) | 0, i % 3)) : null,
      index = g.index ? Array.from(g.index.array) : Array.from({ length: a.count }, (_, i) => i);
    list.push({ material: o.material.name, position, color, index });
  });
  return list;
}
export function model(name) {
  if (loaded.has(name)) return loaded.get(name);
  if (!asked.has(name)) {
    asked.add(name);
    new GLTFLoader()
      .loadAsync(asset('assets/parts/' + name + '.glb'))
      .then((file) => loaded.set(name, groups(file.scene)))
      .catch(() => loaded.set(name, null)) // the code-made part stays
      .finally(() => count++);
  }
  return null;
}
