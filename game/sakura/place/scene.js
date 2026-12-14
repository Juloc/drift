// A built place on the screen: the triangle lists of place/build.mjs as meshes with the pass's own materials (the
// road's shader, the lit land, the glowing signs), the pass's trees as instances in the season's colours, and the
// lamps' glow as one cloud of points. One place is a handful of meshes a chunk of road, so a phone draws it.
import { T, V, scene, camera, terrain, unlit, pavement, plant, scatter, radial } from '../world.js';
import { moodRoad } from './mood.js';

// The road: the pass's texture and shader, with the mood's numbers (mood.js keeps them current).
let roadMaterial = null;
const road = () =>
  (roadMaterial ??= moodRoad(
    new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { tex: pavement.uniforms.tex }, vertexShader: pavement.vertexShader, fragmentShader: pavement.fragmentShader })
  ));
const glowTex = radial([
  [0, '#fff'],
  [0.11, '#ffffffa8'],
  [0.34, '#ffffff4d'],
  [1, '#ffffff00']
]);

function mesh(soup, material, parent) {
  if (!soup.p.length) return null;
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(soup.p, 3));
  if (soup.c.length) g.setAttribute('color', new T.Float32BufferAttribute(soup.c, 3));
  if (soup.u.length) g.setAttribute('uv', new T.Float32BufferAttribute(soup.u, 2));
  if (material.isMeshLambertMaterial) g.computeVertexNormals();
  const m = new T.Mesh(g, material);
  parent.add(m);
  return m;
}

/**
 * The world of build()'s answer `W` in the mood `m` (mood-plan's numbers). Gives `root`, `stream()` (once a
 * picture: full trees near the camera, light ones further off), `height(x, z)` of the land and `dispose()`.
 */
export function raise(W, m) {
  const root = new T.Group(),
    made = [], // geometries and materials of this place alone
    // Leaves in the season's colour: a tint over the trees' own colours and, for snow, a light of their own.
    leaves = (tint, glow) => {
      const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true, color: tint, emissive: glow });
      made.push(mat);
      return mat;
    },
    plain = m.leaf === 0xffffff && !m.leafGlow,
    cherryLeaves = plain ? terrain : leaves(m.leaf, m.leafGlow),
    pineLeaves = m.snow ? leaves(0xa9b4c4, 0x3c434d) : terrain;
  const groups = W.chunks.map((c) => {
    const group = new T.Group();
    mesh(c.road, road(), group);
    const lit = mesh(c.solid, terrain, group);
    if (lit) lit.castShadow = lit.receiveShadow = true;
    mesh(c.flat, unlit, group);
    root.add(group);
    return { group, centre: new V(...c.centre), woods: [] };
  });
  // Trees: the pass's own models, each kind and form once a chunk, near and far.
  const sorted = new Map();
  for (const t of W.trees) {
    const key = t.chunk + t.kind;
    if (!sorted.has(key)) sorted.set(key, { chunk: t.chunk, kind: t.kind, batch: {} });
    plant(sorted.get(key).batch, t.kind, new V(t.x, t.y, t.z), t.h, t.h, t.h, t.spin);
  }
  for (const { chunk, kind, batch } of sorted.values()) {
    const wood = new T.Group(),
      material = kind === 'cherry' ? cherryLeaves : pineLeaves;
    scatter(batch, wood);
    if (material !== terrain) wood.traverse((o) => o.isMesh && (o.material = material));
    groups[chunk].group.add(wood);
    groups[chunk].woods.push(wood);
  }
  for (const tile of W.tiles) {
    const land = mesh(tile, terrain, root);
    if (land) land.receiveShadow = true;
  }
  // The lamps' glow: small and large, each one cloud of points.
  for (const large of [false, true]) {
    const list = W.glows.filter((g) => g[3] > 2 === large);
    if (!list.length) continue;
    const g = new T.BufferGeometry(),
      tint = new T.Color();
    g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap((p) => p.slice(0, 3)), 3));
    g.setAttribute('color', new T.Float32BufferAttribute(list.flatMap((p) => tint.set(p[4]).toArray()), 3));
    const mat = new T.PointsMaterial({ map: glowTex, size: large ? 3.4 : 1.2, vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: large ? 0.5 : 0.62 });
    made.push(mat);
    root.add(new T.Points(g, mat));
  }
  root.visible = false;
  scene.add(root);
  return {
    root,
    height: W.height,
    stream() {
      for (const c of groups) {
        const near = c.centre.distanceTo(camera.position) < 85;
        for (const wood of c.woods) {
          wood.userData.near.visible = near;
          wood.userData.far.visible = !near;
        }
      }
    },
    dispose() {
      scene.remove(root);
      // the trees' shapes are the pass's own and stay; everything else was made for this place
      root.traverse((o) => {
        if (o.geometry && !o.isInstancedMesh) o.geometry.dispose();
        if (o.isInstancedMesh) o.dispose();
      });
      for (const mat of made) mat.dispose();
    }
  };
}
