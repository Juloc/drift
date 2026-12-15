import { T, V, PI, TAU, sin, cos, sqrt } from '../sim/road.js';
import { part, cyl, box, bright, rim } from './parts.js';
import { cars } from '../sim/cars.js';
export function makeAssembly(car, r) {
  const root = new T.Group();
  car.body.add(root);
  function group(parent, x, y, z) {
    let a = new T.Group();
    a.position.set(x, y, z);
    parent.add(a);
    return a;
  }
  const mat = (color, emissive = 0) => new T.MeshPhongMaterial({ color, shininess: 54, specular: 0xffe6ce, emissive });
  const gold = mat(0xff9f28, 0x532100),
    aqua = mat(0x56dee2, 0x034351),
    red = mat(0xff2959, 0x8c0522),
    steel = mat(0xb9c9de),
    iron = mat(0x504b64),
    coal = mat(0x211c31),
    shell = mat(0x7dc7fe);
  shell.transparent = true;
  shell.opacity = 0.22;
  shell.depthWrite = false;
  const half = r.cfg.base / 2,
    bm = car.model === 1;
  const up = new V(0, 1, 0);
  function pipe(points, material, radius) {
    let curve = new T.CatmullRomCurve3(points.map((p) => new V(...p)));
    return part(root, new T.TubeGeometry(curve, 48, radius, 10), material);
  }
  function rod(o, a, b) {
    let d = b.clone().sub(a);
    o.position.lerpVectors(a, b, 0.5);
    o.scale.y = d.length();
    o.quaternion.setFromUnitVectors(up, d.normalize());
  }
  function shaft(z, len, radius, material) {
    let g = group(root, 0, 0.33, z);
    cyl(g, material, radius, len, 0, 0, 0, 'z');
    box(g, gold, 0.021, 0.012, len * 0.93, 0, radius, 0);
    for (let sign of [-1, 1]) cyl(g, iron, radius * 1.36, 0.044, 0, 0, sign * len * 0.46, 'z');
    return g;
  }
  for (let side of [-1, 1]) {
    box(root, iron, 0.09, 0.089, 2 * half + 0.69, side * 0.415, 0.216, 0);
    box(root, steel, 0.052, 0.016, 2 * half + 0.69, side * 0.415, 0.265, 0);
    for (let z of [-half, half]) box(root, iron, 0.097, 0.083, 0.46, side * 0.44, 0.346, z);
    if (side === -1 || bm) {
      let x = 0.296 * side;
      pipe(
        [
          [0.24 * side, 0.49, -half],
          [x, 0.18, -half + 0.25],
          [x, 0.163, 0.42],
          [x, 0.214, half - 0.33],
          [x, 0.46, half],
          [0.416 * side, 0.27, half + 0.31],
          [0.416 * side, 0.27, half + 0.71]
        ],
        steel,
        0.036
      );
      cyl(root, iron, 0.087, 0.38, x, 0.163, 0.22, 'z');
      cyl(root, steel, 0.102, 0.245, 0.416 * side, 0.27, half + 0.464, 'z');
      cyl(root, coal, 0.033, 0.026, 0.416 * side, 0.27, half + 0.713, 'z');
    }
  }
  for (let z of [-half, half, 0]) box(root, iron, 0.83, 0.08, 0.08, 0, 0.215, z);
  box(root, coal, 1.02, 0.45, 0.071, 0, 0.462, -half - 0.475);
  for (let j = 0; j < 11; j++) box(root, rim, 0.954, 0.012, 0.08, 0, 0.26 + j * 0.039, -half - 0.474);
  for (let side of [-1, 1]) {
    pipe(
      [
        [0.42 * side, 0.664, -half - 0.47],
        [0.42 * side, 0.61, -half - 0.3],
        [0.21 * side, 0.511, -half - 0.22]
      ],
      side === 1 ? red : aqua,
      0.021
    );
  }
  let crank = shaft(-half, 0.656, 0.049, steel),
    pistons = [];
  box(root, shell, bm ? 0.59 : 0.278, 0.39, 0.66, 0, 0.48, -half);
  box(root, iron, 0.31, 0.095, 0.64, 0, 0.227, -half);

  const kind = cars[car.model].engine,
    rotary = kind === 'rotary',
    flat = kind === 'flat',
    six = kind === 'six';
  const rotors = [];
  if (rotary) {
    for (let side of [-1, 1]) {
      let z = -half + side * 0.135;
      cyl(root, shell, 0.204, 0.234, 0, 0.33, z, 'z');
      const holder = group(root, 0, 0.33, z);
      rotors.push(holder);
      const tri = part(holder, new T.CylinderGeometry(0.164, 0.164, 0.149, 3), gold);
      tri.rotation.x = PI / 2;
      cyl(holder, iron, 0.052, 0.17, 0, 0, 0, 'z');
    }
  }
  const count = flat ? 3 : six ? 6 : 4;
  for (let bank of rotary ? [] : bm || flat ? [-1, 1] : [0])
    for (let i = 0; i < count; i++) {
      let g = group(root, 0, 0.33, -half + (i - (count - 1) * 0.5) * (0.6 / count) + bank * 0.032);
      g.rotation.z = bank * (flat ? PI / 2 : 0.77);
      if (six) g.scale.z = 0.66;
      let top = cyl(g, steel, 0.066, 0.081, 0, 0.29, 0, 'y'),
        pin = cyl(g, gold, 0.028, 0.074, 0, 0, 0, 'z'),
        link = cyl(g, bright, 0.018, 1, 0, 0, 0, 'y');
      let old = group(g, 0, 0, 0);
      old.add(top);
      for (let k = 0; k < 2; k++) cyl(old, coal, 0.067, 0.006, 0, 0.3 + 0.014 * k, 0, 'y');
      cyl(g, shell, 0.072, 0.247, 0, 0.218, 0, 'y');
      cyl(g, red, 0.075, 0.015, 0, 0.351, 0, 'y');
      pistons.push({
        old,
        pin,
        link,
        phase:
          (bm
            ? [0, PI / 2, -PI / 2, PI]
            : six || flat
              ? [0, TAU / 3, (2 * TAU) / 3, (2 * TAU) / 3, TAU / 3, 0]
              : [0, PI, PI, 0])[i] - g.rotation.z
      });
    }
  let clutch = shaft(-half + 0.39, 0.092, 0.146, gold);
  let gearbox = group(root, 0, 0.33, -half + 0.7);
  box(gearbox, shell, 0.325, 0.31, 0.48, 0, 0, 0);
  let gears = [];
  for (let i = 1; i < r.motor.spec.gears.length; i++) {
    let z = (i - 3.5) * 0.071;
    gears.push(cyl(gearbox, steel, 0.149 - i * 0.013, 0.045, 0, 0, z, 'z'));
    cyl(gearbox, iron, 0.055, 0.022, 0, 0, z + 0.032, 'z');
    let lip = group(gearbox, 0, 0, z);
    box(lip, gold, 0.021, 0.014, 0.042, 0, 0.15 - i * 0.013, 0);
    gears.at(-1).userData.lip = lip;
  }
  let shaftStart = -half + 0.94,
    prop = shaft((shaftStart + half) / 2, half - shaftStart, 0.052, aqua);
  cyl(root, iron, 0.164, 0.358, 0, 0.33, half);
  for (let x of [-0.167, 0.167]) cyl(root, gold, 0.155, 0.029, x, 0.33, half);
  for (let i = -3; i <= 3; i++) box(root, steel, 0.012, 0.29, 0.26, i * 0.038, 0.33, half);
  const rack = cyl(root, aqua, 0.028, 0.89, 0, 0.36, -half + 0.16);
  let column = cyl(root, steel, 0.022, 1, 0, 0, 0, 'y');
  rod(column, new V((bm ? -1 : 1) * 0.19, 0.36, -half + 0.16), car.steeringWheel.position);
  let coils = [],
    points = [];
  for (let j = 0; j <= 126; j++) {
    let t = j / 126;
    points.push(new V(0.069 * cos(t * TAU * 7), t, 0.069 * sin(t * TAU * 7)));
  }
  let spring = new T.TubeGeometry(new T.CatmullRomCurve3(points), 134, 0.011, 7);
  for (let t of r.rubber) {
    let x = t.b - t.sign * 0.168,
      z = t.front ? -half : half;
    let coil = part(root, spring, red, x, 0.35, z);
    for (let sign of [-1, 1]) {
      let brace = cyl(root, iron, 0.021, 1, 0, 0, 0, 'y');
      rod(brace, new V(t.sign * 0.416, 0.27, z + sign * 0.256), new V(x, 0.742, z));
    }
    cyl(root, steel, 0.024, 0.42, x, 0.543, z, 'y');
    cyl(root, gold, 0.085, 0.03, x, 0.75, z, 'y');
    let damper = cyl(root, iron, 0.05, 0.285, x, 0.4, z, 'y');
    let cap = cyl(root, gold, 0.082, 0.022, x, 0.41, z, 'y');
    let arms = [aqua, steel, steel, gold].map((m, i) => cyl(root, m, i === 3 ? 0.033 : 0.021, 1, 0, 0, 0, 'y'));
    coils.push({ coil, cap, arms, x, z, damper });
  }
  return {
    root,
    update(r, state, remainder) {
      let e = r.motor,
        phase = e.crank + (state === 'race' ? (remainder * e.rpm) / 9.5493 : 0);
      root.rotation.copy(car.hull.rotation);
      root.position.copy(car.hull.position);
      crank.rotation.z = clutch.rotation.z = phase;
      prop.rotation.z = e.shaft + remainder * 0.5 * (r.rubber[2].omega + r.rubber[3].omega) * e.spec.final;
      clutch.position.z = -half + 0.39 + 0.027 * (1 - e.clutch);
      gears.forEach((g, i) => {
        g.material = i === e.gear - 1 ? red : steel;
        g.userData.lip.rotation.z = prop.rotation.z;
      });
      rotors.forEach((g, i) => {
        g.rotation.z = phase / 3 + i * PI;
        g.position.x = 0.034 * cos(phase + i * PI);
        g.position.y = 0.33 + 0.034 * sin(phase + i * PI);
      });
      for (let p of pistons) {
        let a = phase + p.phase,
          x = 0.061 * sin(a),
          y = 0.061 * cos(a);
        let height = y + sqrt(0.222 ** 2 - x * x);
        p.old.position.y = height - 0.29;
        p.pin.position.set(x, y, 0);
        rod(p.link, p.pin.position, new V(0, height, 0));
      }
      rack.position.x = -sin(r.steer) * 0.135;
      coils.forEach(({ coil, cap, arms, x, z, damper }, i) => {
        let t = r.rubber[i],
          dy = (t.travel || 0) + r.setup.drop * 0.001,
          y = 0.319 + dy;
        cap.position.y = coil.position.y = y + 0.068;
        coil.scale.y = 0.74 - coil.position.y;
        damper.position.y = y + 0.045;
        let b = t.b * 0.9;
        for (let j of [-1, 1]) rod(arms[j + 1], new V(x * 0.59, 0.25, z + j * 0.234), new V(b, y - 0.071, z));
        rod(arms[1], new V(x * 0.59, 0.412, z), new V(b, y + 0.058, z));
        if (t.front)
          rod(
            arms[3],
            new V(rack.position.x + t.sign * 0.42, 0.36, z + 0.16),
            new V(b - sin(t.angle) * 0.146, y, z + 0.146 * cos(t.angle))
          );
        else rod(arms[3], new V(0, 0.33, z), new V(b, y, z));
      });
    }
  };
}
