// A built place on the screen: the triangle lists of place/build.mjs as meshes with the pass's own materials (the
// road's shader, the lit land, the glowing signs), the pass's trees as instances in the season's colours, and the
// lamps' glow as one cloud of points. One place is a handful of meshes a chunk of road, so a phone draws it.
import { T, V, scene, camera, terrain, unlit, pavement, plant, scatter, radial } from '../world.js';
import { createWater } from '../../kit/harbour/water.js';
import { bearing } from '../dome.js';
import { moodRoad, shadeRoad } from './mood.js';
import { plantVerge } from '../../kit/materials/pass-light.js';
import { PROPS } from '../../sim/place/build.mjs';
import { GLTFLoader } from '../../../vendor/three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from '../../../vendor/three/addons/utils/BufferGeometryUtils.js';

// The models round a place (game/assets/props/, a near one and a lighter one in far/), each loaded once and only
// when a place sets it up. A model becomes one shape a material (it has three at most: coat, alloy, lit), so a kind
// of model is at most three draw calls near and three far, however many of it stand there.
// The app's content policy forbids blob: addresses, so a loader reads pictures as plain images (as fleet.js does).
const loader = () => {
  const l = new GLTFLoader();
  l.register((parser) => {
    parser.textureLoader = new T.TextureLoader(parser.options.manager);
    return { name: 'drift_plain_images' };
  });
  return l;
};
const models = new Map();
function model(name, far) {
  const key = (PROPS[name].harbour ? 'harbour/' : far ? 'props/far/' : 'props/') + name;
  if (!models.has(key))
    models.set(
      key,
      loader().loadAsync(new URL(`../../assets/${key}.glb`, import.meta.url).href).then((file) => {
        const by = new Map();
        file.scene.updateMatrixWorld(true);
        file.scene.traverse((o) => {
          if (!o.isMesh) return;
          const from = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone(),
            g = new T.BufferGeometry(),
            n = from.attributes.position.count,
            colour = new Float32Array(n * 3).fill(1),
            c = from.attributes.color;
          g.setAttribute('position', from.attributes.position);
          g.setAttribute('normal', from.attributes.normal);
          for (let i = 0; c && i < n; i++) colour.set([c.getX(i), c.getY(i), c.getZ(i)], i * 3);
          g.setAttribute('color', new T.BufferAttribute(colour, 3));
          g.applyMatrix4(o.matrixWorld);
          if (!by.has(o.material)) by.set(o.material, []);
          by.get(o.material).push(g);
        });
        return [...by].map(([material, list]) => ({ material, geometry: list.length > 1 ? mergeGeometries(list) : list[0] }));
      })
    );
  return models.get(key);
}
// The pack's trees for the roadside (the lighter models: they stand there by the hundred), each loaded once.
const woods = new Map();
const wood = (name) => {
  if (!woods.has(name)) woods.set(name, loader().loadAsync(new URL(`../../assets/props/far/${name}.glb`, import.meta.url).href).then((file) => file.scene));
  return woods.get(name);
};
const STRETCH = 160; // metres of road that are one piece of roadside (one set of instances, left out when not in the picture)
const NEAR = 34, // metres (and the model's own size) inside which the near model is shown
  SEEN = 330, // metres over the ground beyond which a model is not drawn
  frustum = new T.Frustum(),
  view = new T.Matrix4(),
  ball = new T.Sphere(),
  turn = new T.Object3D(),
  dye = new T.Color();
let snowTex = null;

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
export function raise(W, m, repaint = () => {}) {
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
  let gone = false,
    tick = 0;
  let water;
  if (W.harbour) {
    const { bounds: [x0, z0, x1, z1], level } = W.harbour;
    const night = m.time === 'night';
    water = createWater(T, {
      width: x1 - x0 + 720, length: z1 - z0 + 720, level,
      quality: globalThis.matchMedia?.('(pointer: coarse)').matches ? 'low' : 'high'
    });
    water.mesh.position.set((x0 + x1) / 2, level, (z0 + z1) / 2);
    water.setMood({
      sky: new T.Color(m.top), horizon: new T.Color(m.low),
      deep: new T.Color(0x104a62).lerp(new T.Color(m.hill), 0.28).multiplyScalar(night ? 0.1 : 1),
      sunColor: new T.Color(m.sun).multiplyScalar(night ? 0.11 : m.rain ? 0.08 : m.power / 2.7),
      sunDirection: new V(Math.sin(bearing), m.lift, -Math.cos(bearing)).normalize(),
      wind: m.rain ? 0.86 : 0.43
    });
    root.add(water.mesh);
  }
  const groups = W.chunks.map((c) => {
    const group = new T.Group();
    const way = mesh(c.road, road(), group);
    if (way) shadeRoad(way); // real shadows on the road
    const lit = mesh(c.solid, terrain, group);
    if (lit) lit.castShadow = lit.receiveShadow = true;
    mesh(c.flat, unlit, group);
    root.add(group);
    return { group, centre: new V(...c.centre), woods: [] };
  });
  // Trees: the pass's own models, each kind and form once a chunk, near and far.
  const sorted = new Map();
  for (const t of W.verge ? [] : W.trees) { // a place with a planted roadside has the pack's trees instead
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
  // In winter the land carries the snow picture (a metre is a tenth of it), under its own colours.
  let ground = terrain;
  if (m.snow && W.tiles.some((t) => t.u.length)) {
    if (!snowTex) {
      snowTex = new T.TextureLoader().load(new URL('../../assets/tex/snow-ground.png', import.meta.url).href);
      snowTex.wrapS = snowTex.wrapT = T.RepeatWrapping;
      snowTex.colorSpace = T.SRGBColorSpace;
      snowTex.anisotropy = 4;
    }
    ground = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, map: snowTex, color: 0xf4f6fb });
    // the picture twice, at two sizes and turned, so that its repeat does not show from a distance
    ground.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        'vec2 uvB=mat2(.829,.559,-.559,.829)*vMapUv*.193+.37;vec4 snowA=texture2D(map,vMapUv);vec4 snowB=texture2D(map,uvB);vec4 snowC=texture2D(map,uvB*.21);diffuseColor.rgb*=mix(snowA.rgb,snowB.rgb,.55)*(.82+.3*snowC.g);' + (water ? 'diffuseColor.rgb=mix(vec3(1.), diffuseColor.rgb, .32);' : '')
      );
    };
    made.push(ground);
  }
  for (const tile of W.tiles) {
    const land = mesh(tile, ground, root);
    if (land) land.receiveShadow = true;
  }
  // The roadside: the pack's plantVerge strews bushes, stones and trees behind both edges, a stretch at a time.
  // In autumn and winter the trees get the season's colour on a copy of their materials; the models stay as they are.
  const verges = [];
  if (W.verge)
    Promise.all([wood('pine'), wood('sakura')]).then(
      ([pine, sakura]) => {
        if (gone) return;
        const dress = (model, tint, glow) => {
          if (plain && !m.snow) return model;
          const copy = model.clone(true);
          copy.traverse((o) => {
            if (!o.isMesh) return;
            o.material = o.material.clone();
            o.material.color.set(tint);
            o.material.emissive?.set(glow);
            made.push(o.material);
          });
          return copy;
        };
        const models = { pine: dress(pine, m.snow ? 0xb4bfce : 0xffffff, m.snow ? 0x30363f : 0x000000), sakura: dress(sakura, m.leaf, m.leafGlow) };
        for (let from = 0, k = 0; from < W.layout.line.length; from += STRETCH, k++) {
          const v = plantVerge(T, root, models, (s, side, offset) => W.verge(from + s, side, offset), { length: STRETCH, seed: 34 + k * 7 + (W.layout.place.id | 0) });
          const pts = W.layout.line.pts,
            at = pts[Math.min(pts.length - 1, Math.round((from + STRETCH / 2) / W.layout.line.step))];
          v.centre = new V(at.x, at.y, at.z);
          if (m.snow) v.root.traverse((o) => o.isInstancedMesh && (o.name === 'bush' || o.name === 'rock') && o.material.color.set(o.name === 'bush' ? 0x6d7a70 : 0x8c8a99));
          verges.push(v);
        }
      },
      (e) => console.warn('roadside', e)
    );
  // The models round the place: every kind as instances, near and far; which of them a picture shows is set in
  // stream(). They come when they are loaded; the place is driven meanwhile.
  const kinds = new Map();
  for (const p of [...(W.props || []), ...(W.harbour?.props || [])]) {
    if (!kinds.has(p.model)) kinds.set(p.model, { list: [], near: null, far: null });
    const half = PROPS[p.model].high / 2;
    const centre = p.y + (p.model === 'quay-wall' ? -half : half);
    kinds.get(p.model).list.push({ ...p, at: new V(p.x, centre, p.z), size: Math.hypot(p.r, half) });
  }
  for (const [name, kind] of kinds)
    // The harbour kit has one compact geometry per material at both distances.
    for (const far of PROPS[name].harbour ? [true] : [false, true])
      model(name, far).then(
        (parts) => {
          if (gone) return;
          kind[far ? 'far' : 'near'] = parts.map(({ geometry, material }) => {
            if (material.emissive && material.name === 'lit') material.emissiveIntensity = m.lamps > 0 ? 1.7 : 0.3;
            const mesh = new T.InstancedMesh(geometry, material, kind.list.length);
            mesh.name = name;
            mesh.receiveShadow = !!water;
            mesh.castShadow = !!water && !far && !globalThis.matchMedia?.('(pointer: coarse)').matches;
            mesh.count = 0;
            mesh.frustumCulled = false; // stream() leaves out what is not in the picture
            mesh.userData.dyed = material.name === 'coat' && kind.list.some((p) => p.tint !== 0xffffff);
            root.add(mesh);
            return mesh;
          });
          if (water) {
            repaint(); // also show late models on the still starting grid
          }
        },
        (e) => console.warn('model', name, e) // a model that does not load is left out; the place is driven without it
      );
  const sort = () => {
    camera.updateMatrixWorld();
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(view);
    for (const kind of kinds.values()) {
      const n = [0, 0];
      for (const p of kind.list) {
        const d = p.at.distanceTo(camera.position);
        if (Math.hypot(p.x - camera.position.x, p.z - camera.position.z) > SEEN) continue; // over the ground, so a look from above shows them
        ball.set(p.at, p.size);
        if (!frustum.intersectsSphere(ball)) continue;
        const q = d < NEAR + p.size && kind.near ? 0 : 1,
          meshes = q ? kind.far : kind.near;
        if (!meshes) continue;
        turn.position.set(p.x, p.y, p.z);
        turn.rotation.set(0, p.yaw, 0);
        turn.scale.set(p.scale ?? 1, 1, 1);
        turn.updateMatrix();
        for (const mesh of meshes) {
          mesh.setMatrixAt(n[q], turn.matrix);
          if (mesh.userData.dyed) mesh.setColorAt(n[q], dye.set(p.tint));
        }
        n[q]++;
      }
      for (const [q, meshes] of [kind.near, kind.far].entries())
        for (const mesh of meshes || []) {
          mesh.count = n[q];
          mesh.instanceMatrix.needsUpdate = true;
          if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        }
    }
  };
  // Reuse the two lamp batches. The apron lamps stand higher than street lamps.
  const glows = W.glows.slice();
  if (water && m.lamps > 0) {
    for (const p of kinds.get('harbour-lamp')?.list || [])
      glows.push([p.x, p.y + 8.3, p.z, 3.4, 0xffc475, p.y]);
  }
  // The lamps' glow: small and large, each one cloud of points.
  for (const large of [false, true]) {
    const list = glows.filter((g) => g[3] > 2 === large);
    if (!list.length) continue;
    const g = new T.BufferGeometry(),
      tint = new T.Color();
    g.setAttribute('position', new T.Float32BufferAttribute(list.flatMap((p) => p.slice(0, 3)), 3));
    g.setAttribute('color', new T.Float32BufferAttribute(list.flatMap((p) => tint.set(p[4]).toArray()), 3));
    const mat = new T.PointsMaterial({ map: glowTex, size: large ? 3.4 : 1.2, vertexColors: true, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: large ? 0.5 : 0.62 });
    made.push(mat);
    root.add(new T.Points(g, mat));
  }
  // ?stats=1: what stands there and what the last picture showed of it, for a test to read
  if (new URLSearchParams(location.search).get('stats')) globalThis.placeProbe = () => JSON.stringify({ props: (W.props || []).length, kinds: [...kinds].map(([k, v]) => [k, v.list.length, v.near?.[0].count ?? -1, v.far?.[0].count ?? -1]), verges: verges.length });
  // Light pools share one mesh. At the quay, follow the slope and stop at the edge.
  const lit = glows.filter((g) => g[3] > 2);
  if (lit.length && m.lamps > 0) {
    const p = [],
      u = [],
      R = 6.5;
    for (const [x, y, z, , , foot] of lit) {
      if (foot !== undefined) {
        const { bounds: [x0, z0, x1, z1], height } = W.harbour;
        const vertex = (i, j) => {
          const a = Math.min(x1, Math.max(x0, x + (i - 2) * 2.4));
          const b = Math.min(z1, Math.max(z0, z + (j - 2) * 2.4));
          p.push(a, height(a, b) + 0.08, b);
          u.push(0.5 + (a - x) / 9.6, 0.5 + (b - z) / 9.6);
        };
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          vertex(i, j);
          vertex(i, j + 1);
          vertex(i + 1, j + 1);
          vertex(i, j);
          vertex(i + 1, j + 1);
          vertex(i + 1, j);
        }
        continue;
      }
      const h = y - 4.9;
      p.push(x - R, h, z - R, x - R, h, z + R, x + R, h, z + R, x - R, h, z - R, x + R, h, z + R, x + R, h, z - R);
      u.push(0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(u, 2));
    const mat = new T.MeshBasicMaterial({ map: glowTex, color: 0xffb060, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.55, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, fog: false });
    made.push(mat);
    const pools = new T.Mesh(g, mat);
    pools.renderOrder = 2;
    root.add(pools);
  }
  root.visible = false;
  scene.add(root);
  return {
    root,
    height: W.height,
    stream() {
      water?.update(performance.now() * 0.001);
      if (kinds.size && (water || tick++ % 4 === 0)) sort();
      for (const v of verges) v.root.visible = Math.hypot(v.centre.x - camera.position.x, v.centre.z - camera.position.z) < 300;
      for (const c of groups) {
        const near = c.centre.distanceTo(camera.position) < 85;
        for (const wood of c.woods) {
          wood.userData.near.visible = near;
          wood.userData.far.visible = !near;
        }
      }
    },
    dispose() {
      gone = true;
      water?.dispose();
      for (const v of verges) v.dispose();
      scene.remove(root);
      // the trees' shapes are the pass's own and stay; everything else was made for this place
      root.traverse((o) => {
        if (o.geometry && !o.isInstancedMesh) o.geometry.dispose(); // the models' shapes stay too, for the next place
        if (o.isInstancedMesh) o.dispose();
      });
      for (const mat of made) mat.dispose();
    }
  };
}
