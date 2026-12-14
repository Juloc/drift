// A small mesh builder for the visible parts: plain arrays, no three.js, so `node --test` can build every part.
// A shape holds points (x, y, z), a colour per point (linear r, g, b: the two shared materials of mesh.js take
// their colour from the points) and triangles. Points made by one call are shared between its faces (three.js
// then rounds the surface there); every call starts its own points, so two calls meet in a hard edge.
const { sin, cos, PI, hypot } = Math;

// 0xrrggbb as the eye sees it -> the linear values a point's colour holds.
export function tone(hex) {
  const part = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return [part(((hex >> 16) & 255) / 255), part(((hex >> 8) & 255) / 255), part((hex & 255) / 255)];
}

export class Shape {
  constructor() {
    this.position = [];
    this.color = [];
    this.index = [];
  }
  get points() {
    return this.position.length / 3;
  }
  get triangles() {
    return this.index.length / 3;
  }
  point(x, y, z, c) {
    this.position.push(x, y, z);
    this.color.push(c[0], c[1], c[2]);
    return this.points - 1;
  }
  // Rows of points, each row as long as the others: a skin from row to row. `closed` joins the last point of a
  // row to its first, `loop` the last row to the first.
  skin(rows, c, { closed = false, loop = false } = {}) {
    const n = rows[0].length,
      first = this.points;
    for (const row of rows) for (const p of row) this.point(p[0], p[1], p[2], p[3] || c);
    const m = rows.length;
    for (let i = 0; i < (loop ? m : m - 1); i++)
      for (let j = 0; j < (closed ? n : n - 1); j++) {
        const a = first + i * n + j,
          b = first + i * n + ((j + 1) % n),
          d = first + ((i + 1) % m) * n + j,
          e = first + ((i + 1) % m) * n + ((j + 1) % n);
        this.index.push(a, d, b, b, d, e);
      }
    return this;
  }
  // A flat face of three or more points in one plane (a fan from the first).
  face(points, c) {
    const first = this.points;
    for (const p of points) this.point(p[0], p[1], p[2], c);
    for (let i = 1; i < points.length - 1; i++) this.index.push(first, first + i, first + i + 1);
    return this;
  }
  // A body between cross-sections (each a ring of points in order): flat sides with hard edges, and a lid on
  // both ends. For blades, stands, plates, spokes.
  prism(rings, c, { lids = true } = {}) {
    const n = rings[0].length;
    for (let j = 0; j < n; j++) this.skin(rings.map((ring) => [ring[j], ring[(j + 1) % n]]), c);
    if (lids) {
      this.face(rings[0].slice().reverse(), c);
      this.face(rings[rings.length - 1], c);
    }
    return this;
  }
  // A box of width w (x), height h (y) and depth d (z) round a middle point.
  box(x, y, z, w, h, d, c) {
    const ring = (dz) => [
      [x - w / 2, y - h / 2, z + dz],
      [x + w / 2, y - h / 2, z + dz],
      [x + w / 2, y + h / 2, z + dz],
      [x - w / 2, y + h / 2, z + dz]
    ];
    return this.prism([ring(-d / 2), ring(d / 2)], c);
  }
  // A profile of [distance from the axis, place along the axis, colour?] turned round an axis through `at`.
  // axis 'x': a wheel's axle;  'z': a pipe along the car. `from`/`to` (radians) make an arc instead of a ring.
  // A profile point given twice makes a hard edge there.
  turn(profile, segments, c, { axis = 'x', at = [0, 0, 0], from = 0, to = 2 * PI } = {}) {
    const whole = Math.abs(to - from - 2 * PI) < 1e-9,
      rows = [];
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        const rings = [];
        for (let i = 0; i < (whole ? segments : segments + 1); i++) {
          const a = from + ((to - from) * i) / segments,
            s = sin(a),
            k = cos(a);
          rings.push(run.map(([r, u, col]) => (axis === 'x' ? [at[0] + u, at[1] + r * k, at[2] + r * s, col] : [at[0] + r * k, at[1] + r * s, at[2] + u, col])));
        }
        rows.push(rings);
      }
    };
    for (let i = 0; i < profile.length; i++) {
      const p = profile[i],
        q = profile[i - 1];
      if (q && q[0] === p[0] && q[1] === p[1]) {
        flush();
        run = [];
      }
      run.push(p);
    }
    flush();
    for (const rings of rows) this.skin(rings, c, { loop: whole });
    return this;
  }
  // Another shape's points and triangles, moved by `place(point) -> point` if given.
  add(other, place) {
    const first = this.points;
    for (let i = 0; i < other.position.length; i += 3) {
      const p = [other.position[i], other.position[i + 1], other.position[i + 2]];
      const q = place ? place(p) : p;
      this.position.push(q[0], q[1], q[2]);
    }
    this.color.push(...other.color);
    for (const i of other.index) this.index.push(first + i);
    return this;
  }
  // One material group of a loaded model (models.js: position, color or null, index): its points through
  // `place(point) -> point`, its colours through `tint(colour) -> colour` (a group without colours gives white).
  take(group, place, tint) {
    const first = this.points,
      c = group.color;
    for (let i = 0; i < group.position.length; i += 3) {
      const q = place([group.position[i], group.position[i + 1], group.position[i + 2]]),
        k = tint(c ? [c[i], c[i + 1], c[i + 2]] : [1, 1, 1]);
      this.position.push(q[0], q[1], q[2]);
      this.color.push(k[0], k[1], k[2]);
    }
    for (const i of group.index) this.index.push(first + i);
    return this;
  }
  // The same shape on the other side of the car (x -> -x), triangles turned so they still face outwards.
  mirrored() {
    const s = new Shape();
    for (let i = 0; i < this.position.length; i += 3) s.position.push(-this.position[i], this.position[i + 1], this.position[i + 2]);
    s.color = this.color.slice();
    for (let i = 0; i < this.index.length; i += 3) s.index.push(this.index[i], this.index[i + 2], this.index[i + 1]);
    return s;
  }
  // [minX, minY, minZ, maxX, maxY, maxZ]
  bounds() {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.position.length; i++) {
      const k = i % 3;
      if (this.position[i] < b[k]) b[k] = this.position[i];
      if (this.position[i] > b[k + 3]) b[k + 3] = this.position[i];
    }
    return b;
  }
}

// Turn a point round the x axis (a spoke round the axle).
export const roll = (p, a) => [p[0], p[1] * cos(a) - p[2] * sin(a), p[1] * sin(a) + p[2] * cos(a)];
export const distance = (a, b) => hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
