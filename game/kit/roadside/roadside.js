// All geometry and materials belong to the loaded kit. A scatter group owns
// only its instance buffers, so multiple sections can reuse the same kit.
const kinds = ['sakura-a', 'sakura-b', 'pine-a', 'bush-grass', 'rocks', 'stone-lantern'];

export async function loadRoadside(T, loader, base = new URL('./roadside/', import.meta.url)) {
  const dir = String(base).replace(/\/+$/, '');
  const prefix = /(^|\/)environment$/.test(dir) ? dir + '/roadside' : dir;
  const geometries = new Set(), materials = new Set();
  const kit = Object.create(null);
  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    geometries.clear();
    materials.clear();
    for (const kind of kinds) delete kit[kind];
  }
  Object.defineProperty(kit, 'dispose', {value: dispose});
  const results = await Promise.allSettled(kinds.map(async kind => {
    const {scene} = await loader.loadAsync(prefix + '/' + kind + '.glb');
    scene.updateMatrixWorld(true);
    const parts = [];
    scene.traverse(mesh => {
      if (!mesh.isMesh) return;
      const {geometry, material} = mesh;
      geometries.add(geometry);
      if (Array.isArray(material)) {
        material.forEach(m => materials.add(m));
        throw new Error('Expected one material per primitive in ' + kind);
      }
      materials.add(material);
      mesh.castShadow = mesh.receiveShadow = true;
      parts.push({geometry, material, local: new T.Matrix4().copy(mesh.matrixWorld)});
    });
    if (!parts.length) throw new Error('Missing mesh in ' + kind);
    return parts;
  }));
  const failed = results.find(item => item.status === 'rejected');
  if (failed) {
    dispose();
    throw failed.reason;
  }
  kinds.forEach((kind,i) => { kit[kind] = results[i].value; });
  return kit;
}

export function scatter(T, kit, spots) {
  const group = new T.Group();
  group.name = 'roadside';
  const byKind = new Map();
  const up = new T.Vector3(0, 1, 0), pos = new T.Vector3(), size = new T.Vector3();
  const yaw = new T.Quaternion(), matrix = new T.Matrix4();
  for (const spot of spots) {
    const {kind, x, y, z, rotation = 0, scale = 1} = spot;
    if (!kinds.includes(kind) || !kit[kind]) throw new RangeError('Unknown or unloaded roadside kind: ' + kind);
    if (![x, y, z, rotation, scale].every(Number.isFinite) || scale <= 0) {
      throw new RangeError('Invalid placement for ' + kind);
    }
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind).push(spot);
  }
  for (const [kind, placements] of byKind) {
    for (const {geometry,material,local} of kit[kind]) {
      const batch = new T.InstancedMesh(geometry,material,placements.length);
      batch.name = kind + '_' + material.name;
      batch.castShadow = batch.receiveShadow = true;
      placements.forEach(({x, y, z, rotation = 0, scale = 1}, i) => {
        matrix.compose(pos.set(x,y,z), yaw.setFromAxisAngle(up, rotation), size.setScalar(scale));
        batch.setMatrixAt(i, matrix.multiply(local));
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingBox();
      batch.computeBoundingSphere();
      group.add(batch);
    }
  }
  let disposed = false;
  group.dispose = () => {
    if (disposed) return;
    disposed = true;
    group.removeFromParent();
    for (const child of group.children) if (child.isInstancedMesh) child.dispose();
    group.clear();
  };
  return group;
}
