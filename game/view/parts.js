import { T, PI, color, radial } from './world.js';
const basebox = new T.BoxGeometry(),
  cylinder = new T.CylinderGeometry(1, 1, 1, 64);
function part(parent, g, m, x = 0, y = 0, z = 0) {
  let o = new T.Mesh(g, m);
  o.position.set(x, y, z);
  parent.add(o);
  return o;
}
function box(parent, m, w, h, d, x, y, z) {
  let a = part(parent, basebox, m, x, y, z);
  a.scale.set(w, h, d);
  return a;
}
function cyl(parent, m, r, d, x, y, z, axis = 'x') {
  let a = part(parent, cylinder, m, x, y, z);
  a.scale.set(r, d, r);
  if (axis === 'x') a.rotation.z = PI / 2;
  else if (axis === 'z') a.rotation.x = PI / 2;
  return a;
}
const shadowTex = radial([
  [0, '#000'],
  [0.47, '#000e'],
  [0.78, '#0009'],
  [1, '#0000']
]);
const rim = new T.MeshPhongMaterial({ color: 0x958ba2 }),
  bright = new T.MeshPhongMaterial({ color: 0xd9cdda });
export { part, box, cyl, shadowTex, bright, rim };
