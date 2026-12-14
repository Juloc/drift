// A stand-in for game/sakura/world.js in node tests (sakura-meet-place.test.mjs): the real file opens a WebGL picture and
// builds the whole pass when it is loaded, so a builder of a place cannot be loaded beside it. This one gives the same names
// with the same shapes of geometry: three.js itself is the real one, a Batch makes a real mesh, and what is planted or lit
// is written down in `seen`, so a test can look at every number a builder hands over.
import * as T from '../../../vendor/three/three.module.js';

const V = T.Vector3;
const { PI, sin, cos, abs, max, min } = Math;
const TAU = PI * 2;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v));
const mix = (a, b, t) => a + (b - a) * t;

/** What the builders handed to the world's helpers: plants (kind, place, sizes) and glows (place, size). */
const seen = { plants: [], glows: [] };

const scene = new T.Group(),
  camera = { position: new V() },
  renderer = { capabilities: { getMaxAnisotropy: () => 1 } },
  terrain = { vertexColors: true },
  unlit = { vertexColors: true, isMeshBasicMaterial: true },
  pavement = { vertexColors: true };

class Batch {
  constructor() {
    this.p = [];
    this.u = [];
  }
  tri(a, b, c, tint, uv) {
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    if (uv) this.u.push(...uv);
  }
  quad(a, b, c, d, k, uv) {
    this.tri(a, b, d, k, uv && [0, uv[0], 1, uv[0], 0, uv[1]]);
    this.tri(b, c, d, k, uv && [1, uv[0], 1, uv[1], 0, uv[1]]);
  }
  make(parent) {
    if (!this.p.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    if (this.u.length) g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    const m = new T.Mesh(g, new T.MeshBasicMaterial());
    parent.add(m);
    return m;
  }
}
// A tube from `start` to `end`, as the world's own: the same points, so a tube of no length or along a bad line shows.
function trunk(b, start, end, r1, r2, k, n = 6) {
  const dir = end.clone().sub(start).normalize(),
    u = new V(0, 0, 1).cross(dir).normalize(),
    v = dir.clone().cross(u);
  let a, d;
  for (let j = 0; j <= n; j++) {
    const offset = u.clone().multiplyScalar(cos((j * TAU) / n)).addScaledVector(v, sin((j * TAU) / n));
    const p = start.clone().addScaledVector(offset, r1),
      q = end.clone().addScaledVector(offset, r2);
    if (j) b.quad(a, p, q, d, k);
    a = p;
    d = q;
  }
}
function plant(b, kind, pos, w, h, d, spin = 0) {
  seen.plants.push({ kind, at: pos.toArray(), size: [w, h, d], spin });
}
function scatter(b, group) {
  const near = new T.Group(),
    far = new T.Group();
  group.add(near, far);
  group.userData = { near, far };
}
function glow(parent, pos, size) {
  seen.glows.push({ at: pos.toArray(), size });
  const mark = new T.Object3D();
  mark.position.copy(pos);
  parent.add(mark);
  return mark;
}
const railProfile = [
  [0.42, 0, 0.622, 0.018, 0],
  [0.622, 0.018, 0.89, -0.14, 0]
];
function railPost(b, at) {
  trunk(b, at(0.1, -0.13), at(0.1, 0.84), 0.108, 0.113, 0, 9);
  trunk(b, at(-0.061, 0.696), at(-0.098, 0.696), 0.029, 0.025, 0, 8);
}
function railLamp(flat, q) {
  flat.quad(q(-0.148, 0.863, -0.164), q(0.129, 0.863, -0.164), q(0.129, 0.863, 0.156), q(-0.148, 0.863, 0.156), 0);
  flat.quad(q(-0.124, 1.1, -0.125), q(0.106, 1.1, -0.125), q(0.106, 1.1, 0.118), q(-0.124, 1.1, 0.118), 0);
}

/** A page with a canvas one can draw on without a picture coming out of it (the sign sheets are drawn that way). */
export function fakePage() {
  const pen = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? () => ({ width: 10 }) : () => pen), set: (o, k, v) => ((o[k] = v), true) });
  return { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) };
}

export { T, V, PI, TAU, sin, cos, abs, max, min, clamp, mix, scene, camera, renderer, Batch, unlit, terrain, pavement, trunk, plant, scatter, glow, railProfile, railPost, railLamp, seen };
