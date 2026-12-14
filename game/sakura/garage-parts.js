// The workshop room as a picture: a small tuner's hall on the mountain, built from the pass's own
// parts (its flat-shaded batches, its materials, colours, guard rail, lamps and trees) and from
// nothing else. Everything is own geometry; where things stand comes from `hall` in garage-view.js.
// garage-room.js owns the light, the camera and the car; nothing here moves except the lift.
import { T, V, PI, TAU, sin, cos, abs, min, max, color, Batch, terrain, unlit, glow, plant, scatter, railProfile, railPost, railLamp, renderer } from './world.js';
import { hall } from './garage-view.js';

const { half: W, deep: D, eave: H, ridge: R, door, window: pane } = hall;
const Y = new V(0, 1, 0),
  I = new T.Matrix4();
// A place in the room: moved, turned about the upright axis and scaled.
const at = (x = 0, y = 0, z = 0, yaw = 0, s = 1) => new T.Matrix4().compose(new V(x, y, z), new T.Quaternion().setFromAxisAngle(Y, yaw), new V(s, s, s));
const pt = (m, x, y, z) => new V(x, y, z).applyMatrix4(m);
const tone = (k, f) => color(k).multiplyScalar(f);
// The room's own dice, so building it does not move the pass's.
let seed = 52011;
const next = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0), seed / 4294967296),
  range = (a, b) => a + (b - a) * next(),
  pick = (list) => list[Math.floor(next() * list.length)];

// The colours: the pass's evening (its pinks, creams, ambers, violets and the greens of its pines).
const CREAM = 0xffebdc,
  PINK = 0xff6d90,
  HOT = 0xe64282,
  AMBER = 0xffc35a,
  ORANGE = 0xff8a4c,
  TEAL = 0x2f9a8f,
  PINE = 0x1e6d65,
  VIOLET = 0x8b6fc0,
  DARK = 0x382636,
  RUBBER = 0x2b1d30,
  STEEL = 0x64517c,
  WOOD = 0xd9a274,
  BARK = 0xa86f58;

// ---- shapes ----
// A box, each side a little lighter or darker so its edges read in flat light.
function box(b, m, x0, x1, y0, y1, z0, z1, k, floor = false) {
  const c = (x, y, z) => pt(m, x, y, z);
  b.quad(c(x0, y1, z0), c(x1, y1, z0), c(x1, y1, z1), c(x0, y1, z1), tone(k, 1.08));
  b.quad(c(x0, y0, z0), c(x1, y0, z0), c(x1, y1, z0), c(x0, y1, z0), tone(k, 0.9));
  b.quad(c(x0, y0, z1), c(x1, y0, z1), c(x1, y1, z1), c(x0, y1, z1), tone(k, 0.97));
  b.quad(c(x0, y0, z0), c(x0, y0, z1), c(x0, y1, z1), c(x0, y1, z0), tone(k, 0.84));
  b.quad(c(x1, y0, z0), c(x1, y0, z1), c(x1, y1, z1), c(x1, y1, z0), k);
  if (floor) b.quad(c(x0, y0, z0), c(x1, y0, z0), c(x1, y0, z1), c(x0, y0, z1), tone(k, 0.7));
}
// A round bar from a to c (arrays), `ends`: 1 closes it at c, 2 at a, 3 at both.
function tube(b, m, a, c, r0, r1, k, n = 8, ends = 0) {
  const A = new V(...a),
    C = new V(...c),
    dir = C.clone().sub(A).normalize(),
    u = (abs(dir.y) < 0.9 ? Y : new V(1, 0, 0)).clone().cross(dir).normalize(),
    v = dir.clone().cross(u),
    ring = (centre, r, j) =>
      centre
        .clone()
        .addScaledVector(u, r * cos((j * TAU) / n))
        .addScaledVector(v, r * sin((j * TAU) / n))
        .applyMatrix4(m),
    tint = color(k);
  for (let j = 0; j < n; j++) {
    const shade = tint.clone().multiplyScalar(0.86 + 0.2 * abs(sin((j + 0.5) * (PI / n) + 0.4)));
    b.quad(ring(A, r0, j), ring(A, r0, j + 1), ring(C, r1, j + 1), ring(C, r1, j), shade);
    if (ends & 1) b.tri(C.clone().applyMatrix4(m), ring(C, r1, j), ring(C, r1, j + 1), tone(k, 1.06));
    if (ends & 2) b.tri(A.clone().applyMatrix4(m), ring(A, r0, j + 1), ring(A, r0, j), tone(k, 0.8));
  }
}
// A faceted ball, lighter at the top.
const spheres = [0, 1].map((n) => new T.IcosahedronGeometry(1, n).attributes.position);
function ball(b, m, c, rx, ry, rz, k, top = k, level = 1) {
  const g = spheres[level],
    lo = color(k),
    hi = color(top),
    v = [];
  for (let i = 0; i < g.count; i++) {
    v.push(new V(c[0] + rx * g.getX(i), c[1] + ry * g.getY(i), c[2] + rz * g.getZ(i)));
    if (v.length === 3) {
      const h = (v[0].y + v[1].y + v[2].y) / 3;
      b.tri(...v.map((q) => q.applyMatrix4(m)), lo.clone().lerp(hi, max(0, min(1, 0.5 + (0.5 * (h - c[1])) / ry))));
      v.length = 0;
    }
  }
}
// A flat upright panel facing along z (at z, from x0 to x1), or along x when `side`.
function panel(b, m, x0, x1, y0, y1, z, k, side = false) {
  const c = side ? (u, y) => pt(m, z, y, u) : (u, y) => pt(m, u, y, z);
  b.quad(c(x0, y0), c(x1, y0), c(x1, y1), c(x0, y1), k);
}
const shape = (b, mat = terrain) => b.make(new T.Group(), mat).geometry;
function many(parent, geometry, mat, places, tints) {
  const mesh = new T.InstancedMesh(geometry, mat, places.length);
  places.forEach((m, i) => {
    mesh.setMatrixAt(i, m);
    if (tints) mesh.setColorAt(i, color(tints[i]));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// ---- the floor ----
// Concrete laid in slabs, worn smooth where the cars roll in, with old stains.
function concrete() {
  const cv = document.createElement('canvas');
  cv.width = 1024;
  cv.height = 736;
  const c = cv.getContext('2d'),
    px = c.createImageData(1024, 736);
  for (let y = 0; y < 736; y++)
    for (let x = 0; x < 1024; x++) {
      const i = 4 * (1024 * y + x),
        grain = (next() - 0.5) * 16 + 5 * sin(x * 0.013 + sin(y * 0.021) * 2) + 4 * cos(y * 0.017 + x * 0.004);
      px.data[i] = 118 + grain;
      px.data[i + 1] = 100 + grain;
      px.data[i + 2] = 132 + grain;
      px.data[i + 3] = 255;
    }
  c.putImageData(px, 0, 0);
  for (let i = 0; i < 900; i++) {
    c.fillStyle = next() < 0.5 ? '#2a183012' : '#ffe6d80c';
    c.fillRect(next() * 1024, next() * 736, range(2, 26), range(1, 5));
  }
  // The lane the cars take from the door to the lift is darker and smoother; oil under the lift.
  const ux = (x) => ((x + W) / (2 * W)) * 1024,
    uz = (zz) => ((zz + D) / (2 * D)) * 736,
    { x: bx, z: bz, yaw } = hall.bay,
    way = [sin(yaw), -cos(yaw)], // towards the nose
    mid = (door.from + door.to) / 2,
    track = (off, width, ink) => {
      c.strokeStyle = ink;
      c.lineWidth = width;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(ux(mid + off * 0.9), uz(-D));
      c.quadraticCurveTo(ux(bx - way[0] * 2.6 - way[1] * off), uz(bz - way[1] * 2.6 + way[0] * off), ux(bx + way[0] * 1.6 - way[1] * off), uz(bz + way[1] * 1.6 + way[0] * off));
      c.stroke();
    };
  for (let i = 0; i < 5; i++) track(0, 250 - i * 40, '#3a213f0b');
  // Rubber left by many arrivals.
  for (const off of [-0.74, 0.74]) {
    track(off, 15, '#22122820');
    track(off * 1.07, 9, '#22122816');
  }
  let g;
  for (let i = 0; i < 26; i++) {
    const x = range(60, 960),
      y = range(40, 700),
      r = range(9, 46);
    g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, i % 3 ? '#2a152f30' : '#ffd9c418');
    g.addColorStop(1, '#2a152f00');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // Slab joints every 3.5 m across and 2.5 m along.
  c.fillStyle = '#34203a66';
  for (let x = 256; x < 1024; x += 256) c.fillRect(x - 1.5, 0, 3, 736);
  for (let y = 184; y < 736; y += 184) c.fillRect(0, y - 1.5, 1024, 3);
  const t = new T.CanvasTexture(cv);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}

// ---- things that stand many times ----
function tyreShape() {
  const b = new Batch();
  tube(b, I, [-0.11, 0, 0], [0.11, 0, 0], 0.325, 0.325, RUBBER, 14);
  for (const s of [-1, 1]) {
    tube(b, I, [s * 0.11, 0, 0], [s * 0.125, 0, 0], 0.325, 0.29, 0x35243b, 14);
    tube(b, I, [s * 0.125, 0, 0], [s * 0.118, 0, 0], 0.29, 0.215, 0x241729, 14);
  }
  return shape(b);
}
// A rim with five spokes, its face towards +x.
function rimShape(mat) {
  const b = new Batch();
  tube(b, I, [-0.1, 0, 0], [0.105, 0, 0], 0.212, 0.212, 0xd8cfe0, 14);
  tube(b, I, [0.105, 0, 0], [0.085, 0, 0], 0.212, 0.19, 0xf2e8ee, 14);
  tube(b, I, [0.05, 0, 0], [0.1, 0, 0], 0.062, 0.05, 0xcabfd6, 8, 1);
  for (let i = 0; i < 5; i++) {
    const a = (i * TAU) / 5,
      p = (r, w, x) => new V(x, r * cos(a) - w * sin(a), r * sin(a) + w * cos(a));
    b.quad(p(0.05, -0.03, 0.09), p(0.05, 0.03, 0.09), p(0.2, 0.021, 0.07), p(0.2, -0.021, 0.07), 0xe9dfea);
    b.quad(p(0.05, -0.03, 0.09), p(0.2, -0.021, 0.07), p(0.2, -0.021, 0.04), p(0.05, -0.03, 0.05), 0xa99cb8);
    b.quad(p(0.05, 0.03, 0.09), p(0.2, 0.021, 0.07), p(0.2, 0.021, 0.04), p(0.05, 0.03, 0.05), 0xbfb2cb);
  }
  return shape(b, mat);
}
function drumShape() {
  const b = new Batch();
  for (let i = 0; i < 3; i++) {
    tube(b, I, [0, i * 0.29, 0], [0, i * 0.29 + 0.27, 0], 0.292, 0.292, 0xffffff, 12);
    tube(b, I, [0, i * 0.29 + 0.27, 0], [0, i * 0.29 + 0.29, 0], 0.305, 0.305, 0xd8d8d8, 12);
  }
  tube(b, I, [0, 0.855, 0], [0, 0.87, 0], 0.292, 0.27, 0xbdbdbd, 12, 1);
  tube(b, I, [0.15, 0.87, 0.05], [0.15, 0.9, 0.05], 0.035, 0.035, 0x595959, 6, 1);
  return shape(b);
}
function crateShape() {
  const b = new Batch();
  box(b, I, -0.5, 0.5, 0, 1, -0.5, 0.5, 0xffffff);
  // The tape across the lid and down the front.
  b.quad(new V(-0.09, 1.002, -0.5), new V(0.09, 1.002, -0.5), new V(0.09, 1.002, 0.5), new V(-0.09, 1.002, 0.5), 0xd9c9b6);
  b.quad(new V(0.502, 0.62, -0.09), new V(0.502, 0.62, 0.09), new V(0.502, 1, 0.09), new V(0.502, 1, -0.09), 0xd9c9b6);
  return shape(b);
}

// ---- the hall ----
function shell(solid, flat) {
  const wallUp = [0xa48cba, 0x977fae],
    wallLow = [0x54427a, 0x4b3a70],
    T0 = 0.26; // thickness of a wall
  // The inside of a wall: boards below, a pink line, sheet metal in strips above.
  const skin = (u0, u1, y0, y1, fixed, side) => {
    for (let u = u0; u < u1 - 1e-6; u += 0.7) {
      const e = min(u1, u + 0.7),
        i = Math.round(u / 0.7) & 1;
      for (const [a, c, k] of [
        [0, 1.12, wallLow[i]],
        [1.12, 1.19, PINK],
        [1.19, 9, wallUp[i]]
      ]) {
        const lo = max(y0, a),
          hi = min(y1, c);
        if (hi > lo) panel(solid, I, u, e, lo, hi, fixed, k, side);
      }
    }
  };
  // Back wall, with the bulk behind it for the sun's shadow.
  skin(-W, W, 0, H, D, false);
  box(solid, I, -W - T0, W + T0, 0, H, D + 0.02, D + T0, 0x5a4468);
  // Side walls with their gables.
  for (const s of [-1, 1]) {
    skin(-D, D, 0, H, s * W, true);
    box(solid, I, s * W + (s < 0 ? -T0 : 0.02), s * W + (s < 0 ? -0.02 : T0), 0, H, -D - T0, D + T0, 0x5a4468);
    const g = (z, y) => new V(s * W, y, z);
    for (let i = 0; i < 10; i++) {
      const z0 = -D + i,
        z1 = z0 + 1,
        top = (z) => H + (R - H) * (1 - abs(z) / D);
      solid.quad(g(z0, H), g(z1, H), g(z1, top(z1)), g(z0, top(z0)), wallUp[i & 1]);
    }
  }
  // The door wall: left of the door with its window, the lintel, right of the door.
  const z = -D;
  skin(-W, pane.from, 0, H, z, false);
  skin(pane.from, pane.to, 0, pane.sill, z, false);
  skin(pane.from, pane.to, pane.top, H, z, false);
  skin(pane.to, door.from, 0, H, z, false);
  skin(door.from, door.to, door.top, H, z, false);
  skin(door.to, W, 0, H, z, false);
  box(solid, I, -W - T0, pane.from, 0, H, z - T0, z - 0.02, 0x5a4468);
  box(solid, I, pane.from, pane.to, 0, pane.sill, z - T0, z - 0.02, 0x5a4468);
  box(solid, I, pane.from, pane.to, pane.top, H, z - T0, z - 0.02, 0x5a4468);
  box(solid, I, pane.to, door.from, 0, H, z - T0, z - 0.02, 0x5a4468);
  box(solid, I, door.from, door.to, door.top, H + 0.3, z - T0, z - 0.02, 0x5a4468);
  box(solid, I, door.to, W + T0, 0, H, z - T0, z - 0.02, 0x5a4468);
  // The window: a steel frame with six panes.
  const fw = 0.07;
  box(solid, I, pane.from - 0.05, pane.to + 0.05, pane.sill - 0.09, pane.sill, z - T0, z + 0.14, CREAM);
  for (let i = 0; i <= 3; i++) {
    const x = pane.from + ((pane.to - pane.from) * i) / 3;
    box(solid, I, x - fw / 2, x + fw / 2, pane.sill, pane.top, z - 0.16, z - 0.08, DARK);
  }
  for (let i = 1; i <= 2; i++) {
    const y = pane.sill + ((pane.top - pane.sill) * i) / 2;
    box(solid, I, pane.from, pane.to, y - fw / 2, y + fw / 2, z - 0.16, z - 0.08, DARK);
  }
  // The door: steel posts, the rolled-up shutter in its box, the guide rails and a pull chain.
  for (const x of [door.from, door.to]) box(solid, I, x - 0.14, x + 0.14, 0, door.top + 0.1, z - T0 - 0.02, z + 0.12, STEEL);
  box(solid, I, door.from - 0.14, door.to + 0.14, door.top, door.top + 0.16, z - T0 - 0.02, z + 0.12, STEEL);
  tube(solid, I, [door.from - 0.1, door.top + 0.36, z + 0.3], [door.to + 0.1, door.top + 0.36, z + 0.3], 0.27, 0.27, 0x8a7399, 10, 3);
  for (const x of [door.from - 0.12, door.to + 0.12]) box(solid, I, x - 0.05, x + 0.05, door.top + 0.05, door.top + 0.66, z, z + 0.6, DARK);
  for (let i = 0; i < 5; i++) {
    const y = door.top - 0.42 + i * 0.105;
    box(solid, I, door.from + 0.14, door.to - 0.14, y, y + 0.1, z + 0.05, z + 0.085, i & 1 ? 0xb89ab8 : 0xa587aa);
  }
  box(solid, I, door.from + 0.14, door.to - 0.14, door.top - 0.5, door.top - 0.42, z + 0.03, z + 0.105, AMBER);
  tube(solid, I, [door.to + 0.3, door.top + 0.3, z + 0.3], [door.to + 0.3, 1.2, z + 0.16], 0.012, 0.012, 0xcabfd6, 4);
  // Columns along the walls carry the trusses.
  const trussX = [-4.67, 0, 4.67];
  for (const x of trussX)
    for (const s of [-1, 1]) {
      if (s < 0 && x > door.from - 0.3 && x < door.to + 0.3) continue;
      box(solid, I, x - 0.09, x + 0.09, 0, H, s * D - (s > 0 ? 0.16 : 0), s * D + (s > 0 ? 0 : 0.16), STEEL);
    }
  // The roof: sheet metal in strips on both slopes, three skylights on the slope towards the sun.
  const roof = [0x46365e, 0x3e2f55],
    rise = (zz) => H + (R - H) * (1 - abs(zz) / D),
    lights = [
      [-4.2, -2.6],
      [-0.8, 0.8],
      [2.6, 4.2]
    ],
    sky0 = -3.3,
    sky1 = -1.5;
  for (let i = 0; i < 28; i++) {
    const x0 = -W + i * 0.5,
      x1 = x0 + 0.5,
      k = roof[i & 1],
      open = lights.some(([a, c]) => x0 >= a - 1e-6 && x1 <= c + 1e-6),
      strip = (z0, z1) => solid.quad(new V(x0, rise(z0), z0), new V(x1, rise(z0), z0), new V(x1, rise(z1), z1), new V(x0, rise(z1), z1), k);
    strip(0, D + 0.3);
    if (open) {
      strip(-D - 0.3, sky0);
      strip(sky1, 0);
    } else strip(-D - 0.3, 0);
  }
  for (const [a, c] of lights) {
    const bar = (x0, x1, z0, z1) =>
      solid.quad(new V(x0, rise(z0) - 0.03, z0), new V(x1, rise(z0) - 0.03, z0), new V(x1, rise(z1) - 0.03, z1), new V(x0, rise(z1) - 0.03, z1), CREAM);
    bar(a - 0.06, a + 0.04, sky0 - 0.06, sky1 + 0.06);
    bar(c - 0.04, c + 0.06, sky0 - 0.06, sky1 + 0.06);
    bar((a + c) / 2 - 0.03, (a + c) / 2 + 0.03, sky0, sky1);
    bar(a, c, sky0 - 0.06, sky0 + 0.04);
    bar(a, c, sky1 - 0.04, sky1 + 0.06);
  }
  // The trusses: tie beam, rafters, a king post and two struts; purlins run across them.
  const beam = (a, c, r, k = STEEL) => tube(solid, I, a, c, r, r, k, 4);
  for (const x of trussX) {
    box(solid, I, x - 0.07, x + 0.07, H - 0.07, H + 0.07, -D, D, STEEL);
    for (const s of [-1, 1]) {
      beam([x, H, s * D], [x, R - 0.12, 0], 0.075);
      beam([x, H + 0.05, s * 2.5], [x, rise(2.5) - 0.12, s * 2.5], 0.05, 0x7c6a93);
      beam([x, H + 0.05, s * 2.5], [x, R - 0.2, 0], 0.045, 0x7c6a93);
    }
    beam([x, H + 0.05, 0], [x, R - 0.12, 0], 0.055, 0x7c6a93);
  }
  for (const zz of [-3.9, -1.0, 1.4, 3.9]) beam([-W, rise(zz) - 0.09, zz], [W, rise(zz) - 0.09, zz], 0.05, 0x493758);
  beam([-W, R - 0.1, 0], [W, R - 0.1, 0], 0.07, 0x493758);
  return { trussX, rise };
}

// The light fittings: strip lights under the trusses, shaded work lamps on cords, paper lanterns
// in the door and a neon blossom on the back wall. Each one is a lit shape and a soft glow.
function lighting(solid, flat, root) {
  const glows = [];
  const halo = (x, y, z, size, tint, opacity, wide = 1) => {
    const g = glow(root, new V(x, y, z), size, tint, opacity);
    g.scale.set(size * wide, size, 1);
    glows.push(g);
  };
  // Strip lights, two tubes each, hung on chains.
  for (const [x, z, tint] of [
    [-2.4, -1.6, 0xffd9e6],
    [2.4, -1.6, 0xffe9cf],
    [-2.4, 1.9, 0xffe9cf],
    [2.4, 1.9, 0xffd9e6]
  ]) {
    box(solid, I, x - 0.95, x + 0.95, 3.74, 3.8, z - 0.12, z + 0.12, 0x4b3a5c, true);
    for (const s of [-1, 1]) {
      tube(flat, I, [x - 0.88, 3.715, z + s * 0.055], [x + 0.88, 3.715, z + s * 0.055], 0.024, 0.024, tint, 5, 3);
      tube(solid, I, [x + s * 0.8, 3.8, z], [x + s * 0.8, H, z], 0.008, 0.008, 0xcabfd6, 3);
    }
    halo(x, 3.66, z, 1.5, tint, 0.34, 2.3);
  }
  // Work lamps with enamel shades, over the bench and beside the lift.
  for (const [x, z, y] of [
    [1.2, 4.25, 2.75],
    [3.3, 4.25, 2.75],
    [-3.5, 4.0, 2.9],
    [0.6, 0.1, 3.8]
  ]) {
    tube(solid, I, [x, y + 0.24, z], [x, H + 0.6, z], 0.008, 0.008, DARK, 3);
    tube(solid, I, [x, y + 0.02, z], [x, y + 0.24, z], 0.26, 0.06, PINE, 10);
    tube(solid, I, [x, y, z], [x, y + 0.02, z], 0.27, 0.26, CREAM, 10);
    tube(flat, I, [x, y + 0.03, z], [x, y + 0.031, z], 0.2, 0.2, 0xfff0c4, 10, 2);
    ball(flat, I, [x, y + 0.03, z], 0.07, 0.08, 0.07, 0xffe7a8, 0xfff6dc, 0);
    halo(x, y - 0.04, z, 1.25, 0xffb65c, 0.62);
  }
  // Paper lanterns in the door, each a little different.
  for (const [x, y, r] of [
    [door.from + 0.75, 3.0, 0.2],
    [door.from + 1.5, 3.12, 0.17],
    [door.to - 0.7, 3.02, 0.2]
  ]) {
    const z = -D + 0.34;
    tube(solid, I, [x, y + r * 1.25, z], [x, door.top - 0.42, z], 0.006, 0.006, DARK, 3);
    ball(flat, I, [x, y, z], r, r * 1.2, r, 0xff7d4a, 0xffc978, 1);
    for (const s of [-1, 1]) tube(solid, I, [x, y + s * r * 1.14, z], [x, y + s * r * 1.26, z], r * 0.5, r * 0.5, DARK, 8, 3);
    halo(x, y, z + 0.05, r * 6.5, 0xff8a3c, 0.6);
  }
  // The neon sign: a cherry blossom in pink tubes over a violet wave, on a dark board.
  const cx = -3.5,
    cy = 2.85,
    zz = D - 0.07;
  box(solid, I, cx - 1.15, cx + 1.15, cy - 0.95, cy + 0.78, D - 0.05, D - 0.015, 0x3b2744);
  const petal = (t) => 0.3 + 0.27 * abs(cos(2.5 * t)) ** 0.7,
    P = (t, k = 1) => [cx + k * petal(t) * sin(t), cy + 0.1 + k * petal(t) * cos(t), zz - 0.03];
  for (let i = 0; i < 50; i++) tube(flat, I, P((i * TAU) / 50), P(((i + 1) * TAU) / 50), 0.019, 0.019, 0xff9fc6, 4);
  for (let i = 0; i < 5; i++) {
    const t = ((i + 0.5) * TAU) / 5;
    tube(flat, I, [cx + 0.07 * sin(t), cy + 0.1 + 0.07 * cos(t), zz - 0.03], [cx + 0.2 * sin(t), cy + 0.1 + 0.2 * cos(t), zz - 0.03], 0.013, 0.013, 0xffe0a8, 4);
  }
  for (let i = 0; i < 16; i++) {
    const w = (j) => [cx - 0.92 + (1.84 * j) / 16, cy - 0.72 + 0.07 * sin(j * 1.18), zz - 0.03];
    tube(flat, I, w(i), w(i + 1), 0.017, 0.017, 0xb49bff, 4);
  }
  halo(cx, cy + 0.1, zz - 0.12, 2.5, 0xff4d94, 0.5);
  halo(cx, cy - 0.72, zz - 0.12, 1.2, 0x9a7dff, 0.42, 2.2);
  return glows;
}

// ---- the furniture ----
function bench(solid, metal, flat) {
  // The workbench: a thick wooden top on a steel frame, a shelf underneath.
  const x0 = 0.3,
    x1 = 4.5,
    z0 = D - 0.86,
    z1 = D - 0.04;
  box(solid, I, x0, x1, 0.86, 0.94, z0, z1, WOOD);
  for (let i = 0; i < 6; i++) panel(solid, I, x0 + i * 0.7, x0 + i * 0.7 + 0.69, 0.862, 0.938, z0 - 0.002, i & 1 ? 0xc98f68 : 0xe0ac7e);
  for (const x of [x0 + 0.08, (x0 + x1) / 2, x1 - 0.08]) for (const z of [z0 + 0.07, z1 - 0.07]) box(solid, I, x - 0.035, x + 0.035, 0, 0.86, z - 0.035, z + 0.035, STEEL);
  box(solid, I, x0 + 0.05, x1 - 0.05, 0.26, 0.3, z0 + 0.05, z1 - 0.05, 0x7c6a93);
  // Drawers on the right, a vice, a small toolbox, cans, a helmet and a kettle on top.
  box(solid, I, x1 - 1.0, x1 - 0.1, 0.36, 0.86, z0 + 0.03, z1 - 0.1, TEAL);
  for (let i = 0; i < 3; i++) {
    panel(solid, I, x1 - 0.96, x1 - 0.14, 0.4 + i * 0.155, 0.53 + i * 0.155, z0 + 0.025, 0x3bb0a2);
    box(metal, I, x1 - 0.7, x1 - 0.4, 0.455 + i * 0.155, 0.475 + i * 0.155, z0, z0 + 0.025, 0xe9dfea);
  }
  const vx = x0 + 0.42;
  box(metal, I, vx - 0.09, vx + 0.09, 0.94, 1.0, z0 + 0.02, z0 + 0.3, 0x8f86a8);
  box(solid, I, vx - 0.075, vx + 0.075, 1.0, 1.13, z0 + 0.16, z0 + 0.25, HOT);
  box(solid, I, vx - 0.075, vx + 0.075, 1.0, 1.13, z0 + 0.02, z0 + 0.08, HOT);
  tube(metal, I, [vx, 1.05, z0 - 0.06], [vx, 1.05, z0 + 0.2], 0.018, 0.018, 0xe9dfea, 6);
  tube(metal, I, [vx - 0.11, 1.05, z0 - 0.05], [vx + 0.11, 1.05, z0 - 0.05], 0.009, 0.009, 0xe9dfea, 4);
  box(solid, I, 1.55, 2.05, 0.94, 1.1, z0 + 0.28, z0 + 0.52, HOT);
  box(solid, I, 1.57, 2.03, 1.1, 1.14, z0 + 0.3, z0 + 0.5, 0xc7356f);
  tube(metal, I, [1.68, 1.17, z0 + 0.4], [1.92, 1.17, z0 + 0.4], 0.012, 0.012, 0xe9dfea, 4);
  for (const [x, z, k, h] of [
    [2.35, z0 + 0.5, AMBER, 0.2],
    [2.5, z0 + 0.58, TEAL, 0.24],
    [2.62, z0 + 0.46, CREAM, 0.16],
    [3.95, z0 + 0.62, PINK, 0.22]
  ]) {
    tube(solid, I, [x, 0.94, z], [x, 0.94 + h, z], 0.045, 0.045, k, 8, 1);
    tube(solid, I, [x, 0.94 + h, z], [x, 0.97 + h, z], 0.02, 0.016, DARK, 6, 1);
  }
  const hm = at(3.25, 1.07, z0 + 0.42, 0.5);
  ball(solid, hm, [0, 0, 0], 0.135, 0.13, 0.155, HOT, 0xff8fab, 1);
  panel(solid, hm, -0.09, 0.09, -0.02, 0.06, -0.153, 0x2a1c33);
  box(solid, hm, -0.14, 0.14, 0.0, 0.03, -0.05, 0.06, CREAM);
  // Boxes and a jack on the shelf below.
  for (const [x, w, h, k] of [
    [0.55, 0.5, 0.3, 0xd9a274],
    [1.15, 0.42, 0.38, 0xe7b98c],
    [1.72, 0.5, 0.26, PINK],
    [2.4, 0.56, 0.34, 0xd9a274]
  ])
    box(solid, I, x, x + w, 0.3, 0.3 + h, z0 + 0.16, z0 + 0.6, k);
  // The tool wall: a board with hooks, the tools in rows, each in its place.
  const bz = D - 0.045,
    b0 = 0.5,
    b1 = 4.3;
  box(solid, I, b0, b1, 1.3, 2.62, bz, D - 0.012, 0xcfae98);
  for (const y of [1.3, 2.58]) box(solid, I, b0 - 0.03, b1 + 0.03, y, y + 0.045, bz - 0.02, D - 0.012, BARK);
  for (const x of [b0 - 0.03, b1 - 0.015]) box(solid, I, x, x + 0.045, 1.3, 2.62, bz - 0.02, D - 0.012, BARK);
  // Spanners by size.
  for (let i = 0; i < 9; i++) {
    const x = b0 + 0.2 + i * 0.105,
      len = 0.5 - i * 0.03,
      top = 2.48;
    box(metal, I, x - 0.012, x + 0.012, top - len, top, bz - 0.02, bz - 0.008, 0xe9dfea);
    tube(metal, I, [x, top + 0.005, bz - 0.022], [x, top + 0.005, bz - 0.006], 0.03, 0.03, 0xe9dfea, 6, 3);
    tube(metal, I, [x, top - len, bz - 0.022], [x, top - len, bz - 0.006], 0.024, 0.024, 0xd4c8dc, 6, 3);
  }
  // Screwdrivers with coloured handles.
  for (let i = 0; i < 7; i++) {
    const x = b0 + 1.35 + i * 0.1,
      k = [PINK, AMBER, TEAL, PINK, CREAM, AMBER, TEAL][i];
    tube(solid, I, [x, 2.3, bz - 0.03], [x, 2.47, bz - 0.03], 0.022, 0.026, k, 6, 3);
    tube(metal, I, [x, 2.3 - 0.16 - (i % 3) * 0.04, bz - 0.03], [x, 2.3, bz - 0.03], 0.007, 0.007, 0xe9dfea, 4);
  }
  // Hammers, a mallet, pliers.
  for (const [x, k, w] of [
    [b0 + 2.25, WOOD, 0.085],
    [b0 + 2.5, WOOD, 0.07],
    [b0 + 2.76, PINK, 0.1]
  ]) {
    box(solid, I, x - 0.014, x + 0.014, 2.02, 2.42, bz - 0.035, bz - 0.01, k);
    box(metal, I, x - w, x + w, 2.4, 2.4 + w * 0.8, bz - 0.05, bz - 0.005, w > 0.09 ? 0x4a3859 : 0xcabfd6);
  }
  for (let i = 0; i < 3; i++) {
    const x = b0 + 3.08 + i * 0.2;
    for (const s of [-1, 1]) {
      tube(solid, I, [x + s * 0.035, 2.08, bz - 0.025], [x + s * 0.008, 2.3, bz - 0.025], 0.013, 0.012, [HOT, TEAL, AMBER][i], 5);
      tube(metal, I, [x + s * 0.008, 2.3, bz - 0.025], [x - s * 0.012, 2.43, bz - 0.025], 0.011, 0.007, 0xe9dfea, 4);
    }
  }
  // A saw, a square, tape and a row of sockets on a rail.
  const saw = (u, y) => new V(b0 + 0.25 + u, 1.48 + y, bz - 0.02);
  metal.quad(saw(0.18, 0.02), saw(0.86, 0.1), saw(0.86, 0.16), saw(0.18, 0.2), 0xe9dfea);
  box(solid, I, b0 + 0.22, b0 + 0.46, 1.46, 1.72, bz - 0.045, bz - 0.01, WOOD);
  box(metal, I, b0 + 1.3, b0 + 1.34, 1.45, 1.95, bz - 0.022, bz - 0.01, 0xe9dfea);
  box(metal, I, b0 + 1.3, b0 + 1.62, 1.45, 1.49, bz - 0.03, bz - 0.01, 0xe9dfea);
  for (const [x, y, r, k] of [
    [b0 + 1.95, 1.62, 0.085, AMBER],
    [b0 + 2.2, 1.6, 0.065, 0x4a3859],
    [b0 + 2.42, 1.63, 0.09, TEAL]
  ]) {
    tube(solid, I, [x, y, bz - 0.05], [x, y, bz - 0.01], r, r, k, 10, 2);
    tube(solid, I, [x, y, bz - 0.052], [x, y, bz - 0.05], r * 0.45, r * 0.45, DARK, 8, 2);
  }
  box(solid, I, b0 + 2.75, b0 + 3.7, 1.52, 1.56, bz - 0.04, bz - 0.01, DARK);
  for (let i = 0; i < 9; i++) tube(metal, I, [b0 + 2.82 + i * 0.1, 1.56, bz - 0.03], [b0 + 2.82 + i * 0.1, 1.6 + i * 0.006, bz - 0.03], 0.022 + i * 0.0022, 0.022 + i * 0.0022, 0xe9dfea, 6, 1);
  // A small shelf with spray cans over the board, and a clock.
  box(solid, I, b0 + 0.3, b0 + 1.7, 2.84, 2.88, D - 0.26, D - 0.012, BARK);
  for (let i = 0; i < 7; i++) {
    const x = b0 + 0.42 + i * 0.18,
      k = [PINK, CREAM, TEAL, AMBER, VIOLET, HOT, CREAM][i];
    tube(solid, I, [x, 2.88, D - 0.14], [x, 3.07, D - 0.14], 0.036, 0.036, k, 7, 1);
    tube(solid, I, [x, 3.07, D - 0.14], [x, 3.1, D - 0.14], 0.016, 0.016, CREAM, 5, 1);
  }
  tube(solid, I, [b1 - 0.5, 3.05, D - 0.05], [b1 - 0.5, 3.05, D - 0.012], 0.21, 0.21, DARK, 14, 2);
  tube(solid, I, [b1 - 0.5, 3.05, D - 0.056], [b1 - 0.5, 3.05, D - 0.05], 0.18, 0.18, CREAM, 14, 2);
  box(solid, at(b1 - 0.5, 3.05, D - 0.06, 0), -0.008, 0.008, 0, 0.13, -0.004, 0, DARK);
  box(solid, at(b1 - 0.5, 3.05, D - 0.06, 0), 0, 0.1, -0.008, 0.008, -0.004, 0, HOT);
}

// The corner to sit in: an old sofa, a crate for a table, a kettle and cups, posters above.
function corner(solid, flat) {
  const m = at(-3.5, 0, D - 0.5);
  box(solid, m, -1.05, 1.05, 0.12, 0.42, -0.38, 0.4, 0x2a8a80);
  box(solid, m, -1.05, 1.05, 0.42, 0.92, 0.2, 0.42, 0x2f9a8f);
  for (const s of [-1, 1]) {
    box(solid, m, s * 1.05 - (s < 0 ? 0.2 : 0), s * 1.05 + (s < 0 ? 0 : 0.2), 0.08, 0.64, -0.4, 0.42, 0x257a72);
    box(solid, m, s * 0.5 - 0.48, s * 0.5 + 0.48, 0.42, 0.52, -0.36, 0.2, 0x3bb0a2);
  }
  ball(solid, m, [-0.7, 0.66, 0.08], 0.22, 0.2, 0.1, HOT, 0xff8fab, 0);
  ball(solid, m, [0.62, 0.64, 0.06], 0.2, 0.19, 0.1, AMBER, 0xffe08a, 0);
  for (const x of [-1.1, 1.1]) for (const z of [-0.3, 0.32]) box(solid, m, x - 0.04, x + 0.04, 0, 0.12, z - 0.04, z + 0.04, DARK);
  // A crate as a table.
  const t = at(-1.85, 0, D - 0.5, 0.2);
  box(solid, t, -0.36, 0.36, 0, 0.36, -0.26, 0.26, WOOD);
  for (const y of [0.1, 0.22]) box(solid, t, -0.365, 0.365, y, y + 0.03, -0.265, 0.265, BARK);
  tube(solid, t, [-0.16, 0.36, 0.02], [-0.16, 0.5, 0.02], 0.075, 0.06, CREAM, 8, 1);
  tube(solid, t, [-0.16, 0.5, 0.02], [-0.16, 0.53, 0.02], 0.025, 0.02, DARK, 6, 1);
  tube(solid, t, [-0.09, 0.46, 0.02], [-0.02, 0.5, 0.02], 0.014, 0.01, CREAM, 4);
  for (const [x, z, k] of [
    [0.1, -0.08, PINK],
    [0.22, 0.08, CREAM]
  ])
    tube(solid, t, [x, 0.36, z], [x, 0.44, z], 0.032, 0.038, k, 7);
  box(solid, t, -0.02, 0.26, 0.36, 0.385, 0.1, 0.24, 0xffd0d8);
  // Posters: plain shapes in the pass's colours (a sun over hills, stripes, a mountain).
  const wall = D - 0.03,
    sun = (x, y, w, h) => {
      box(solid, I, x, x + w, y, y + h, wall, D - 0.012, 0x4a2a55);
      for (let i = 0; i < 4; i++) panel(solid, I, x + 0.04, x + w - 0.04, y + 0.04 + (i * (h - 0.08)) / 4, y + 0.04 + ((i + 1) * (h - 0.08)) / 4, wall - 0.002, [0x6a3f7a, 0xc0508a, 0xff7a8f, 0xffb27a][i]);
      const cx = x + w / 2,
        cy = y + h * 0.52;
      for (let i = 0; i < 12; i++)
        solid.tri(new V(cx, cy, wall - 0.004), new V(cx + 0.19 * cos((i * TAU) / 12), cy + 0.19 * sin((i * TAU) / 12), wall - 0.004), new V(cx + 0.19 * cos(((i + 1) * TAU) / 12), cy + 0.19 * sin(((i + 1) * TAU) / 12), wall - 0.004), 0xffe9a8);
      solid.tri(new V(x + 0.04, y + 0.04, wall - 0.006), new V(x + w * 0.62, y + 0.04, wall - 0.006), new V(x + w * 0.3, y + h * 0.42, wall - 0.006), 0x3b2450);
      solid.tri(new V(x + w * 0.38, y + 0.04, wall - 0.007), new V(x + w - 0.04, y + 0.04, wall - 0.007), new V(x + w * 0.7, y + h * 0.34, wall - 0.007), 0x553069);
    };
  sun(-6.35, 1.65, 0.9, 1.25);
  // Stripes, hung a little crooked.
  const s = at(-5.0, 2.2, wall, 0);
  s.multiply(new T.Matrix4().makeRotationZ(-0.035));
  box(solid, s, -0.32, 0.32, -0.46, 0.46, 0, 0.018, CREAM);
  for (let i = 0; i < 3; i++) {
    const c = (u, v) => pt(s, u, v, -0.003);
    solid.quad(c(-0.28, -0.4 + i * 0.22), c(0.28, -0.12 + i * 0.22), c(0.28, 0.02 + i * 0.22), c(-0.28, -0.26 + i * 0.22), [HOT, AMBER, TEAL][i]);
  }
  // A paper calendar and a row of trophies on a board over the sofa... kept plain.
  box(solid, I, -1.7, -1.25, 1.55, 2.15, wall, D - 0.012, CREAM);
  panel(solid, I, -1.7, -1.25, 1.98, 2.15, wall - 0.002, HOT);
  for (let i = 0; i < 12; i++) panel(solid, I, -1.66 + (i % 4) * 0.1, -1.6 + (i % 4) * 0.1, 1.62 + Math.floor(i / 4) * 0.11, 1.69 + Math.floor(i / 4) * 0.11, wall - 0.002, i === 6 ? PINK : 0xd9c9c0);
}

// Along the left wall: the tyre rack with rims, a stack of tyres, shelves full of parts boxes.
function stores(solid, metal, root, steelLook) {
  const x = -W + 0.06,
    tyres = [],
    rims = [];
  const rack = (z0, z1, levels) => {
    for (const z of [z0, z1]) for (const dx of [0.04, 0.62]) box(solid, I, x + dx - 0.03, x + dx + 0.03, 0, levels.at(-1) + 0.78, z - 0.03, z + 0.03, STEEL);
    for (const y of levels) for (const dx of [0.12, 0.54]) tube(metal, I, [x + dx, y, z0], [x + dx, y, z1], 0.022, 0.022, 0xd4c8dc, 5);
  };
  rack(-1.3, 1.6, [0.36, 1.32, 2.28]);
  for (const [y, n] of [
    [0.36, 4],
    [1.32, 4],
    [2.28, 3]
  ])
    for (let i = 0; i < n; i++) {
      const m = at(x + 0.33, y + 0.335, -0.95 + i * 0.7 + range(-0.02, 0.02), range(-0.06, 0.06));
      m.multiply(new T.Matrix4().makeRotationX(range(0, TAU)));
      tyres.push(m);
      rims.push(m);
    }
  // A stack by the window and one tyre leaning on it.
  for (let i = 0; i < 4; i++) {
    const m = at(-6.0 + range(-0.03, 0.03), 0.125 + i * 0.25, -3.3 + range(-0.03, 0.03), range(0, TAU));
    m.multiply(new T.Matrix4().makeRotationZ(PI / 2));
    tyres.push(m);
    if (i === 3) rims.push(m);
  }
  const lean = at(-5.32, 0.31, -3.05, 0.5);
  lean.multiply(new T.Matrix4().makeRotationZ(0.3));
  tyres.push(lean);
  many(root, tyreShape(), terrain, tyres);
  many(root, rimShape(steelLook), steelLook, rims);
  // Shelves with boxes of parts.
  const z0 = 2.15,
    z1 = 4.25,
    crates = [],
    tints = [];
  for (const z of [z0, z1]) for (const dx of [0.04, 0.58]) box(solid, I, x + dx - 0.025, x + dx + 0.025, 0, 2.75, z - 0.025, z + 0.025, STEEL);
  for (const y of [0.12, 0.78, 1.44, 2.1]) {
    box(solid, I, x, x + 0.62, y - 0.035, y, z0, z1, 0x8a7399);
    let z = z0 + 0.06;
    while (z < z1 - 0.3) {
      const w = range(0.26, 0.52),
        h = range(0.22, 0.5),
        d = range(0.34, 0.5);
      if (z + w > z1 - 0.04) break;
      if (next() < 0.86) {
        crates.push(new T.Matrix4().compose(new V(x + 0.06 + d / 2, y, z + w / 2), new T.Quaternion().setFromAxisAngle(Y, range(-0.05, 0.05)), new V(d, h, w)));
        tints.push(pick([0xe0ac7e, 0xd9a274, 0xe7b98c, 0xff8fab, 0xffe0c4, 0x4ab7a8, 0xffc978, 0xd9a274]));
      }
      z += w + range(0.02, 0.08);
    }
  }
  many(root, crateShape(), terrain, crates, tints);
}

// Oil drums left of the door; along the right wall the compressor with its hose, the
// rolling tool chest, the lift's pump, a spoiler on hooks, and the engine on its stand.
function trade(solid, metal, flat, root) {
  const drums = [],
    tints = [];
  for (const [x, z, k, y] of [
    [-1.25, -4.45, 0x2f9a8f, 0],
    [-1.95, -4.52, 0xff7a9a, 0],
    [-2.68, -4.44, 0xffc35a, 0],
    [-1.6, -4.5, 0xffebdc, 0.875]
  ]) {
    drums.push(at(x, y, z, range(0, TAU), y ? 0.82 : 1));
    tints.push(k);
  }
  many(root, drumShape(), terrain, drums, tints);
  // A funnel and a drip tray by the drums.
  tube(solid, I, [-2.68, 0.875, -4.44], [-2.68, 1.0, -4.44], 0.03, 0.14, CREAM, 8);
  box(solid, I, -3.6, -3.05, 0, 0.07, -4.75, -4.35, 0x4a3859);
  // The compressor: a tank on wheels, the motor on top, a coiled hose on the wall.
  const c = at(6.45, 0, -3.3);
  tube(solid, c, [0, 0.42, -0.5], [0, 0.42, 0.5], 0.27, 0.27, PINE, 10);
  for (const s of [-1, 1]) ball(solid, c, [0, 0.42, s * 0.5], 0.27, 0.27, 0.12, PINE, 0x2f9a8f, 0);
  box(solid, c, -0.16, 0.16, 0.69, 0.92, -0.3, 0.1, 0x4a3859);
  tube(metal, c, [0, 0.8, 0.1], [0, 0.8, 0.3], 0.12, 0.12, 0xcabfd6, 8, 1);
  for (const s of [-1, 1]) tube(solid, c, [-0.2, 0.1, s * 0.38], [0.2, 0.1, s * 0.38], 0.1, 0.1, RUBBER, 8, 3);
  for (let i = 0; i < 12; i++) {
    const p = (j) => [W - 0.06 - (j % 3) * 0.02, 1.75 + 0.2 * sin((j * TAU) / 12), -3.3 + 0.2 * cos((j * TAU) / 12)];
    tube(solid, I, p(i), p(i + 1), 0.016, 0.016, ORANGE, 4);
  }
  box(solid, I, W - 0.09, W - 0.02, 1.9, 1.98, -3.36, -3.24, DARK);
  // The tool chest: drawers with bright pulls, a top box, a radio on it.
  const t = at(6.4, 0, 0.75, PI / 2);
  for (const sx of [-0.38, 0.38]) for (const sz of [-0.2, 0.2]) tube(solid, t, [sx - 0.02, 0.05, sz], [sx + 0.02, 0.05, sz], 0.05, 0.05, RUBBER, 8, 3);
  box(solid, t, -0.46, 0.46, 0.1, 0.98, -0.27, 0.27, HOT);
  box(solid, t, -0.48, 0.48, 0.98, 1.02, -0.29, 0.29, 0x4a3859);
  [0.16, 0.34, 0.5, 0.64, 0.76, 0.87].forEach((y, i, all) => {
    const h = (all[i + 1] || 0.97) - y - 0.02;
    panel(solid, t, -0.43, 0.43, y, y + h, -0.275, 0xf25590);
    box(metal, t, -0.3, 0.3, y + h - 0.035, y + h - 0.015, -0.3, -0.275, 0xf2e8ee);
  });
  box(solid, t, -0.42, 0.42, 1.02, 1.36, -0.24, 0.24, HOT);
  for (let i = 0; i < 3; i++) {
    panel(solid, t, -0.39, 0.39, 1.05 + i * 0.1, 1.13 + i * 0.1, -0.245, 0xf25590);
    box(metal, t, -0.25, 0.25, 1.105 + i * 0.1, 1.12 + i * 0.1, -0.265, -0.245, 0xf2e8ee);
  }
  box(solid, t, -0.3, 0.12, 1.36, 1.56, -0.1, 0.1, 0x4a3859);
  for (const sx of [-0.2, 0.02]) tube(solid, t, [sx, 1.46, -0.105], [sx, 1.46, -0.1], 0.065, 0.065, 0xcabfd6, 8, 2);
  tube(metal, t, [0.1, 1.56, 0.06], [0.24, 1.9, 0.08], 0.004, 0.004, 0xe9dfea, 3);
  // A spoiler waiting on wall hooks, and a strip of plain pennants.
  const sp = (u, y, d) => new V(W - 0.1 - d, 2.55 + y, 2.2 + u);
  solid.quad(sp(-0.75, 0, 0), sp(0.75, 0, 0), sp(0.75, 0.03, 0.3), sp(-0.75, 0.03, 0.3), VIOLET);
  solid.quad(sp(-0.75, -0.03, 0), sp(0.75, -0.03, 0), sp(0.75, 0, 0.3), sp(-0.75, 0, 0.3), 0x7558a8);
  for (const u of [-0.75, 0.75]) solid.quad(sp(u, -0.12, -0.02), sp(u, -0.12, 0.34), sp(u, 0.14, 0.34), sp(u, 0.14, -0.02), 0xa58be0);
  for (const u of [-0.4, 0.4]) box(solid, I, W - 0.1, W - 0.02, 2.36, 2.52, 2.2 + u - 0.02, 2.2 + u + 0.02, DARK);
  for (let i = 0; i < 9; i++) {
    const z = -1.0 + i * 0.42,
      sag = 0.1 * sin((i / 8) * PI),
      k = [PINK, CREAM, AMBER, TEAL, VIOLET][i % 5];
    solid.tri(new V(W - 0.04, 3.55 - sag, z - 0.15), new V(W - 0.04, 3.55 - sag, z + 0.15), new V(W - 0.04, 3.17 - sag, z), k);
  }
  // On the right wall: the fuse box with its conduits, an extinguisher, a shelf of oil cans and a poster.
  box(solid, I, W - 0.16, W - 0.02, 1.35, 2.0, -4.55, -4.1, 0x8a7399);
  box(solid, I, W - 0.175, W - 0.16, 1.4, 1.95, -4.5, -4.15, 0xa48cba);
  tube(flat, I, [W - 0.18, 1.85, -4.24], [W - 0.176, 1.85, -4.24], 0.018, 0.018, 0x6dffb0, 6, 2);
  for (const zz of [-4.42, -4.3]) tube(solid, I, [W - 0.06, 2.0, zz], [W - 0.06, H, zz], 0.018, 0.018, 0x7c6a93, 4);
  tube(solid, I, [W - 0.06, 3.3, -4.3], [W - 0.06, 3.3, 4.6], 0.018, 0.018, 0x7c6a93, 4);
  tube(solid, I, [W - 0.16, 0.72, -1.7], [W - 0.16, 1.2, -1.7], 0.075, 0.075, 0xf0304f, 8, 1);
  tube(solid, I, [W - 0.16, 1.2, -1.7], [W - 0.16, 1.3, -1.7], 0.03, 0.03, DARK, 6, 1);
  box(solid, I, W - 0.1, W - 0.02, 0.9, 1.0, -1.78, -1.62, DARK);
  box(solid, I, W - 0.3, W - 0.02, 2.32, 2.36, -4.0, -2.45, BARK);
  for (const zz of [-3.9, -2.55]) box(solid, I, W - 0.28, W - 0.02, 2.14, 2.32, zz - 0.02, zz + 0.02, DARK);
  [TEAL, AMBER, AMBER, CREAM, HOT, TEAL, VIOLET, AMBER].forEach((k, i) => {
    const zz = -3.82 + i * 0.17 + (i > 4 ? 0.08 : 0),
      tall = 0.2 + (i % 3) * 0.05;
    tube(solid, I, [W - 0.16, 2.36, zz], [W - 0.16, 2.36 + tall, zz], 0.06, 0.06, k, 7, 1);
    tube(solid, I, [W - 0.16, 2.36 + tall, zz], [W - 0.16, 2.4 + tall, zz], 0.02, 0.02, DARK, 5, 1);
  });
  const wx = W - 0.03;
  box(solid, I, wx, W - 0.012, 1.7, 2.95, -1.25, -0.2, 0x2f2444);
  [0x3d2a63, 0x7a4b9a, 0xd35d9a, 0xff9a7a].forEach((k, i) => panel(solid, I, -1.2, -0.25, 1.75 + i * 0.2875, 2.0375 + i * 0.2875, wx - 0.003, k, true));
  solid.tri(new V(wx - 0.005, 1.75, -1.2), new V(wx - 0.005, 1.75, -0.45), new V(wx - 0.005, 2.5, -0.86), 0x251a3d);
  solid.tri(new V(wx - 0.006, 1.75, -0.8), new V(wx - 0.006, 1.75, -0.25), new V(wx - 0.006, 2.22, -0.5), 0x3a2757);
  for (let i = 0; i < 10; i++)
    solid.tri(new V(wx - 0.004, 2.56, -0.52), new V(wx - 0.004, 2.56 + 0.15 * cos((i * TAU) / 10), -0.52 + 0.15 * sin((i * TAU) / 10)), new V(wx - 0.004, 2.56 + 0.15 * cos(((i + 1) * TAU) / 10), -0.52 + 0.15 * sin(((i + 1) * TAU) / 10)), 0xffe9a8);
  // Left of the door: a shelf with three helmets over the drums, and a broom in the corner.
  box(solid, I, -3.3, -0.95, 2.05, 2.09, -D + 0.02, -D + 0.34, BARK);
  for (const x of [-3.2, -1.05]) box(solid, I, x - 0.02, x + 0.02, 1.85, 2.05, -D + 0.02, -D + 0.3, DARK);
  [
    [-2.85, HOT, 0xff8fab],
    [-2.15, 0xffebdc, 0xffffff],
    [-1.45, TEAL, 0x7fd8c8]
  ].forEach(([x, k, top], i) => {
    const hm = at(x, 2.22, -D + 0.18, PI - 0.4 + i * 0.4);
    ball(solid, hm, [0, 0, 0], 0.135, 0.13, 0.155, k, top, 1);
    panel(solid, hm, -0.09, 0.09, -0.02, 0.06, -0.153, 0x2a1c33);
  });
  tube(solid, I, [-3.75, 0, -D + 0.12], [-3.6, 1.5, -D + 0.05], 0.014, 0.014, WOOD, 5);
  box(solid, at(-3.75, 0, -D + 0.14, 0.3), -0.16, 0.16, 0, 0.12, -0.03, 0.03, 0xffc35a);
  // The lift's pump: a column with a lever and a hose along the floor.
  const p = at(6.35, 0, 2.0);
  box(solid, p, -0.14, 0.14, 0, 0.12, -0.14, 0.14, DARK);
  box(solid, p, -0.07, 0.07, 0.12, 1.05, -0.07, 0.07, AMBER);
  box(solid, p, -0.13, 0.13, 1.05, 1.36, -0.1, 0.1, 0x4a3859);
  tube(flat, p, [-0.135, 1.26, 0], [-0.13, 1.26, 0], 0.03, 0.03, 0x6dffb0, 6, 2);
  tube(flat, p, [-0.135, 1.16, 0], [-0.13, 1.16, 0], 0.03, 0.03, 0xff5d6c, 6, 2);
  tube(metal, p, [0, 1.36, 0], [-0.16, 1.62, 0], 0.012, 0.012, 0xe9dfea, 4);
  ball(solid, p, [-0.16, 1.63, 0], 0.03, 0.03, 0.03, DARK, DARK, 0);
  // The engine on its stand: an inline four with a red cam cover, a turbo and its gearbox bell.
  const e = at(5.05, 0, 3.35, -2.3);
  for (const s of [-1, 1]) {
    box(solid, e, -0.5, 0.75, 0.08, 0.14, s * 0.36 - 0.035, s * 0.36 + 0.035, STEEL);
    for (const ex of [-0.45, 0.7]) tube(solid, e, [ex, 0.045, s * 0.36 - 0.02], [ex, 0.045, s * 0.36 + 0.02], 0.045, 0.045, RUBBER, 6, 3);
  }
  box(solid, e, 0.6, 0.68, 0.08, 0.14, -0.36, 0.36, STEEL);
  box(solid, e, 0.58, 0.7, 0.14, 0.98, -0.06, 0.06, STEEL);
  tube(metal, e, [0.42, 0.9, 0], [0.64, 0.9, 0], 0.07, 0.07, 0xcabfd6, 8);
  box(metal, e, -0.42, 0.34, 0.6, 1.04, -0.21, 0.21, 0x8f86a8);
  box(metal, e, -0.44, 0.36, 0.46, 0.6, -0.24, 0.24, 0x6f6688);
  box(solid, e, -0.4, 0.32, 1.04, 1.16, -0.17, 0.17, HOT);
  for (let i = 0; i < 4; i++) {
    const ex = -0.31 + i * 0.18;
    tube(solid, e, [ex, 1.16, 0], [ex, 1.2, 0], 0.035, 0.035, DARK, 6, 1);
    tube(metal, e, [ex, 0.92, 0.21], [ex, 0.86, 0.42], 0.035, 0.035, 0xe9dfea, 6);
    tube(metal, e, [ex, 0.94, -0.21], [ex * 0.45 - 0.05, 0.8, -0.4], 0.03, 0.03, 0xffb48a, 6);
  }
  tube(metal, e, [-0.36, 0.86, 0.44], [0.3, 0.86, 0.44], 0.06, 0.06, 0xe9dfea, 8, 3);
  tube(metal, e, [-0.05, 0.78, -0.42], [-0.05, 0.6, -0.44], 0.045, 0.05, 0xffb48a, 6);
  tube(metal, e, [-0.05, 0.52, -0.56], [-0.05, 0.52, -0.36], 0.13, 0.13, 0xe9dfea, 10, 3);
  tube(metal, e, [-0.05, 0.52, -0.6], [-0.05, 0.52, -0.56], 0.06, 0.09, 0xd4c8dc, 8, 2);
  for (const [y, r] of [
    [0.56, 0.1],
    [0.82, 0.075],
    [0.98, 0.05]
  ])
    tube(metal, e, [-0.47, y, y > 0.9 ? 0.1 : 0], [-0.42, y, y > 0.9 ? 0.1 : 0], r, r, 0xd4c8dc, 10, 2);
  tube(metal, e, [0.34, 0.74, 0], [0.44, 0.74, 0], 0.24, 0.17, 0x8f86a8, 10);
  // A trolley jack, a stool and an oil pan wait near the lift.
  const j = at(-5.5, 0, 4.45, 1.25);
  box(solid, j, -0.14, 0.14, 0.05, 0.15, -0.45, 0.3, HOT);
  tube(metal, j, [0, 0.15, -0.36], [0, 0.2, -0.36], 0.07, 0.07, 0xcabfd6, 8, 1);
  tube(metal, j, [0, 0.14, 0.26], [0, 0.72, 0.84], 0.017, 0.017, 0xe9dfea, 5);
  tube(solid, j, [-0.12, 0.72, 0.84], [0.12, 0.72, 0.84], 0.022, 0.022, DARK, 5, 3);
  for (const s of [-1, 1]) tube(solid, j, [s * 0.15, 0.05, -0.4], [s * 0.19, 0.05, -0.4], 0.05, 0.05, RUBBER, 6, 3);
  const st = at(0.0, 0, 4.4);
  tube(solid, st, [0, 0.44, 0], [0, 0.5, 0], 0.19, 0.19, HOT, 10, 1);
  for (let i = 0; i < 4; i++) tube(metal, st, [0.1 * cos(i * 1.57 + 0.5), 0.44, 0.1 * sin(i * 1.57 + 0.5)], [0.2 * cos(i * 1.57 + 0.5), 0, 0.2 * sin(i * 1.57 + 0.5)], 0.014, 0.014, 0xe9dfea, 4);
  tube(solid, I, [-6.3, 0, -1.9], [-6.3, 0.09, -1.9], 0.3, 0.33, 0x4a3859, 10);
  tube(solid, I, [-6.3, 0.07, -1.9], [-6.3, 0.071, -1.9], 0.29, 0.29, 0x241729, 10, 1);
}

// The lift: two low platforms under the sills, on scissors. `set(h)` raises them by h metres.
function lift(root) {
  const { x, z, yaw } = hall.bay,
    home = new T.Group(),
    fixed = new Batch(),
    pads = new Batch(),
    arm = new Batch(),
    LOW = 0.075,
    L = 1.5;
  home.position.set(x, 0, z);
  home.rotation.y = -yaw;
  root.add(home);
  for (const s of [-1, 1]) {
    box(fixed, I, s * 0.54 - 0.21, s * 0.54 + 0.21, 0, 0.022, -0.86, 0.86, 0x4a3859);
    box(pads, I, s * 0.54 - 0.19, s * 0.54 + 0.19, -0.045, 0, -0.84, 0.84, 0x6a5a86, true);
    box(pads, I, s * 0.54 + (s > 0 ? 0.15 : -0.195), s * 0.54 + (s > 0 ? 0.195 : -0.15), -0.046, 0.001, -0.72, 0.72, AMBER);
    for (const e of [-1, 1]) {
      box(pads, I, s * 0.54 - 0.19, s * 0.54 + 0.19, -0.045, 0.001, e * 0.84 - (e > 0 ? 0.12 : 0), e * 0.84 + (e > 0 ? 0 : 0.12), DARK);
      box(pads, I, s * 0.54 - 0.12, s * 0.54 + 0.12, 0, 0.028, e * 0.5 - 0.1, e * 0.5 + 0.1, RUBBER);
    }
  }
  box(arm, I, -0.03, 0.03, -0.022, 0.022, -L / 2, L / 2, 0x8a7399, true);
  const base = fixed.make(home, terrain),
    deck = pads.make(home, terrain),
    shapeArm = shape(arm),
    arms = [];
  base.receiveShadow = deck.receiveShadow = true;
  for (const s of [-1, 1])
    for (const dx of [-0.14, 0.14])
      for (const way of [-1, 1]) {
        const a = new T.Mesh(shapeArm, terrain);
        a.position.x = s * 0.54 + dx;
        a.userData.way = way * Math.sign(dx);
        home.add(a);
        arms.push(a);
      }
  function set(h) {
    const top = LOW + h,
      gap = max(0, top - 0.045 - 0.03);
    deck.position.y = top;
    for (const a of arms) {
      a.visible = h > 0.02;
      a.position.y = 0.026 + gap / 2;
      a.rotation.x = a.userData.way * Math.asin(min(0.98, gap / L));
    }
  }
  set(0);
  return { set, low: LOW };
}

// What lies painted on the floor: the bay round the lift, a walkway along the bench, hazard
// stripes in the door.
function lines(paint) {
  const q = (m, x0, x1, z0, z1, k) => paint.quad(pt(m, x0, 0, z0), pt(m, x1, 0, z0), pt(m, x1, 0, z1), pt(m, x0, 0, z1), k);
  const { x, z, yaw } = hall.bay,
    m = at(x, 0.004, z, -yaw);
  for (const s of [-1, 1]) {
    q(m, s * 1.55 - 0.032, s * 1.55 + 0.032, -3.0, 3.0, 0xe9d3cd);
    q(m, -1.55, 1.55, s * 3.0 - 0.032, s * 3.0 + 0.032, 0xe9d3cd);
    // Corner marks in pink, where the wheels stop.
    q(m, s * 1.05 - 0.2, s * 1.05 + 0.2, -1.62, -1.5, PINK);
  }
  const f = at(0, 0.004, 0);
  for (let u = -W + 0.2; u < W - 1; u += 1.6) q(f, u, u + 1.0, 3.72, 3.8, AMBER);
  // Hazard stripes across the door, slanted.
  for (let u = door.from + 0.2; u < door.to - 0.3; u += 0.5) {
    const c = (a, b) => pt(f, a, 0, b);
    paint.quad(c(u, -D + 0.04), c(u + 0.25, -D + 0.04), c(u + 0.43, -D + 0.34), c(u + 0.18, -D + 0.34), (Math.round(u * 2) & 1) === 0 ? PINK : CREAM);
  }
  q(f, door.from + 0.14, door.to - 0.14, -D + 0.36, -D + 0.41, CREAM);
  // Petals the evening wind has carried in from the cherry tree, most of them near the door.
  for (let i = 0; i < 150; i++) {
    const far = range(0, 1) ** 2.4 * 6.5,
      x = range(door.from - 0.6, door.to) - far * 0.55,
      zz = -D + 0.1 + far,
      a = range(0, TAU),
      r = range(0.02, 0.038),
      c = (t, k = 1) => new V(x + k * r * cos(a + t), 0.005, zz + k * r * sin(a + t));
    if (abs(x) < W - 0.3) paint.tri(c(0), c(2.2, 0.8), c(4.1, 0.9), pick([0xffc4d6, 0xff9fc0, 0xffe1e8, 0xff8fb4]));
  }
}

// ---- outside the door: the forecourt on the mountain, the pass's guard rail, its trees ----
// Inside, the room turns the sky's light down (garage-room.js); what stands outside gets it back,
// so the yard and the trees are as bright as the sky behind them.
const daylight = terrain.clone();
daylight.color.setScalar(2.7);
function outside(root) {
  const ground = new Batch(),
    solid = new Batch(),
    flat = new Batch(),
    zr = -11.6;
  // Asphalt in patches, a kerb in the pass's colours, then the slope falls away.
  for (let ix = -8; ix < 8; ix++)
    for (let iz = 0; iz < 3; iz++) {
      const x0 = ix * 2,
        z0 = -D - iz * 2.1;
      ground.quad(new V(x0, -0.012, z0), new V(x0 + 2, -0.012, z0), new V(x0 + 2, -0.03, z0 - 2.1), new V(x0, -0.03, z0 - 2.1), tone(pick([0x7a5a76, 0x74546f, 0x7f5f7a, 0x775874]), range(0.96, 1.04)));
    }
  for (let ix = -16; ix < 16; ix++) {
    const x0 = ix,
      k = ix & 1 ? 0xff958b : 0xffe6d0;
    ground.quad(new V(x0, -0.03, zr + 0.3), new V(x0 + 1, -0.03, zr + 0.3), new V(x0 + 1, 0.02, zr + 0.02), new V(x0, 0.02, zr + 0.02), k);
  }
  const fall = (zz) => -0.1 - 0.05 * (zr - zz) - 0.022 * (zr - zz) ** 2;
  for (let ix = -6; ix < 6; ix++)
    for (let iz = 0; iz < 4; iz++) {
      const x0 = ix * 3.4,
        z0 = zr - iz * 3.6 - (iz ? 0 : -0.3),
        z1 = zr - (iz + 1) * 3.6;
      ground.quad(new V(x0, fall(z0), z0), new V(x0 + 3.4, fall(z0), z0), new V(x0 + 3.4, fall(z1), z1), new V(x0, fall(z1), z1), pick(iz < 2 ? [0x90b84d, 0x83b85b, 0x78ae55, 0x8bbc53] : [0x5f8a5c, 0x507360, 0x587e5e]));
    }
  // Banks left and right of the forecourt, so the world does not end beside the door.
  for (const s of [-1, 1])
    for (let iz = 0; iz < 5; iz++) {
      const z0 = -D + 1 - iz * 3,
        z1 = z0 - 3,
        up = (zz, f) => f * (1.6 + 0.5 * sin(zz * 0.7 + s));
      ground.quad(new V(s * 16, -0.03, z0), new V(s * 16, -0.03, z1), new V(s * 21, up(z1, 1), z1), new V(s * 21, up(z0, 1), z0), pick([0x90b84d, 0x83b85b, 0x8bbc53]));
      ground.quad(new V(s * 21, up(z0, 1), z0), new V(s * 21, up(z1, 1), z1), new V(s * 30, up(z1, 2.6), z1), new V(s * 30, up(z0, 2.6), z0), pick([0x78ae55, 0x6f9f58]));
    }
  const land = ground.make(root, daylight);
  land.receiveShadow = true;
  // The pass's guard rail along the edge, with its posts and lamps.
  for (let ix = -16; ix < 16; ix += 2) {
    for (const [y1, d1, y2, d2, k] of railProfile) solid.quad(new V(ix, y1, zr + d1), new V(ix + 2, y1, zr + d1), new V(ix + 2, y2, zr + d2), new V(ix, y2, zr + d2), k);
    // (a hair's slant: the pass's own post is drawn round an axis that must not point straight along z)
    railPost(solid, (out, y) => new V(ix + 1 + out * 0.002, y, zr - out));
    if ((ix + 16) % 6 === 2) {
      railLamp(flat, (a, y, t) => new V(ix + 1 + t, y, zr - a));
      glow(root, new V(ix + 1, 1.005, zr + 0.19), 1.13, 0xff9125, 0.62);
    }
  }
  // Two pennant flags on poles and a bench outside, as a tuner's yard has them.
  for (const [x, k, k2] of [
    [door.from + 0.5, PINK, CREAM],
    [door.from + 1.5, VIOLET, AMBER]
  ]) {
    tube(solid, I, [x, 0, -D - 3.4], [x, 3.4, -D - 3.4], 0.025, 0.02, CREAM, 5);
    tube(solid, I, [x, 3.32, -D - 3.4], [x + 0.62, 3.32, -D - 3.4], 0.012, 0.012, CREAM, 4);
    panel(solid, I, x + 0.03, x + 0.6, 1.2, 3.3, -D - 3.4, k);
    panel(solid, I, x + 0.03, x + 0.6, 2.5, 2.8, -D - 3.41, k2);
  }
  // Cherry trees, pines, shrubs, rocks and flowers from the pass.
  const green = new Batch();
  plant(green, 'cherry', new V(4.0, fall(-12.7) + 0.35, -12.7), 7.4, 7.4, 7.4, 0.6);
  plant(green, 'cherry', new V(-4.6, -0.15, -9.6), 6.2, 6.2, 6.2, 2.1);
  plant(green, 'cherry', new V(8.4, fall(-13.8) + 0.3, -13.8), 4.4, 4.4, 4.4, 4.0);
  plant(green, 'cherry', new V(-11.5, 0.1, -8.2), 6.6, 6.6, 6.6, 1.2);
  plant(green, 'pine', new V(-9.2, fall(-14.5) - 0.4, -14.5), 8.2, 8.2, 8.2, 0.3);
  plant(green, 'pine', new V(-15.5, -0.4, -9.5), 6.6, 6.6, 6.6, 1.3);
  plant(green, 'pine', new V(18.5, -0.3, -6.5), 8.4, 8.4, 8.4, 2.2);
  plant(green, 'cherry', new V(12.6, -0.1, -9.6), 5.6, 5.6, 5.6, 5.1);
  plant(green, 'shrub', new V(10.4, 0.1, -7.4), 1.2, 0.9, 1.1, 0.4);
  plant(green, 'shrub', new V(14.8, 0.2, -6.6), 1.5, 1.1, 1.3, 2.4);
  plant(green, 'rock', new V(16.4, 0.5, -8.6), 1.7, 1.2, 1.5, 1.4);
  for (let ix = -15; ix < 16; ix += 1.7) {
    if (next() < 0.75) plant(green, 'verge', new V(ix + range(-0.3, 0.3), -0.06, zr - range(0.35, 0.9)), 0.92, range(0.7, 1.1), 1.26, range(0, TAU));
    if (next() < 0.42) plant(green, 'shrub', new V(ix, fall(zr - 1.6) - 0.05, zr - range(1.3, 2.2)), range(0.6, 1.2), range(0.45, 0.95), 0.9, range(0, TAU));
  }
  for (const [x, zz, w, h] of [
    [-8.6, -10.2, 1.5, 1.0],
    [11.9, -9.4, 1.9, 1.25],
    [-2.6, -13.2, 1.3, 0.9],
    [6.3, -13.1, 1.2, 0.7]
  ])
    plant(green, 'rock', new V(x, zz < zr ? fall(zz) + 0.2 : 0.2, zz), w, h, w * 1.1, range(0, TAU));
  const trees = new T.Group();
  root.add(trees);
  scatter(green, trees);
  trees.userData.far.visible = false;
  for (const tree of trees.userData.near.children) tree.material = daylight;
  const yard = solid.make(root, daylight);
  flat.make(root, unlit);
  yard.castShadow = yard.receiveShadow = true;
  return land;
}

// The evening light in the hall's dusty air: thin sheets of light that stand in the sun's own
// direction, from the door and the skylights to where the light lands. Brightest at the opening.
function shafts(root) {
  const b = new Batch(),
    { right, fall } = hall.sun,
    dx = -sin(right),
    dz = cos(right),
    warm = color(0xffa25e),
    sheet = (x, y0, y1, zz, k) => {
      // From the opening's edge down the light's way to the floor (or the back wall).
      const run = min(y1 / fall, (D - zz) / dz),
        runLow = min(y0 / fall, run),
        tip = new V(x + dx * run, y1 - fall * run, zz + dz * run),
        low = new V(x + dx * runLow, y0 - fall * runLow, zz + dz * runLow),
        dark = color(0x000000);
      b.tri(new V(x, y1, zz), new V(x, y0, zz), tip, dark);
      b.tri(new V(x, y0, zz), low, tip, dark);
      const c = b.c,
        first = c.length - 18,
        lit = warm.clone().multiplyScalar(k);
      // Colours by hand: the two corners at the opening shine, the far ones do not.
      for (const [i, f] of [
        [0, 1],
        [1, 0.75],
        [3, 0.75]
      ]) {
        c[first + i * 3] = lit.r * f;
        c[first + i * 3 + 1] = lit.g * f;
        c[first + i * 3 + 2] = lit.b * f;
      }
    };
  for (let x = door.from + 0.7; x < door.to; x += 1.15) sheet(x + 0.25 * sin(x * 7), 0.02, door.top - 0.45, -D + 0.05, 0.013 + 0.004 * sin(x * 3.1));
  for (let i = 0; i < 3; i++) sheet(pane.from + 0.4 + i * 0.7, pane.sill, pane.top, -D + 0.05, 0.015);
  for (const [a, c] of [
    [-4.2, -2.6],
    [-0.8, 0.8],
    [2.6, 4.2]
  ])
    for (let i = 0; i < 2; i++) sheet(a + 0.4 + i * 0.8, 4.85, 5.25, -2.4, 0.035);
  // A sheet seen along its own plane would be a hard bright stripe: it fades as the eye comes
  // into its plane (all sheets stand the same way, so one direction across them is enough).
  const mesh = b.make(
    root,
    new T.ShaderMaterial({
      vertexColors: true,
      side: T.DoubleSide,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      uniforms: { across: { value: new V(dz, 0, -dx) } },
      vertexShader: `uniform vec3 across;varying vec3 tint;varying vec3 seen;varying vec3 face;
 void main(){tint=color;vec4 p=modelViewMatrix*vec4(position,1.);seen=p.xyz;face=normalMatrix*across;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 tint;varying vec3 seen;varying vec3 face;
 void main(){float f=abs(dot(normalize(seen),normalize(face)));gl_FragColor=vec4(tint*smoothstep(.08,.55,f),1.);
 #include <colorspace_fragment>
 }`
    })
  );
  mesh.renderOrder = 2;
  return mesh;
}

// The whole room under `root`. Gives back what garage-room.js moves or hides: the floor (hidden
// while the picture for its reflection is drawn), the lift and the glows.
export function buildHall(root, steelLook) {
  const solid = new Batch(),
    flat = new Batch(),
    metal = new Batch(),
    paint = new Batch(),
    low = new T.Group(),
    // Everything of the hall itself hangs in `inner` and `deck` (its floor), so the room can show
    // another hall in its place (the model, garage-room.js) in front of the same yard.
    inner = new T.Group(),
    deck = new T.Group();
  root.add(low, inner);
  low.add(deck);
  shell(solid, flat);
  const glows = lighting(solid, flat, inner);
  bench(solid, metal, flat);
  corner(solid, flat);
  stores(solid, metal, inner, steelLook);
  trade(solid, metal, flat, inner);
  lines(paint);
  const land = outside(root);
  low.add(land);
  const body = solid.make(inner, terrain);
  body.castShadow = body.receiveShadow = true;
  flat.make(inner, unlit);
  metal.make(inner, steelLook).receiveShadow = true;
  // The floor itself, and the paint on it.
  const floor = new T.Mesh(new T.PlaneGeometry(2 * W, 2 * D), new T.MeshLambertMaterial({ map: concrete() }));
  floor.rotation.x = -PI / 2;
  floor.receiveShadow = true;
  deck.add(floor);
  const marks = paint.make(deck, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  marks.receiveShadow = true;
  return { low, glows, lift: lift(inner), shafts: shafts(inner), inner, deck, daylight };
}
