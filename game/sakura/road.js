import * as T from '../../vendor/three/three.module.js';
const V = T.Vector3,
  PI = Math.PI,
  TAU = PI * 2,
  { sin, cos, abs, min, max, sqrt, atan2 } = Math;
const clamp = (v, a = 0, b = 1) => max(a, min(v, b)),
  mix = (a, b, t) => a + (b - a) * t,
  mod = (a, b) => ((a % b) + b) % b,
  approach = (a, b, k, dt) => mix(a, b, 1 - Math.exp(-k * dt));
const spline = new T.CatmullRomCurve3(
  [
    [0, 0, 0],
    [11.5, -1.52, -34],
    [62, -8.02, -48],
    [114, -12, -99],
    [102, -14, -164],
    [46, -14, -211],
    [52, -17, -255],
    [135, -18, -269],
    [216, -16, -228],
    [286, -12, -243],
    [304, -9, -308],
    [260, -4, -375],
    [275, 1, -431],
    [356, 5, -456],
    [417, 8, -397],
    [447, 10, -312],
    [413, 12, -240],
    [406, 14, -156],
    [472, 17, -90],
    [482, 20, -28],
    [428, 22, 18],
    [342, 22, 18],
    [285, 19, 66],
    [290, 16, 128],
    [344, 13, 204],
    [319, 10, 261],
    [246, 8, 262],
    [178, 6, 190],
    [124, 6, 167],
    [31, 8, 186],
    [-40, 7, 159],
    [-51, 5, 109],
    [-12, 3, 56]
  ].map((a) => new V(...a)),
  true,
  'centripetal'
);
spline.arcLengthDivisions = 6000;
const lengthM = spline.getLength(),
  N = Math.ceil(lengthM),
  step = lengthM / N,
  roadWidth = 6.15;
let route = Array.from({ length: N }, (_, i) => spline.getPointAt(i / N));
function point(s) {
  let q = mod(s / step, N),
    i = Math.floor(q);
  return route[i].clone().lerp(route[(i + 1) % N], q - i);
}
function frame(s) {
  let p = point(s),
    f = point(s + 1.6)
      .sub(point(s - 1.6))
      .normalize(),
    r = new V(-f.z, 0, f.x).normalize();
  return {
    p,
    f,
    r,
    yaw: atan2(f.x, -f.z),
    slope: Math.asin(f.y),
    at: (x = 0, h = 0, z = 0) =>
      p
        .clone()
        .addScaledVector(r, x)
        .addScaledVector(f, z)
        .add(new V(0, h, 0))
  };
}
function curvature(s, d = 9) {
  let a = frame(s - d),
    b = frame(s + d);
  return b.f.dot(a.r) / (2 * d);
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
  point,
  frame,
  route,
  N,
  step,
  curvature,
  lengthM,
  roadWidth
};
