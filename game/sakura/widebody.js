import { T } from './world.js';
import { box, part } from './parts.js';

// Bolt-on arches follow the wheel pivots of each model and move with the sprung body.
export function updateBodyKit(car, r) {
  if (!r.setup.wide || car.arches) {
    if (car.arches) car.arches.visible = !!r.setup.wide;
    return;
  }
  const group = new T.Group();
  car.hull.add(group);
  car.arches = group;
  const panel = new T.MeshPhongMaterial({ color: 0x282534, specular: 0x93869c, shininess: 32, side: T.DoubleSide });
  const trim = new T.MeshPhongMaterial({ color: 0x15141d, shininess: 12 });
  const bolt = new T.MeshPhongMaterial({ color: 0xb8a5a1, shininess: 48 });
  const fasteners = new T.InstancedMesh(new T.SphereGeometry(0.0105, 8, 6), bolt, 24);
  let count = 0;
  group.add(fasteners);
  const x = r.cfg.half;
  for (const w of car.wheels) {
    const points = [],
      indices = [];
    const radius = w.y0 + 0.028;
    const profile = [
      [-0.235, 0.084],
      [-0.068, 0.079],
      [-0.022, 0.052],
      [0, 0.018],
      [-0.006, 0],
      [-0.14, 0]
    ];
    const n = profile.length;
    for (let i = 0; i <= 36; i++) {
      const angle = -0.29 + ((Math.PI + 0.58) * i) / 36;
      const sy = Math.sin(angle),
        cz = Math.cos(angle);
      for (let j = 0; j < n; j++) {
        const [inset, dr] = profile[j];
        const px = w.side * (x + inset - 0.024 * Math.abs(cz));
        const py = w.y0 + sy * (radius + dr),
          pz = w.z0 + cz * (radius + dr);
        points.push(px, py, pz);
        if (j === 2 && i % 6 === 3)
          fasteners.setMatrixAt(count++, new T.Matrix4().makeTranslation(px + 0.005 * w.side, py, pz));
        if (i && j) {
          const k = i * n + j;
          indices.push(k - n - 1, k - 1, k, k - n - 1, k, k - n);
        }
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    part(group, geo, panel);
  }
  for (const side of [-1, 1]) {
    const length = r.cfg.base - 2 * r.cfg.radius - 0.028;
    box(group, panel, 0.16, 0.102, length, side * (x - 0.098), 0.168, 0);
    box(group, trim, 0.188, 0.027, length + 0.08, side * (x - 0.089), 0.116, 0);
  }
}
