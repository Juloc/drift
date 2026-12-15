// The pure parts of a built place: the meshes of every example place and of the pass as a place, the ground the
// physics drives on against the road's mesh, and the edges against the stretches of the place file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { layout, ground, build, moved, LOOK, PROPS } from './build.mjs';
import { sceneryStretches } from '../maps/geometry.mjs';
import { dynamics } from '../dynamics.js';

const read = (id) => JSON.parse(readFileSync(new URL(`../../data/places/${id}.json`, import.meta.url), 'utf8'));
const IDS = ['maple-descent', 'harbour-ring', 'car-park-eight', 'sakura-pass'];
const places = Object.fromEntries(IDS.map((id) => [id, read(id)]));
const whole = (list, what) => assert.ok(list.every(Number.isFinite), what + ' has a number that is none');

test('every example place and the pass with its 33 points build into whole meshes', () => {
  assert.equal(places['sakura-pass'].points.length, 33);
  for (const id of IDS) {
    const place = places[id],
      W = build(place),
      L = W.layout;
    for (const c of W.chunks) {
      for (const k of ['road', 'solid', 'flat']) {
        whole(c[k].p, `${id} ${k}`);
        assert.equal(c[k].p.length % 9, 0);
      }
      assert.equal(c.road.u.length, (c.road.p.length / 3) * 2, `${id}: a texture place for every corner of the road`);
      assert.equal(c.solid.c.length, c.solid.p.length);
      assert.equal(c.flat.c.length, c.flat.p.length);
      whole(c.solid.c, `${id} colours`);
      whole(c.centre, `${id} centre`);
    }
    for (const t of W.tiles) {
      whole(t.p, `${id} land`);
      assert.equal(t.c.length, t.p.length);
      if (place.kind !== 'ground') assert.equal(t.u.length, (t.p.length / 3) * 2);
    }
    for (const t of W.trees) whole([t.x, t.y, t.z, t.h, t.spin], `${id} trees`);
    for (const g of W.glows) whole(g, `${id} glows`);
    // the road: two triangles for every span between two samples (a ground is one lot instead)
    if (place.kind !== 'ground') assert.equal(W.counts.road, 2 * L.last, id);
    else assert.ok(W.counts.road > 0 && W.counts.road < 400, id);
    assert.ok(W.counts.land > 0, id);
    const total = W.counts.road + W.counts.solid + W.counts.flat + W.counts.land;
    assert.ok(total < (id === 'sakura-pass' ? 400000 : 120000), `${id}: ${total} triangles`);
    console.log(`${id}: road ${W.counts.road}, lit ${W.counts.solid}, glowing ${W.counts.flat}, land ${W.counts.land} triangles; ${W.counts.trees} trees, ${W.counts.glows} glows, ${W.counts.chunks} chunks, ${W.counts.tiles} tiles`);
  }
});

// The height of a triangle list at (x, z): the highest triangle over that point.
function meshHeight(p, x, z) {
  let best = -Infinity;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.slice(i, i + 9),
      d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
      v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d,
      w = 1 - u - v;
    if (u >= -1e-9 && v >= -1e-9 && w >= -1e-9) best = Math.max(best, u * ay + v * by + w * cy);
  }
  return best;
}

test("the physics ground's height is the road mesh's, at the samples and between them, across the banking", () => {
  for (const id of ['maple-descent', 'harbour-ring', 'sakura-pass']) {
    const place = places[id],
      W = build(place),
      L = W.layout,
      G = ground(L),
      pts = L.line.pts;
    assert.equal(G.height, L.surface);
    let worst = 0,
      checked = 0;
    for (let i = 0; i < L.last; i += id === 'sakura-pass' ? 37 : 5) {
      const chunk = W.chunks.findLast((c) => c.from <= i).road.p;
      for (const [along, part] of [[0, -1], [0, 0], [0, 1], [0, 0.5], [0.5, -0.6], [0.5, 0.3]]) {
        const s = pts[i].s + along * L.line.step,
          j = (i + 1) % L.N,
          mixed = (k) => pts[i][k] + (pts[j][k] - pts[i][k]) * along,
          half = L.half[i] + (L.half[j] - L.half[i]) * along,
          x = part * half * 0.999,
          fx = mixed('fx'),
          fz = mixed('fz'),
          wx = mixed('x') - fz * x,
          wz = mixed('z') + fx * x,
          mesh = meshHeight(chunk, wx, wz),
          physics = G.height(s, x);
        assert.ok(mesh > -Infinity, `${id}: no road under sample ${i}`);
        worst = Math.max(worst, Math.abs(mesh - physics));
        checked++;
      }
    }
    assert.ok(worst < 0.02, `${id}: the mesh and the physics differ by ${worst} m`);
    console.log(`${id}: ${checked} places, the mesh and the physics differ by at most ${(worst * 1000).toFixed(1)} mm`);
  }
});

test('a banked road leans as one plane and the edge heights say so', () => {
  const L = layout(places['harbour-ring']),
    i = L.line.pts.findIndex((p) => p.bank > 3.9),
    p = L.line.pts[i],
    t = Math.tan((p.bank * Math.PI) / 180);
  assert.ok(i >= 0);
  assert.ok(Math.abs(L.surface(p.s, 0) - p.y) < 1e-9);
  assert.ok(Math.abs(L.surface(p.s, L.half[i]) - (p.y - L.half[i] * t)) < 1e-9, 'positive banking: the right edge is lower');
  assert.ok(Math.abs(L.surface(p.s, -L.half[i]) - (p.y + L.half[i] * t)) < 1e-9);
  assert.ok(Math.abs(L.surface(p.s, L.half[i] + 3) - L.surface(p.s, L.half[i])) < 1e-9, 'beyond the edge the ground is level');
  assert.ok(Math.abs(L.lean(p.s) - t) < 1e-9);
});

test('the edges are the stretches of the place file, and a rail or a wall stops the car at the edge', () => {
  for (const id of ['maple-descent', 'harbour-ring', 'sakura-pass']) {
    const place = places[id],
      L = layout(place),
      pts = L.line.pts;
    for (const st of sceneryStretches(place, L.line)) {
      const inside = pts.map((p, i) => i).filter((i) => pts[i].s >= st.from && pts[i].s < st.to - 1e-9);
      assert.ok(inside.length > 0);
      for (const i of inside) {
        assert.equal(L.kinds[0][i], st.left, `${id} left at ${pts[i].s}`);
        assert.equal(L.kinds[1][i], st.right, `${id} right at ${pts[i].s}`);
        assert.equal(L.trees[i], st.trees);
        assert.equal(L.lamps[i], st.lamps);
        for (const q of [0, 1]) {
          const kind = L.kinds[q][i],
            least = L.half[i] + LOOK.hold;
          assert.ok(L.stop[q][i] >= least - 1e-9, 'never inside the road');
          if (kind === 'rail' || kind === 'wall') assert.ok(Math.abs(L.stop[q][i] - least) < 1e-9, `${id}: a ${kind} stands at the edge`);
          else assert.ok(L.stop[q][i] <= L.half[i] + LOOK.openRun + 1e-9);
        }
      }
    }
    // nothing jumps: the stop moves by no more than the taper from one sample to the next
    for (const q of [0, 1]) for (let i = 0; i < L.last; i++) assert.ok(Math.abs(L.stop[q][(i + 1) % L.N] - L.stop[q][i]) <= LOOK.taper * L.line.step + Math.abs(L.half[(i + 1) % L.N] - L.half[i]) + 1e-6, `${id} side ${q} at ${i}`);
  }
});

test('the ground of each kind: a road with its walls, a road from A to B with ends, a car park as its rectangle', () => {
  const ring = ground(layout(places['harbour-ring']));
  assert.equal(ring.ends, undefined);
  assert.equal(ring.N, ring.path.length);
  assert.ok(ring.wall(100, 1) > 5 && ring.wall(100, -1) > 5);
  const maple = layout(places['maple-descent']),
    down = ground(maple);
  assert.deepEqual(down.ends, [1, maple.line.length - 1]);
  assert.ok(Math.abs(down.wall(100, 1) - (3.1 + LOOK.hold)) < 1e-6, 'the rail on the right of the descent');
  const park = ground(layout(places['car-park-eight']));
  assert.equal(park.open, true);
  assert.equal(park.half, 42);
  assert.deepEqual(park.ends, [0, 124]);
  const there = park.to(10, -5),
    back = park.from(there.s, there.x);
  assert.ok(Math.abs(back.x - 10) < 1e-9 && Math.abs(back.z + 5) < 1e-9);
  assert.deepEqual([there.s, there.x], [72, -5]);
});

test('a circuit and a city get their surroundings: beside the road, never on it, clear of each other', () => {
  const ring = build(places['harbour-ring']),
    city = build({ ...places['harbour-ring'], kind: 'city' });
  for (const [W, wanted] of [[ring, ['container', 'warehouse', 'crane']], [city, ['tower-block', 'vending', 'neon-sign']]]) {
    const L = W.layout,
      names = new Set(W.props.map((p) => p.model));
    for (const name of wanted) assert.ok(names.has(name), name);
    assert.ok(W.props.length > 20 && W.props.length < 400, String(W.props.length));
    for (const p of W.props) {
      assert.ok(PROPS[p.model]);
      assert.ok([p.x, p.y, p.z, p.yaw].every(Number.isFinite));
      for (let j = 0; j < L.N; j++) assert.ok(Math.hypot(p.x - L.line.pts[j].x, p.z - L.line.pts[j].z) >= Math.max(L.stop[0][j], L.stop[1][j]) + p.r + 1 - 1e-9, `${p.model} on the road`);
    }
    const feet = W.props.filter((p) => p.y0);
    for (const a of feet) for (const b of feet) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= a.r + b.r + 0.6 - 1e-9, `${a.model} in ${b.model}`);
  }
  assert.deepEqual(build(places['harbour-ring']).props, ring.props, 'the same place gives the same surroundings');
  assert.equal(build(places['maple-descent']).props.length, 0, 'a pass has its mountain');
  const autumn = build(places['maple-descent']),
    winter = build({ ...places['maple-descent'], mood: { ...places['maple-descent'].mood, season: 'winter' } });
  assert.equal(winter.counts.land, autumn.counts.land);
  assert.notDeepEqual(winter.tiles[0].c.slice(0, 9), autumn.tiles[0].c.slice(0, 9), 'a season changes the colours, not the shapes');
});

test('the roadside for bushes and trees: behind the edge, on the land, never on the road', () => {
  for (const id of ['maple-descent', 'harbour-ring']) {
    const W = build(places[id]),
      L = W.layout;
    let got = 0,
      trees = 0;
    for (let s = 0; s < L.line.length; s += 3.7)
      for (const side of [-1, 1])
        for (const offset of [1.1, 3.2, 5, 11]) {
          const hit = W.verge(s, side, offset);
          if (!hit) continue;
          got++;
          if (offset >= 3.9) trees++;
          assert.ok([hit.x, hit.y, hit.z].every(Number.isFinite));
          assert.ok(Math.abs(hit.y - W.height(hit.x, hit.z)) < 1e-9);
          for (let j = 0; j < L.N; j++) {
            const p = L.line.pts[j],
              d = Math.hypot(hit.x - p.x, hit.z - p.z),
              lat = (hit.x - p.x) * -p.fz + (hit.z - p.z) * p.fx;
            assert.ok(d >= L.stop[lat > 0 ? 1 : 0][j] - 0.2, `${id}: on the road at ${s}`);
          }
        }
    assert.ok(got > 100, `${id}: ${got}`);
    assert.equal(trees > 0, L.trees.some((t) => t && t !== 'none'), id);
    assert.equal(W.verge(-5, 1, 2), null);
    assert.equal(W.verge(L.line.length + 5, 1, 2), null);
  }
  assert.equal(build(places['car-park-eight']).verge, null);
});

test('a car drives on a built place: it stays on the ground, inside the walls, and is whole', () => {
  for (const id of ['maple-descent', 'harbour-ring', 'car-park-eight']) {
    const place = places[id],
      L = layout(place),
      G = ground(L),
      { driver, place: put, integrate, setGround } = dynamics({ model: 0, assist: true, automatic: true }, [], () => {});
    setGround(G);
    const start = L.flat ? G.to(place.grid[0].x, place.grid[0].z) : { s: place.grid[0].s, x: place.grid[0].side };
    put(driver, start.s, start.x, 0);
    for (let i = 0; i < 180 * 12; i++) {
      integrate(driver, { gas: i < 180 * 9 ? 0.8 : 0, brake: 0, hand: 0, steer: Math.sin(i / 140) * 0.5 }, 1 / 180);
      assert.ok([driver.pos.x, driver.pos.y, driver.pos.z, driver.v, driver.heading].every(Number.isFinite), `${id} step ${i}`);
      const limit = G.wall ? G.wall(driver.s, driver.x) : G.half;
      assert.ok(Math.abs(driver.x) <= limit + 0.05, `${id}: through the wall at step ${i}`);
      const floor = G.height ? G.height(driver.s, driver.x) : G.path[0].y;
      assert.ok(Math.abs(driver.pos.y - floor) < 0.6, `${id}: ${driver.pos.y - floor} m off the ground at step ${i}`);
    }
    assert.ok(driver.v >= 0);
    setGround(null);
  }
});

test('a place moved on the ground is the same place somewhere else', () => {
  for (const id of ['maple-descent', 'car-park-eight']) {
    const place = places[id],
      far = moved(place, 3000, -500),
      a = build(place),
      b = build(far);
    assert.deepEqual(b.counts, a.counts, id);
    assert.equal(place.points[0].x + 3000, far.points[0].x);
    assert.deepEqual(far.gates[0].a, [place.gates[0].a[0] + 3000, place.gates[0].a[1] - 500]);
    assert.deepEqual(far.gates[0].d, place.gates[0].d);
    assert.equal(far.grid[0].s, place.grid[0].s);
    const i = 9 * 5;
    assert.ok(Math.abs(b.chunks[0].solid.p[i] - a.chunks[0].solid.p[i] - 3000) < 1e-3 && Math.abs(b.chunks[0].solid.p[i + 1] - a.chunks[0].solid.p[i + 1]) < 1e-3 && Math.abs(b.chunks[0].solid.p[i + 2] - a.chunks[0].solid.p[i + 2] + 500) < 1e-3);
    assert.equal(place.points[0].x, places[id].points[0].x, 'the file itself is not changed');
  }
});

test('the harbour ends at four continuous quay walls with moorings ashore and ships afloat', () => {
  const ring = moved(places['harbour-ring'], 3000, 3000);
  const W = build(ring);
  const { bounds, props, level } = W.harbour;
  assert.deepEqual(bounds, [...ring.bounds[0], ...ring.bounds[2]]);
  const [x0, z0, x1, z1] = bounds;
  const walls = props.filter((p) => p.model === 'quay-wall');
  assert.equal(walls.length, 90);
  assert.ok(level < 0 && level > -3);
  const inside = (x, z) => Math.min(x - x0, x1 - x, z - z0, z1 - z);
  for (const tile of W.tiles) {
    for (let i = 0; i < tile.p.length; i += 3) {
      const d = inside(tile.p[i], tile.p[i + 2]);
      assert.ok(d >= -1e-8);
      if (d < 1e-8) assert.ok(Math.abs(tile.p[i + 1]) < 1e-8);
    }
  }
  for (let i = 0; i < walls.length; i++) {
    const a = walls[i], b = walls[(i + 1) % walls.length];
    const end = (p, sign) => [p.x + sign * 5 * p.scale * Math.cos(p.yaw), p.z - sign * 5 * p.scale * Math.sin(p.yaw)];
    const [x, z] = end(a, 1), [u, v] = end(b, -1);
    assert.ok(Math.hypot(x - u, z - v) < 1e-8);
    assert.ok(inside(a.x + Math.sin(a.yaw), a.z + Math.cos(a.yaw)) < 0);
  }
  for (const p of props) {
    if (p.model === 'quay-wall') continue;
    if (p.model === 'fishing-boat' || p.model === 'container-ship') {
      assert.equal(p.y, level);
      assert.ok(inside(p.x, p.z) < -PROPS[p.model].z);
    } else assert.ok(inside(p.x, p.z) > p.r);
  }
  for (const p of W.props) {
    assert.ok(inside(p.x, p.z) >= p.r + 4);
    if (p.y0) assert.ok(Math.abs(p.y + 0.04 - W.harbour.height(p.x, p.z)) < 1e-8);
  }
  const models = new Set([...props, ...W.props].map((p) => p.model));
  for (const [name, shape] of Object.entries(PROPS)) if (shape.harbour) assert.ok(models.has(name), name);
  assert.equal(build({ ...ring, kind: 'city' }).harbour, null);
});
