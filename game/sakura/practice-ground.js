// The drift practice ground as a picture: a paved pad in the mountains, in the pass's own style and
// from the pass's own parts (its asphalt, guard rail, lamps, trees, rocks and colours). What stands
// where comes from drills.js; nothing here decides how a car drives.
import {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  max,
  scene,
  camera,
  Batch,
  unlit,
  terrain,
  pavement,
  trunk,
  plant,
  scatter,
  glow,
  railProfile,
  railPost,
  railLamp
} from './world.js';
import { polar } from './drills.js';

// The ground's own dice, so building it does not move the pass's.
function dice(seed) {
  const next = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return { next, range: (a, b) => a + (b - a) * next(), pick: (list) => list[Math.floor(next() * list.length)] };
}
const paint = new T.MeshBasicMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1
});
const WHITE = 0xffebdc,
  PINK = 0xff6d90,
  AMBER = 0xffd5a0,
  DARK = 0x382636,
  RAIL = 0.24;

export function buildGround(layout, origin, yaw, cones) {
  const f = new V(sin(yaw), 0, -cos(yaw)),
    r = new V(-f.z, 0, f.x),
    root = new T.Group();
  // A point of the pad: x across, s along, h above it.
  const at = (x, s, h = 0) => new V(origin.x + r.x * x + f.x * s, origin.y + h, origin.z + r.z * x + f.z * s);
  const { half, from, to } = layout,
    { range, pick, next } = dice(90417);

  // The asphalt: the pass's own surface, in lanes that mirror each other so no painted line of the
  // road's texture shows.
  const road = new Batch(),
    lanes = 8,
    wide = (2 * half) / lanes;
  for (let i = 0; i < lanes; i++) {
    const x0 = -half + i * wide,
      x1 = x0 + wide,
      [u0, u1] = i % 2 ? [0.48, 0.2] : [0.2, 0.48],
      [v0, v1] = [from / 18, to / 18];
    const a = at(x0, from),
      b = at(x1, from),
      c = at(x1, to),
      d = at(x0, to);
    road.tri(a, b, d, 0xffffff, [u0, v0, u1, v0, u0, v1]);
    road.tri(b, c, d, 0xffffff, [u1, v0, u1, v1, u0, v1]);
  }
  road.make(root, pavement);

  // The edge, walked once around the wall's line a metre at a time. Each point has the way out
  // (n) and, for what lies inside the wall, the way into the corner (m).
  const rim = [],
    corners = [
      [-half, from, 0, 1, -1, 0, to - from],
      [-half, to, 1, 0, 0, 1, 2 * half],
      [half, to, 0, -1, 1, 0, to - from],
      [half, from, -1, 0, 0, -1, 2 * half]
    ];
  corners.forEach(([x, s, dx, ds, nx, ns, length], k) => {
    const [, , , , ox, os] = corners[(k + 1) % 4],
      [, , , , px, ps] = corners[(k + 3) % 4];
    for (let i = 0; i <= length; i++) {
      const first = i === 0,
        last = i === length;
      rim.push({
        x: x + dx * i,
        s: s + ds * i,
        nx,
        ns,
        mx: nx + (first ? px : last ? ox : 0),
        ms: ns + (first ? ps : last ? os : 0),
        side: k,
        i,
        dx,
        ds,
        straight: !first && !last
      });
    }
    for (let j = 1; j < 4; j++) {
      const a = (j * PI) / 8;
      rim.push({
        x: x + dx * length,
        s: s + ds * length,
        nx: nx * cos(a) + ox * sin(a),
        ns: ns * cos(a) + os * sin(a),
        mx: nx + ox,
        ms: ns + os,
        side: k,
        i: -1,
        dx,
        ds,
        straight: false
      });
    }
  });
  const total = rim.length;
  const out = (p, d, h = 0) => (d < 0 ? at(p.x + p.mx * d, p.s + p.ms * d, h) : at(p.x + p.nx * d, p.s + p.ns * d, h));
  // The hills behind the rail. Low towards the far right, where the sun stands.
  const hill = (j) => {
    const t = (TAU * j) / total;
    return 3.4 + 2.3 * sin(3 * t + 1.1) + 1.5 * sin(7 * t + 0.4) + 0.8 * sin(13 * t + 2) - 2.6 * max(0, sin(t - 1.54));
  };
  // The far end is a wall of tyres instead of the rail.
  const tyred = (p) => p.side === 1 && Math.abs(p.x) <= 30;
  const chunks = [],
    stacks = [[], []];
  let solid,
    flat,
    group,
    centre,
    points,
    stack = 0;
  const close = () => {
    if (!group) return;
    const land = solid.make(group, terrain);
    land.castShadow = land.receiveShadow = true;
    flat.make(group, unlit);
    scatter(solid, group);
    root.add(group);
    chunks.push({ group, centre: centre.multiplyScalar(1 / points) });
  };
  for (let j = 0; j < total; j++) {
    if (j % 38 === 0) {
      close();
      solid = new Batch();
      flat = new Batch();
      group = new T.Group();
      centre = new V();
      points = 0;
    }
    const p = rim[j],
      q = rim[(j + 1) % total],
      ht = hill(j),
      next_ = hill(j + 1);
    centre.add(out(p, 0));
    points++;
    const strip = (b, d1, h1, d2, h2, k, g1 = h1, g2 = h2) =>
      b.quad(out(p, d1, h1), out(p, d2, h2), out(q, d2, g2), out(q, d1, g1), k);
    strip(solid, -0.64, 0.012, -0.11, 0.045, Math.floor(j / 2) % 2 ? 0xff958b : 0xffe6d0);
    strip(solid, -0.11, 0.043, 1.81, -0.13, 0x8dbd4a);
    strip(solid, 1.81, -0.13, 8.21, ht, pick([0x90b84d, 0x83b85b, 0x78ae55, 0x8bbc53]), -0.13, next_);
    strip(solid, 8.21, ht, 16.2, ht - 6, 0x507360, next_, next_ - 6);
    if (j % 4 === 0) strip(flat, -0.95, 0.02, -0.88, 0.02, 0xffe6d3);
    if (tyred(p) && tyred(q)) {
      for (const t of [0.21, 0.79]) stacks[stack++ % 2].push(at(p.x + p.dx * t, p.s + RAIL + 0.1, 0));
    } else {
      for (const [y1, d1, y2, d2, k] of railProfile) strip(solid, RAIL - d1, y1, RAIL - d2, y2, k);
      if (p.i % 3 === 0 || !tyred(p) !== !tyred(rim[(j + total - 1) % total])) railPost(solid, (d, y) => out(p, RAIL + d, y));
      if (p.straight && (p.i + 5) % 12 === 0) {
        const lamp = (a, y, t = 0) => out(p, RAIL + a, y).addScaledVector(at(p.dx, p.ds).sub(at(0, 0)), t);
        railLamp(flat, lamp);
        glow(group, lamp(-0.19, 1.005, -0.1), 1.13, 0xff9125, 0.62);
      }
    }
    // What grows behind the rail, as beside the pass.
    if (j % 2 === 0 || next() < 0.48) plant(solid, 'verge', out(p, RAIL + range(0.2, 0.85), -0.025), 0.92, range(0.69, 1.11), 1.26, range(0, TAU));
    if (j % 2 === 0 && next() < 0.65) {
      const w = range(0.48, 1.21);
      plant(solid, 'shrub', out(p, RAIL + range(0.93, 1.6), -0.07), w, range(0.43, 0.98), w * 0.92, range(0, TAU));
    }
    if (ht > 1.3 && j % 3 === 0) {
      const t = range(1.08, 4.7);
      plant(solid, 'shrub', out(p, 1.81 + t, -0.46 + (ht * t) / 6.4), 1.45, range(0.55, 1.26), 1.08, range(0, TAU));
    }
    if (j % 4 === 0 && next() < 0.58) plant(solid, 'rock', out(p, RAIL + range(0.8, 1.4), -0.11), 0.47, range(0.19, 0.74), 0.52, range(0, TAU));
    if (j % 5 === 0 && ht > 0.3) {
      const h = ht * range(0.64, 1.21);
      plant(solid, 'rock', out(p, range(6, 7.6), h * 0.28), range(3.3, 4.7), h, range(3.5, 6.1), range(0, TAU));
    }
    for (const [every, shift, near, far, cherries] of [
      [6, 0, 3, 5.6, 0.62],
      [6, 3, 6.2, 8.4, 0.3]
    ]) {
      if ((j + shift) % every) continue;
      const off = range(near, far),
        y = max(-0.9, (ht * (off - 1.81)) / 6.4),
        cherry = next() < cherries,
        h = cherry ? range(5.1, 8.2) : range(5, 10.8);
      plant(solid, cherry ? 'cherry' : 'pine', out(p, off, y - (cherry ? 0.45 : 1.25)), h, h, h, range(0, TAU));
    }
  }
  close();

  // The tyre wall: stacks of three, the top one painted.
  for (const [k, places] of stacks.entries()) {
    const b = new Batch(),
      tmp = new T.Group();
    for (let i = 0; i < 3; i++) {
      const y = i * 0.25,
        top = i === 2 ? (k ? WHITE : PINK) : 0x33223a,
        p = (h) => new V(0, y + h, 0);
      trunk(b, p(0), p(0.05), 0.24, 0.31, 0x241729, 7);
      trunk(b, p(0.05), p(0.2), 0.31, 0.31, top, 7);
      trunk(b, p(0.2), p(0.25), 0.31, 0.24, 0x3d2a44, 7);
    }
    for (let i = 0; i < 7; i++) {
      const c = (n) => new V(0.24 * cos((n * TAU) / 7), 0.75, 0.24 * sin((n * TAU) / 7));
      b.tri(new V(0, 0.75, 0), c(i), c(i + 1), 0x1d1322);
    }
    const mesh = new T.InstancedMesh(b.make(tmp, terrain).geometry, terrain, places.length);
    places.forEach((p, i) => mesh.setMatrixAt(i, new T.Matrix4().makeRotationY(i * 1.3).setPosition(p)));
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
  }

  // The paint on the asphalt.
  const lines = new Batch();
  const stroke = (a, b, w, k) => {
    const dx = b.x - a.x,
      ds = b.s - a.s,
      l = Math.hypot(dx, ds) || 1,
      ox = ((-ds / l) * w) / 2,
      os = ((dx / l) * w) / 2;
    lines.quad(at(a.x - ox, a.s - os, 0.02), at(a.x + ox, a.s + os, 0.02), at(b.x + ox, b.s + os, 0.02), at(b.x - ox, b.s - os, 0.02), k);
  };
  const arc = (c, radius, deg0, deg1, w, k, dash = 0) => {
    const n = Math.ceil((Math.abs(deg1 - deg0) / 360) * max(24, radius * 6));
    for (let i = 0; i < n; i++) {
      if (dash && Math.floor(i / dash) % 2) continue;
      stroke(polar(c, radius, deg0 + ((deg1 - deg0) * i) / n), polar(c, radius, deg0 + ((deg1 - deg0) * (i + 1)) / n), w, k);
    }
  };
  const box = (x0, s0, x1, s1, w, k) => {
    for (const [a, b] of [
      [{ x: x0, s: s0 }, { x: x1, s: s0 }],
      [{ x: x1, s: s0 }, { x: x1, s: s1 }],
      [{ x: x1, s: s1 }, { x: x0, s: s1 }],
      [{ x: x0, s: s1 }, { x: x0, s: s0 }]
    ])
      stroke(a, b, w, k);
  };
  // Start box, with the pass's chequered line ahead of it.
  const st = layout.start;
  box(st.x - 1.9, st.s - 3.4, st.x + 1.9, st.s + 3.4, 0.16, WHITE);
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 3; j++)
      stroke({ x: st.x + (i - 8) * 0.48 + 0.24, s: st.s + 4.6 + j * 0.48 }, { x: st.x + (i - 8) * 0.48 + 0.24, s: st.s + 5.08 + j * 0.48 }, 0.48, (i + j) % 2 ? DARK : 0xffe6dc);
  // Skid pad: the two rings, a small one around the marker, and four marks across the rings.
  const ring = layout.circle;
  arc(ring, ring.rings[0], 0, 360, 0.16, WHITE);
  arc(ring, ring.rings[1], 0, 360, 0.16, WHITE);
  arc(ring, 1.3, 0, 360, 0.14, PINK);
  for (let deg = 0; deg < 360; deg += 90) {
    stroke(polar(ring, ring.rings[0] - 1.2, deg), polar(ring, ring.rings[0] + 1.2, deg), 0.14, AMBER);
    stroke(polar(ring, ring.rings[1] - 1.2, deg), polar(ring, ring.rings[1] + 1.2, deg), 0.14, AMBER);
  }
  // Figure eight: a ring at each marker and the dashed line to follow.
  for (const m of [layout.eight.a, layout.eight.b]) {
    arc(m, 1.3, 0, 360, 0.14, PINK);
    arc(m, 8.5, 0, 360, 0.12, AMBER, 2);
  }
  // Slalom: a dashed line through the cones and a gate at each end.
  const sl = layout.slalom,
    first = sl.cones[0] - 7,
    end = sl.cones.at(-1) + 7;
  for (let s = first; s < end; s += 3) stroke({ x: sl.x, s }, { x: sl.x, s: s + 1.5 }, 0.12, AMBER);
  for (const s of [first, end]) stroke({ x: sl.x - 4.5, s }, { x: sl.x + 4.5, s }, 0.2, WHITE);
  // The corner: the outside line, the two zones as bars across it, the inside line and the clip.
  const co = layout.corner;
  arc(co, co.line, 0, 180, 0.2, WHITE);
  arc(co, co.zone[0], 0, 180, 0.12, WHITE, 2);
  for (const [a, b] of co.zones) {
    for (let deg = a; deg <= b + 0.01; deg += 4) stroke(polar(co, co.zone[0], deg), polar(co, co.zone[1], deg), 0.5, PINK);
    arc(co, co.zone[0], a, b, 0.22, PINK);
  }
  arc(co, co.clip.r - 1.1, 50, 130, 0.14, WHITE, 2);
  const clip = polar(co, co.clip.r, co.clip.at);
  for (let i = 0; i < 4; i++)
    stroke({ x: clip.x - 1.5 + i * 0.75 + 0.19, s: clip.s - 0.9 }, { x: clip.x - 1.5 + i * 0.75 + 0.56, s: clip.s + 0.9 }, 0.38, PINK);
  box(clip.x - 1.7, clip.s - 1.1, clip.x + 1.7, clip.s + 1.1, 0.12, WHITE);
  lines.make(root, paint);

  // The cones: one shape, drawn once for all of them; a marker is the same cone, taller.
  const shape = new Batch(),
    tmp = new T.Group(),
    y = (h) => new V(0, h, 0);
  trunk(shape, y(0), y(0.035), 0.25, 0.25, 0x3a2638, 4);
  shape.quad(new V(0.25, 0.035, 0), new V(0, 0.035, 0.25), new V(-0.25, 0.035, 0), new V(0, 0.035, -0.25), 0x4a3147);
  trunk(shape, y(0.035), y(0.2), 0.135, 0.095, 0xff7a3c, 8);
  trunk(shape, y(0.2), y(0.33), 0.095, 0.064, 0xfff0e2, 8);
  trunk(shape, y(0.33), y(0.54), 0.064, 0.02, 0xff7a3c, 8);
  const coneMesh = new T.InstancedMesh(shape.make(tmp, terrain).geometry, terrain, cones.length);
  coneMesh.castShadow = true;
  coneMesh.frustumCulled = false;
  root.add(coneMesh);
  const dummy = new T.Object3D(),
    up = new V(0, 1, 0),
    tip = new T.Quaternion(),
    spin = new T.Quaternion();
  function showCones() {
    cones.forEach((c, i) => {
      const size = c.tall ? 2.1 : 1,
        dir = r
          .clone()
          .multiplyScalar(sin(c.lean))
          .addScaledVector(f, cos(c.lean));
      dummy.position.copy(at(c.x, c.s, c.fall * 0.13 * size));
      tip.setFromAxisAngle(new V().crossVectors(up, dir).normalize(), (c.fall * PI) / 2);
      dummy.quaternion.copy(tip).multiply(spin.setFromAxisAngle(up, c.roll));
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      coneMesh.setMatrixAt(i, dummy.matrix);
    });
    coneMesh.instanceMatrix.needsUpdate = true;
  }
  showCones();
  root.visible = false;
  scene.add(root);

  return {
    root,
    showCones,
    // The line the camera, the sun and the petals follow: along the pad, through `x` across it.
    frame(s, x = 0) {
      return { p: at(x, s), f, r, yaw, slope: 0, at: (dx = 0, h = 0, ds = 0) => at(x + dx, s + ds, h) };
    },
    // Full trees near the camera, light ones further off, as on the pass.
    stream() {
      for (const chunk of chunks) {
        const near = chunk.centre.distanceTo(camera.position) < 55;
        chunk.group.userData.near.visible = near;
        chunk.group.userData.far.visible = !near;
      }
    }
  };
}
