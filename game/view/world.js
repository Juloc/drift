import { valley, ridgeMist } from './valley.js';
import { planRoadside } from './roadside-plan.js';
import {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  min,
  max,
  sqrt,
  atan2,
  clamp,
  mix,
  mod,
  approach,
  point,
  frame,
  route,
  N,
  step,
  curvature,
  lengthM
} from '../sim/road.js';
// The page's elements by their id. Two players (coop.js): the second player has a copy of the HUD with the same ids; while within(copy) is set,
// an id is looked up in that copy first, so the code that writes the HUD, the sun's glow and the messages needs no second version.
let copy = null;
const found = new WeakMap();
const $ = (id) => {
  if (copy) {
    let seen = found.get(copy);
    if (!seen) found.set(copy, (seen = new Map()));
    if (!seen.has(id)) seen.set(id, copy.querySelector('#' + CSS.escape(id)));
    const n = seen.get(id);
    if (n) return n;
  }
  return document.getElementById(id);
};
const within = (root) => {
  copy = root;
};
let seed = 67842;
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
}
const range = (a, b) => mix(a, b, rand()),
  pick = (a) => a[Math.floor(rand() * a.length)],
  color = (c) => new T.Color(c);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(35, 1, 0.09, 230);
let renderer;
try {
  renderer = new T.WebGLRenderer({ canvas: $('view'), antialias: true, alpha: true, powerPreference: 'high-performance' });
} catch (e) {
  $('overlay').style.display = 'grid';
  $('panel').textContent = 'Diese Demo braucht WebGL 2. Bitte aktiviere die Grafikbeschleunigung im Browser.';
  throw e;
}
scene.fog = new T.FogExp2(0xe38da3, 0.011);
scene.add(new T.HemisphereLight(0xffdeee, 0xc389c1, 1.96));
const sunlight = new T.DirectionalLight(0xffab5d, 2.95);
scene.add(sunlight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
sunlight.castShadow = true;
sunlight.shadow.mapSize.set(1024, 1024);
Object.assign(sunlight.shadow.camera, { left: -26, right: 26, top: 25, bottom: -25, near: 0.5, far: 110 });
sunlight.shadow.camera.updateProjectionMatrix();
sunlight.shadow.normalBias = 0.065;
sunlight.shadow.bias = -0.00015;
scene.add(sunlight.target);
const fill = new T.DirectionalLight(0xff9fae, 0.72);
scene.add(fill);
function tex(w, h, paint) {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  paint(cv.getContext('2d'), w, h);
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function radial(stops) {
  return tex(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    stops.forEach(([p, s]) => g.addColorStop(p, s));
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
const glowTex = radial([
  [0, '#fff'],
  [0.11, '#ffffffa8'],
  [0.34, '#ffffff4d'],
  [1, '#ffffff00']
]);
function glow(parent, pos, size, tint, opacity) {
  let sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: glowTex,
      color: tint,
      blending: T.AdditiveBlending,
      opacity,
      transparent: true,
      depthWrite: false
    })
  );
  sprite.position.copy(pos);
  sprite.scale.set(size, size, 1);
  parent.add(sprite);
  return sprite;
}
// A continuous downhill and uphill mountain circuit. Distances use metres.
const asphalt = tex(1024, 2048, (c, w, h) => {
  let px = c.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let i = 4 * (w * y + x),
        u = x / w,
        grain = (rand() - 0.5) * 18 + 3 * sin(u * 31) + 3 * cos(u * 54 + sin(y * 0.003)) + 1.2 * sin(x * 2.7) + sin(y * 0.18);
      px.data[i] = 80 + grain;
      px.data[i + 1] = 56 + grain;
      px.data[i + 2] = 75 + grain;
      px.data[i + 3] = 255;
    }
  c.putImageData(px, 0, 0);
  for (let i = 0; i < 3200; i++) {
    c.fillStyle = rand() < 0.5 ? '#150d1910' : '#ffe6d806';
    c.fillRect(rand() * w, rand() * h, range(1, 7), range(5, 150));
  }
  for (let x of [44, 980]) {
    c.fillStyle = '#ffebdc';
    c.fillRect(x - 7.5, 0, 15, h);
  }
  for (let y = 0; y < h; y += 512) {
    c.fillStyle = '#e2a264';
    c.fillRect(508, y + 175, 8, 169);
  }
});
asphalt.wrapT = T.RepeatWrapping;
const pavement = new T.ShaderMaterial({
  side: T.DoubleSide,
  uniforms: { tex: { value: asphalt } },
  vertexShader: `varying vec2 u;varying vec3 view;
 void main(){u=uv;vec4 p=modelViewMatrix*vec4(position,1.);view=p.xyz;gl_Position=projectionMatrix*p;}`,
  fragmentShader: `varying vec2 u;varying vec3 view;uniform sampler2D tex;
 void main(){
 vec3 base=pow(texture2D(tex,u).rgb,vec3(.4545));
 float dist=length(view);
 if(abs(u.x-.5)<.0048)base=mix(vec3(.334,.268,.347),base,smoothstep(8.,16.,dist));
 float f=1.-exp(-.000104*dist*dist);
 float stripe=smoothstep(.04,.20,min(u.x,1.-u.x));
 float side=view.x/dist;
 float glare=exp(-pow(abs(side-.336)*3.1,2.))*(.18+.82*smoothstep(3.,23.,dist));
 float waves=sin(u.x*15.+u.y*.45)*.34+sin(u.x*53.)*.11;
 float seams=1.-smoothstep(.0,.017,abs(fract(u.y*2.)-.5));base*=1.-.145*seams;
 vec3 c=base*vec3(1.04,.95,1.025)*(.835+.165*stripe+.052*waves);
 c+=vec3( .342,.125,.043)*glare*(.94+.17*waves);
 c+=vec3(.045,.03,.046)*smoothstep(3.,19.,dist);
 c=mix(c,vec3(.916,.639,.706),f);
 gl_FragColor=vec4(c,1.);
 }`
});
const terrain = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, flatShading: true });
ridgeMist(terrain);
const unlit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide });
const rubber = new T.MeshBasicMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  transparent: true,
  depthWrite: false,
  opacity: 0.31,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1
});
class Batch {
  constructor() {
    this.p = [];
    this.c = [];
    this.u = [];
  }
  tri(a, b, c, tint, uv) {
    let k = tint.isColor ? tint : color(tint);
    this.p.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    for (let i = 0; i < 3; i++) this.c.push(k.r, k.g, k.b);
    if (uv) this.u.push(...uv);
  }
  quad(a, b, c, d, k, uv) {
    this.tri(a, b, d, k, uv && [0, uv[0], 1, uv[0], 0, uv[1]]);
    this.tri(b, c, d, k, uv && [1, uv[0], 1, uv[1], 0, uv[1]]);
  }
  make(parent, mat) {
    if (!this.p.length) return;
    let g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3));
    if (mat.vertexColors) g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    if (this.u.length) g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2));
    if (!mat.isMeshBasicMaterial) g.computeVertexNormals();
    let m = new T.Mesh(g, mat);
    parent.add(m);
    return m;
  }
}
function trunk(b, start, end, r1, r2, k, n = 6) {
  let dir = end.clone().sub(start).normalize(),
    u = new V(0, 0, 1).cross(dir).normalize(),
    v = dir.clone().cross(u);
  let a, d;
  for (let j = 0; j <= n; j++) {
    let offset = u
      .clone()
      .multiplyScalar(cos((j * TAU) / n))
      .addScaledVector(v, sin((j * TAU) / n));
    let p = start.clone().addScaledVector(offset, r1),
      q = end.clone().addScaledVector(offset, r2);
    if (j) b.quad(a, p, q, d, k);
    a = p;
    d = q;
  }
}
// Reusable close-up and distant versions of the hillside vegetation.
const natureMeshes = new Map(),
  types = ['pine', 'cherry', 'rock', 'verge', 'shrub'];
const unitSpheres = [0, 1, 2].map((n) => new T.IcosahedronGeometry(1, n).attributes.position);
function cloud(b, center, w, h, d, shade, top, level = 1, rough = 0.14, slant = 0) {
  const g = unitSpheres[level],
    phase = rand() * TAU,
    angle = rand() * TAU,
    ca = cos(angle),
    sa = sin(angle);
  const dark = color(shade),
    light = color(top),
    v = [],
    cols = [];
  for (let i = 0; i < g.count; i++) {
    let x = g.getX(i),
      y = g.getY(i),
      z = g.getZ(i);
    let n =
      1 +
      rough *
        (0.52 * sin(5 * x + 3 * y + phase) * cos(z * 4.6) +
          0.34 * sin(z * 9 + y * 4 - x + phase) +
          0.36 * cos(7 * y + phase - x * 3));
    v.push(
      new V(
        center.x + w * ((ca * x - sa * z) * n + slant * y),
        center.y + h * (y * n + 0.075 * x),
        center.z + d * (sa * x + ca * z) * n
      )
    );
    let sun = clamp(0.42 + 0.51 * y + 0.12 * x + 0.09 * sin(11 * z + phase));
    cols.push(dark.clone().lerp(light, sun));
    if (v.length === 3) {
      let mult = range(0.92, 1.08);
      b.tri(...v, shade);
      let j = b.c.length - 9;
      for (let c of cols) {
        b.c[j++] = c.r * mult;
        b.c[j++] = c.g * mult;
        b.c[j++] = c.b * mult;
      }
      v.length = cols.length = 0;
    }
  }
}
function conifer(b, far, variant) {
  let origin = new V(0, 0, 0),
    point = (t, r, y) => new V(r * cos(t), y, r * sin(t));
  let pal = [
    [0x176659, 0x68bb62, 0xbee867],
    [0x1e6d65, 0x4ab783, 0x97e185],
    [0x2d7256, 0x86bd51, 0xd3e96a]
  ][variant];
  trunk(b, new V(0, -0.325, 0), new V(0.003, 0.96, 0), 0.032, 0.006, 0x88473b, far ? 6 : 11);
  let layers = far ? 5 : 7,
    facets = far ? 10 : 20;
  for (let i = 0; i < layers; i++) {
    let u = i / (layers - 1),
      y = 0.204 + u * 0.635,
      r = (0.222 - u * 0.142) * (1 + 0.05 * variant),
      spin = i * 2.39;
    let tip = point(spin, 0.009, y + 0.26 - u * 0.088),
      middle = point(spin, 0, y + 0.004);
    let base = color(pal[0]).lerp(color(pal[1]), 0.72 * u + 0.09),
      edge = color(pal[1]).lerp(color(pal[2]), 0.11 + 0.69 * u);
    let rim = [],
      upper = [],
      inner = [];
    for (let j = 0; j < facets; j++) {
      let t = (TAU * j) / facets + spin,
        even = j % 2 === 0;
      let branch = (even ? 1 : 0.715) * range(0.88, 1.1);
      rim.push(point(t, r * branch, y + (even ? -0.014 : 0.017) + 0.018 * cos(t * 3 + spin)));
      upper.push(point(t + 0.038, r * (0.4 + branch * 0.17), y + 0.087 - 0.024 * u + 0.012 * sin(t * 4)));
      inner.push(point(t, r * 0.45, y + 0.002));
    }
    for (let j = 0; j < facets; j++) {
      let n = (j + 1) % facets,
        k = range(0.83, 1.11);
      b.tri(upper[j], tip, upper[n], base.clone().lerp(edge, 0.22).multiplyScalar(k));
      b.quad(
        rim[j],
        upper[j],
        upper[n],
        rim[n],
        base
          .clone()
          .lerp(edge, j % 2 ? 0.4 : 0.64)
          .multiplyScalar(k)
      );
      b.tri(rim[j], rim[n], middle, base.clone().multiplyScalar(0.69));
      if (!far && j % 2 === 0 && i < 6) {
        let t = (TAU * j) / facets + spin;
        let tuft = point(t, r * 0.89, y + 0.012),
          end = point(t, r * 1.04, y - 0.019),
          a = point(t - 0.24, r * 0.62, y + 0.035),
          c = point(t + 0.24, r * 0.62, y + 0.035);
        let peak = point(t, r * 0.74, y + 0.088 - 0.025 * u);
        b.tri(a, peak, end, edge.clone().multiplyScalar(0.88));
        b.tri(end, peak, c, base.clone().lerp(edge, 0.76));
        b.tri(end, c, a, base);
        b.tri(a, c, peak, base);
      }
    }
  }
}
function cherry(b, far, variant) {
  let pt = (x, y, z) => new V(x, y, z),
    rad = (t, r, y) => pt(r * cos(t), y, r * sin(t)),
    root = pt(0, -0.13, 0),
    fork = pt(0.028, 0.29, 0.02),
    base = pt(-0.012, 0.12, 0);
  let bark = 0x773f4e;
  trunk(b, root, base, 0.065, 0.05, bark, 10);
  trunk(b, base, fork, 0.051, 0.041, 0x783c45, 10);
  trunk(b, fork, pt(-0.018, 0.68, 0), 0.043, 0.018, 0x80404f, 10);
  const shades = [
    [0xe34185, 0xff8fab, 0xffccd2],
    [0xe64282, 0xff719f, 0xffb7cb],
    [0xd34785, 0xff92bd, 0xffd5e0]
  ][variant];
  for (let j = 0; j < 10; j++) {
    let t = j * 2.4 + 0.2,
      v = j / 9,
      r = (j === 9 ? 0.045 : 0.38 - 0.18 * v) * range(0.85, 1.14),
      y = 0.5 + 0.405 * v + 0.05 * sin(j * 4);
    let a = pt(0.024 - 0.033 * v, 0.268 + 0.181 * v, 0.015),
      m = rad(t + 0.21, r * 0.56, y * 0.714),
      e = rad(t, r, y);
    trunk(b, a, m, 0.026 - 0.009 * v, 0.017, bark, far ? 5 : 8);
    trunk(b, m, e, 0.018, 0.0055, 0x854658, far ? 5 : 8);
    let w = range(0.183, 0.246),
      h = range(0.128, 0.177);
    cloud(b, e, w, h, w * 0.93, shades[0], shades[1], far ? 0 : 1, 0.188);
    if (far) continue;
    for (let k = 0; k < 6; k++) {
      let t2 = t + k * 2.4,
        off = w * range(0.45, 0.87),
        lobe = e.clone().add(rad(t2, off, k === 5 ? h * 0.78 : range(-0.36, 0.63) * h));
      let width = w * range(0.4, 0.68);
      if (k % 2 === 0) {
        let joint = m.clone().lerp(lobe, 0.54);
        joint.y -= 0.036;
        trunk(b, m, joint, 0.011, 0.007, 0x843d4b, 6);
        trunk(b, joint, lobe, 0.007, 0.003, 0x984154, 5);
      }
      let sunny = k === 5 || lobe.y > e.y + 0.025;
      cloud(
        b,
        lobe,
        width,
        width * range(0.67, 0.91),
        width * 0.91,
        sunny ? shades[1] : shades[0],
        sunny ? shades[2] : shades[1],
        k === 5 ? 1 : 0,
        0.235
      );
      for (let l = 0; l < 6; l++) {
        let t3 = range(0, TAU),
          cy = range(-0.57, 0.82),
          q = lobe.clone().add(rad(t3, width * 0.95 * sqrt(1 - cy * cy), width * cy * 0.83));
        let a = range(0.006, 0.015),
          blush = pick([0xffdae4, 0xffb1c6, 0xfff0e2, 0xff8caa]);
        b.tri(
          q.clone().add(rad(t3 - 0.7, a, 0)),
          q.clone().add(rad(t3 + 0.6, a, a)),
          q.clone().add(rad(t3 + PI, a, -a * 0.5)),
          blush
        );
      }
    }
  }
}
function outcrop(b, far, variant) {
  let pair = [
    [0x655779, 0xc799a3],
    [0x685876, 0xc1a6b0],
    [0x6a587c, 0xc88d89]
  ][variant];
  cloud(b, new V(), 1, 1, 1, pair[0], pair[1], far ? 0 : 1, 0.22, 0.21);
  if (far) return;
  for (let i = 0; i < 6; i++) {
    let t = (i * TAU) / 6;
    cloud(
      b,
      new V(0.62 * cos(t), range(-0.49, 0.18), 0.62 * sin(t)),
      range(0.28, 0.5),
      range(0.4, 0.82),
      range(0.24, 0.43),
      pair[0],
      pair[1],
      0,
      0.21,
      0.19
    );
  }
  cloud(b, new V(0.15, 0.83, 0), 0.77, 0.158, 0.68, 0x839d49, 0xc6d866, 1, 0.28);
}
function greenery(b, far, variant) {
  const palette = [
    [0x318873, 0x9bd656],
    [0x619c41, 0xdadf5c],
    [0x308473, 0x80dca0]
  ][variant];
  cloud(b, new V(0, 0.228, 0), 0.94, 0.788, 0.86, ...palette, far ? 0 : 1, 0.25);
  if (!far)
    for (let i = 0; i < 6; i++) {
      let t = (TAU * i) / 6;
      cloud(b, new V(0.65 * cos(t), range(-0.06, 0.448), 0.64 * sin(t)), 0.54, 0.56, 0.52, ...palette, 0, 0.26);
    }
}
function flowers(b, far, variant) {
  let flower = [0xffe267, 0xff85b6, 0xfff1de][variant];
  for (let j = 0; j < (far ? 10 : 39); j++) {
    let x = range(-0.43, 0.43),
      z = range(-0.54, 0.54),
      y = range(0.102, 0.335);
    let c = pick([0xbddd54, 0x8bc441, 0x73c868, 0x58ab5c, 0xffdc68]);
    for (let k = 0; k < 3; k++) {
      let t = k * 2.1 + j,
        w = 0.023,
        dx = w * cos(t),
        dz = w * sin(t);
      b.tri(new V(x - dx, -0.045, z - dz), new V(x + dx, -0.045, z + dz), new V(x + dz * 4, y * (1 - 0.18 * k), z - dx * 4), c);
    }
    if (j % 4 === 0) {
      let q = new V(x, y + 0.046, z),
        r = 0.058;
      b.tri(new V(x - 0.009, -0.037, z - 0.014), new V(x + 0.011, -0.037, z + 0.013), q, 0x62a857);
      b.tri(new V(x - 0.016, -0.05, z + 0.008), new V(x + 0.006, -0.05, z - 0.008), q, 0x62a857);
      for (let k = 0; k < 5; k++) {
        let t = (TAU * k) / 5 + j;
        b.tri(
          q,
          new V(x + r * cos(t - 0.65), y + 0.063 + 0.029 * sin(t), z + r * sin(t - 0.65)),
          new V(x + r * cos(t + 0.65), y + 0.074 + 0.028 * sin(t), z + r * sin(t + 0.65)),
          k % 2 ? flower : color(flower).multiplyScalar(1.14)
        );
      }
    }
  }
}
function asset(kind, far, variant) {
  let id = kind + '-' + far + '-' + variant;
  if (natureMeshes.has(id)) return natureMeshes.get(id);
  let old = seed;
  seed = 127 + variant * 1019 + types.indexOf(kind) * 31;
  let batch = new Batch(),
    tmp = new T.Group();
  ({ pine: conifer, cherry, rock: outcrop, verge: flowers, shrub: greenery })[kind](batch, far, variant);
  let geometry = batch.make(tmp, terrain).geometry;
  seed = old;
  natureMeshes.set(id, geometry);
  return geometry;
}
function plant(b, kind, pos, w, h, d, spin = range(0, TAU)) {
  let variant = Math.floor(rand() * 3),
    key = kind + variant;
  if (!b.instances) b.instances = new Map();
  if (!b.instances.has(key)) b.instances.set(key, { kind, variant, mats: [] });
  if (b.ground && kind !== 'rock' && kind !== 'verge') {
    // All candidates lie on this metre's cross-section. Seat roots and feet on
    // the actual slope, including the hand-shaped cliff at the first corner.
    const { frame, profile } = b.ground;
    const d = Math.abs(pos.clone().sub(frame.p).dot(frame.r));
    for (let i = 1; i < profile.length; i++) {
      const [edge, high] = profile[i], [start, low] = profile[i - 1];
      if (d > edge) continue;
      const slope = (high - low) / (edge - start);
      pos.y = frame.p.y + low + slope * (d - start) - (kind === 'shrub' ? 0.06 : 0.14 + 0.26 * abs(slope));
      break;
    }
  }
  let mat = new T.Matrix4()
    .makeRotationY(spin)
    .scale(new V(w, h, d))
    .setPosition(pos);
  b.instances.get(key).mats.push(mat);
}
// Collect only the instance tables, never the full terrain batches.
const planting = [];
function plantPass() {
  const plans = planRoadside(planting.map((instances) => {
    const list = [];
    for (const { kind, mats } of instances.values()) {
      if (kind === 'verge') continue; // fine grass, not solid scenery
      for (const matrix of mats) {
        const e = matrix.elements;
        list.push({ kind, matrix, x: e[12], y: e[13], z: e[14], rotation: atan2(e[8], e[10]),
          height: e[5], width: Math.hypot(e[0], e[2]), depth: Math.hypot(e[8], e[10]) });
      }
    }
    return list;
  }));
  planting.forEach((instances, i) => scatter({ instances }, sections[i].group, plans[i]));
  planting.length = 0;
}

function scatter(b, group, plan) {
  const near = new T.Group(),
    far = new T.Group();
  group.add(near, far);
  group.userData = { near, far };
  if (plan) group.userData.roadside = { trees: plan.trees, low: plan.low };
  for (let { kind, variant, mats } of b.instances?.values() || []) {
    let keep = mats.length;
    if (plan && kind !== 'verge') {
      const chosen = mats.filter((m) => plan.kept.has(m));
      const plain = chosen.filter((m) => !plan.replaced.has(m));
      keep = plain.length;
      mats = plain.concat(chosen.filter((m) => plan.replaced.has(m)));
      if (!mats.length) continue;
    }
    for (let distant of [false, true]) {
      if (distant && kind === 'verge') continue;
      let plants = new T.InstancedMesh(asset(kind, distant, variant), terrain, mats.length);
      mats.forEach((m, i) => plants.setMatrixAt(i, m));
      plants.receiveShadow = !distant;
      plants.castShadow = !distant && kind !== 'verge';
      plants.userData.kind = kind;
      // The kit only replaces shrubs at close range. Keep their simple forms in the distance.
      plants.userData.keep = distant && kind === 'shrub' ? mats.length : keep;
      (distant ? far : near).add(plants);
    }
  }
}
function rock(b, p, w, h, d) {
  plant(b, 'rock', p, w, h, d);
}
function pine(b, p, h) {
  plant(b, 'pine', p, h, h, h);
}
function blossom(b, p, h) {
  plant(b, 'cherry', p, h, h, h);
}
function verge(b, F, i, side, ht) {
  let old = seed;
  seed = (i + 3415) * 537 + side * 3179;
  if (i % 2 === 0 || rand() < 0.48) {
    let h = range(0.69, 1.11);
    plant(b, 'verge', F.at(side * range(7.23, 7.88), -0.025), 0.92, h, 1.26);
  }
  if (i % 2 === 0 && rand() < 0.65) {
    let r = range(0.48, 1.21);
    plant(b, 'shrub', F.at(side * range(7.96, 8.85), -0.07), r, range(0.43, 0.98), r * 0.92);
  }
  if (ht > 1.3 && i % 3 === 0) {
    let t = range(1.08, 4.7);
    plant(b, 'shrub', F.at(side * (t + 8.6), -0.46 + (ht * t) / 6.4), 1.45, range(0.55, 1.26), 1.08);
  }
  if (i % 3 === 0 && side === -1 && i > 21 && i < 52) {
    let t = range(0.7, 1.54);
    plant(b, 'shrub', F.at(-8.6 - t, max(-0.18, (ht * t) / 6.6 - 0.42)), 1.44, 0.95, 1.16);
    plant(b, 'verge', F.at(-8.83, 0.13), 1.51, 1.54, 1.65);
  }
  seed = old;
}

function chevron(flat, F, side) {
  const p = (u, v, d = 0) => F.at(side * 6.96 + u * 1.115, v * 0.845 + 0.145, -d + side * u * 0.244);
  flat.quad(p(-1.22, 0.91), p(1.22, 0.91), p(1.22, 2.14), p(-1.22, 2.14), 0x512d45);
  for (let x of [-0.57, 0.57]) {
    let a = (u, v) => p(x - side * u, v, 0.035);
    flat.quad(a(-0.52, 2.09), a(0.06, 2.09), a(0.54, 1.525), a(-0.04, 1.525), 0xff6d90);
    flat.quad(a(-0.04, 1.525), a(0.54, 1.525), a(0.06, 0.96), a(-0.52, 0.96), 0xff6d90);
  }
}
// The guard rail, so another place can put up the same one: its cross-section as
// [height, inset, height, inset, colour] from the rail's line, one post, and one lamp on it.
// `at(out, y)` is a point `out` metres behind the rail's line, `q(out, y, along)` the same with a
// step along the rail.
const railProfile = [
  [0.42, 0, 0.48, 0.06, 0x75657c],
  [0.48, 0.06, 0.517, 0.072, 0x9e7a97],
  [0.517, 0.072, 0.59, 0.024, 0xc98e9e],
  [0.59, 0.024, 0.622, 0.018, 0xf3b5ab],
  [0.622, 0.018, 0.726, 0.074, 0x896e83],
  [0.726, 0.074, 0.788, 0.078, 0xba8ea0],
  [0.788, 0.078, 0.855, 0.055, 0xd99097],
  [0.855, 0.055, 0.88, 0.036, 0xffcbab],
  [0.88, 0.036, 0.89, -0.14, 0xffd5ac]
];
function railPost(b, at) {
  trunk(b, at(0.1, -0.13), at(0.1, 0.84), 0.108, 0.113, 0x716985, 9);
  trunk(b, at(0.1, -0.065), at(0.1, 0.093), 0.176, 0.148, 0x948794, 9);
  trunk(b, at(-0.061, 0.696), at(-0.098, 0.696), 0.029, 0.025, 0xe5ccbb, 8);
}
function railLamp(flat, q) {
  let base = [q(-0.148, 0.863, -0.164), q(0.129, 0.863, -0.164), q(0.129, 0.863, 0.156), q(-0.148, 0.863, 0.156)];
  let cap = [q(-0.124, 1.1, -0.125), q(0.106, 1.1, -0.125), q(0.106, 1.1, 0.118), q(-0.124, 1.1, 0.118)];
  for (let l = 0; l < 4; l++) {
    let n = (l + 1) % 4;
    flat.quad(base[l], base[n], cap[n], cap[l], l === 0 ? 0xffd564 : 0xffb237);
  }
  flat.quad(...cap, 0xffdd80);
  flat.quad(q(-0.083, 0.637, -0.083), q(-0.083, 0.637, 0.083), q(-0.083, 0.713, 0.082), q(-0.083, 0.713, -0.082), 0xffae3e);
}
const sections = [],
  count = Math.ceil(N / 48);
function heightLeft(s) {
  if (s > 24 && s < 114) return -0.7 + max(0, 6.6 - abs(s - 31) * 0.27, 5 - abs(s - 114) * 0.6);
  return 3 + 4 * sin(s * 0.048 + 1.5) + 3 * cos(s * 0.017) + 2 * sin(s * 0.13);
}
// Blend back to the first cross-section over the final approach to the line.
function heightRight(s) {
  return -3 + 2.6 * sin(0.026 * s - 0.22);
}
function bank(t, side) {
  const height = side === -1 ? heightLeft : heightRight;
  const a = clamp((t - lengthM + 40) / 40);
  return mix(height(t), height(t - lengthM), a * a * (3 - 2 * a));
}
function section(j) {
  const slope = valley(T, lengthM), last = new Map();
  let group = new T.Group(),
    solid = new Batch(),
    flat = new Batch(),
    road = new Batch(),
    marks = new Batch();
  let start = Math.floor((j * N) / count),
    end = Math.floor(((j + 1) * N) / count),
    F = frame(start * step);
  for (let i = start; i < end; i++) {
    let s = i * step,
      G = frame(s + step);
    const strip = (b, x1, h1, x2, h2, k) => b.quad(F.at(x1, h1), F.at(x2, h2), G.at(x2, h2), G.at(x1, h1), k);
    road.quad(F.at(-6.15), F.at(6.15), G.at(6.15), G.at(-6.15), 0xffffff, [s / 18, (s + step) / 18]);
    for (let side of [-1, 1]) {
      let a = side * 6.15;
      // Reflectors and edge markings cross the peripheral view at actual road speed.
      if (i % 4 === 0) {
        const stud = (d, l) => F.at(side * d, 0.015, l);
        flat.quad(stud(5.35, 0), stud(5.48, 0), stud(5.48, 0.23), stud(5.35, 0.23), 0xffd5a0);
        strip(flat, side * 5.84, 0.01, side * 5.91, 0.01, 0xffe6d3);
      }

      strip(solid, a, -0.01, side * 6.68, 0.04, Math.floor(i / 2) % 2 ? 0xff958b : 0xffe6d0);
      strip(solid, side * 6.68, 0.038, side * 8.6, -0.13, 0x8dbd4a);
      let ht = (t) => bank(t, side);
      let u = F.at(side * 8.6, -0.13),
        v = G.at(side * 8.6, -0.13),
        w = G.at(side * 15, ht(s + step)),
        x = F.at(side * 15, ht(s));
      // Keep the original draw from the seed, but vary the grass in patches, not metre stripes.
      const grass = color(pick([0x90b84d, 0x83b85b, 0x78ae55, 0x8bbc53]));
      const tint = color(0x82aa56).lerp(color(0x51775a), clamp((ht(s) - 2) / 7));
      tint.multiplyScalar(0.97 + 0.08 * sin(s * 0.34) + 0.08 * cos(s * 0.13));
      solid.quad(u, v, w, x, grass.lerp(tint, 0.84));
      const row = (f, t) => slope.row((d, y) => f.at(side * (15 + d), y), ht(t), mod(t, lengthM));
      const next = row(G, i + 1 === N ? 0 : s + step);
      slope.link(last.get(side) ?? row(F, s), next);
      last.set(side, next);
      let edge = side * 7.03;
      for (let [y1, d1, y2, d2, k] of railProfile) {
        strip(solid, edge - side * d1, y1, edge - side * d2, y2, k);
      }
      if (i % 3 === 0) railPost(solid, (out, y) => F.at(edge + side * out, y));
      if ((i + 5) % 8 === 0) {
        railLamp(flat, (a, y, t) => F.at(edge + side * a, y, t));
        glow(group, F.at(edge - side * 0.19, 1.005, -0.1), 1.13, 0xff9125, 0.62);
      }
      if (((i % 21 === 9 && i > 54) || i === 32 || i === 53) && curvature(s, 15) * side < -0.006) {
        chevron(flat, F, side);
        glow(group, F.at(side * 6.95, 1.52, -0.65), 3.7, 0xff1355, 0.52);
      }
      const profile = [[6.68, 0.038], [8.6, -0.13], [15, ht(s)]];
      solid.ground = { frame: F, profile };
      // Keep every random branch on the original seed, even at the loop join.
      const seededHeight = side === -1 ? heightLeft(s) : heightRight(s);
      verge(solid, F, i, side, seededHeight);
      if (i >= 25 && i < 58 && side === -1) {
        let back = seed;
        let rise = (t) => max(0.15, 7.36 - 0.45 * abs(t - 38) + 0.42 * sin(t * 1.14));
        let top = (t) => -12.15 + 1.12 * sin(t * 0.71);
        let mid = (t) => -10.74 + 0.92 * sin(t * 0.8 + 0.6);
        let wall = (k, F) => [
          F.at(-8.6, -0.13),
          F.at(mid(k), (0.25 + 0.135 * sin(k * 1.41)) * rise(k)),
          F.at(top(k), rise(k) * (0.78 + 0.14 * sin(k * 2.7))),
          F.at(top(k) - 1.4, rise(k)),
          F.at(-17, rise(k) * 0.79)
        ];
        let lo = wall(i, F),
          hi = wall(i + 1, G);
        profile.pop();
        for (const p of lo.slice(1)) profile.push([abs(p.clone().sub(F.p).dot(F.r)), p.y - F.p.y]);
        for (let l = 0; l < 4; l++) {
          let tint = pick(l === 1 ? [0x827694, 0xa47887, 0x957889, 0x716689, 0x926b84] : [0xb6cf56, 0x87bd59, 0x9aca52]);
          solid.tri(lo[l], lo[l + 1], hi[l + 1], tint);
          solid.tri(lo[l], hi[l + 1], hi[l], color(tint).multiplyScalar(l === 1 ? 0.74 : 0.838));
        }
        if ([38, 40, 42, 44, 47, 50, 53, 55].includes(i)) {
          let h = [38, 40, 42, 44].includes(i) ? range(3.66, 5.61) : range(2.55, 4.12);
          pine(solid, F.at(top(i) - 1.5, rise(i) - 0.72), h);
        }
        if (i >= 36 && i <= 50 && i % 2 === 0) {
          let h = rise(i),
            u = mid(i);
          rock(solid, F.at(u - 0.82, h * 0.43), range(1.46, 2.4), h * range(0.34, 0.55), range(1.65, 2.25));
          plant(solid, 'shrub', F.at(u - 0.84, h * 0.751), 1.26, 0.78, 1.3);
          plant(solid, 'shrub', F.at(u + 0.85, h * 0.123), 1.17, 0.83, 0.96);
        }

        if (i === 34) blossom(solid, F.at(-9.89, 0.68), 6.92);
        if (i === 43) pine(solid, F.at(-13.5, 4.7), 5.6);
        if (i === 50) blossom(solid, F.at(-9.88, 0.08), 2.13);
        seed = back;
      }
      if (i === 39 && side === 1) {
        let back = seed;
        pine(solid, F.at(9.29, -0.89), 3.75);
        seed = back;
      }
      if (i % 5 === 0 && seededHeight > 0.3 && (i < 26 || i >= 57)) {
        let h = max(0.3, ht(s)) * range(0.64, 1.21);
        rock(
          solid,
          F.at(side * range(12.8, 14.4), h * 0.28),
          range(3.3, 4.7),
          h,
          range(3.5, 6.1),
          pick([0x725461, 0x715365, 0x644d60, 0x705063, 0x55495a])
        );
      }
      if (i % 4 === 0 && rand() < 0.58)
        rock(solid, F.at(side * range(7.85, 8.5), -0.11), 0.47, range(0.19, 0.74), 0.52, 0x755265);
      if (i % 6 === 0 && side === -1 && (i < 25 || i > 100)) {
        let off = range(9.8, 14.5),
          y = max(-0.9, (ht(s) * (off - 8.6)) / 6.4);
        if (rand() < 0.295 || i === 6) blossom(solid, F.at(-off, y - 0.45), range(5.1, 8.2));
        else pine(solid, F.at(-off, y - 1.25), range(5, 10.8));
      }
      if (side === 1 && i % 8 === 0 && ((rand() < 0.44 && i > 96) || i === 16 || i === 40)) {
        let pos = F.at(i === 40 ? 11.09 : range(10, 13), i === 40 ? -0.25 : -1.5);
        if (rand() < 0.44 || i === 16 || i === 40) blossom(solid, pos, i === 40 ? 3.81 : range(5, 8));
        else pine(solid, pos, range(5, 9));
      }
    }
    for (let n = 0; n < 4; n++) {
      let line = (t) => 2.52 * sin(t * 0.036 + n * 0.91) + 1.04 * cos(t * 0.087 + n * 1.72) + 0.69;
      if (sin(s * 0.056 + n * 1.17) < -0.75) continue;
      for (let sign of [-1, 1]) {
        let a = line(s) + sign * 0.82,
          b = line(s + step) + sign * 0.82;
        for (let [l, r] of [
          [-0.116, -0.032],
          [-0.021, 0.114]
        ])
          marks.quad(F.at(a + l, 0.009), F.at(a + r, 0.009), G.at(b + r, 0.009), G.at(b + l, 0.009), 0x28182a);
      }
    }
    F = G;
  }
  road.make(group, pavement);
  let landscape = solid.make(group, terrain);
  landscape.castShadow = true;
  landscape.receiveShadow = true;
  flat.make(group, unlit);
  marks.make(group, rubber);
  slope.addTo(group);
  planting.push(solid.instances);
  scene.add(group);
  sections.push({ group, s: ((start + end) * step) / 2 });
  if (sections.length === count) plantPass();
}
function stream(s) {
  for (let chunk of sections) {
    let d = mod(chunk.s - s + lengthM / 2, lengthM) - lengthM / 2;
    chunk.group.visible = d > -146 && d < 169;
    let detail = d < 70 && d > -51;
    chunk.group.userData.near.visible = detail;
    chunk.group.userData.far.visible = !detail;
  }
}
// Another place takes the scene: nothing of the pass is drawn until `stream` runs again.
function clearRoad() {
  for (let chunk of sections) chunk.group.visible = false;
}

export {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  min,
  max,
  sqrt,
  atan2,
  clamp,
  mix,
  mod,
  approach,
  range,
  rand,
  color,
  scene,
  renderer,
  camera,
  radial,
  glow,
  frame,
  sections,
  point,
  route,
  N,
  step,
  curvature,
  lengthM,
  section,
  count,
  stream,
  clearRoad,
  Batch,
  unlit,
  terrain,
  pavement,
  trunk,
  plant,
  scatter,
  pick,
  railProfile,
  railPost,
  railLamp,
  $,
  within,
  sunlight,
  fill
};
