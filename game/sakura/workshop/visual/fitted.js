// The loaded part models (models.js) set on a car: each function takes a model's groups and gives the same
// kind of shape as the code-made part it stands in for (wheels.js, body.js, pipes.js), sized from the same
// anchors. Pure: plain arrays in, shapes out. The models' own measures are in docs/ASSETS.md.
import { Shape, tone } from './shape.js';
import { LOW } from './body.js';

const { max, min, hypot } = Math;
const keep = (c) => c,
  WHITE = () => [1, 1, 1];
// A model's painted metal in the colour chosen: its greys stay lighter and darker greys of that colour.
const painted = (paint) => (c) => {
  const grey = max(c[0], c[1], c[2]) - min(c[0], c[1], c[2]) < 0.08,
    k = grey ? min(1, (c[0] + c[1] + c[2]) / 3 / 0.87) : 1;
  return [paint[0] * k, paint[1] * k, paint[2] * k];
};
export const rimModel = { spoke5: 'rim-five', spoke6: 'rim-six', multi: 'rim-multi', mesh: 'rim-mesh', dish: 'rim-deep', turbine: 'rim-turbine' };

// A rim model (axle x, face +x, diameter 1, width 0.45) as the wheel's rim: its lip at the rim's radius + 13 mm.
export function rimFrom(groups, { radius, width, paint }) {
  const s = new Shape(),
    d = 2 * (radius + 0.013),
    w = width / 0.45,
    colour = painted(tone(paint));
  for (const g of groups) s.take(g, (p) => [p[0] * w, p[1] * d, p[2] * d], g.material === 'alloy' ? colour : keep);
  return s;
}
// A caliper model (disc of diameter 1 round the origin, mounted towards +z) on a disc at `x` of the axle:
// as big as the barrel allows, behind the axle at the front and before it at the rear.
//   corner: how far the model reaches from the axle (0.606 the normal one, 0.642 the large one)
export function caliperFrom(groups, { rim, x, front, paint, corner }) {
  const s = new Shape(),
    k = (rim - 0.024) / corner,
    turn = front ? 1 : -1,
    colour = tone(paint);
  for (const g of groups) s.take(g, (p) => [x + p[0] * k * 0.8, p[1] * k, p[2] * k * turn], g.material === 'caliper' ? () => colour : keep);
  return { caliper: s, disc: 0.53 * k }; // the biggest disc that still runs inside the caliper's bridge
}
// A tip model (fixed at z 0, opening towards +z) at an exit [x, y, z of the bumper's face]: its mouth stands
// `out` behind the bumper.
export function tipFrom(groups, exit, { scale = 1, length, out = 0.05 }) {
  const s = new Shape();
  for (const g of groups) s.take(g, (p) => [exit[0] + p[0] * scale, exit[1] + p[1] * scale, exit[2] + out + (p[2] - length) * scale], keep);
  return s;
}
// What a body model's groups become: paint (the car's paint or black) and trim (always as modelled).
function split(groups, place) {
  const out = { paint: new Shape(), trim: new Shape() };
  for (const g of groups) {
    if (g.material === 'paint') out.paint.take(g, place, WHITE);
    else out.trim.take(g, place, keep);
  }
  return out;
}
// A wing model (width 1 along x, feet on y 0, front towards -z) on the lid: `span` wide, `grow` its other measures.
export function wingFrom(groups, anchor, { span, grow, back = 0.11 }) {
  const [z, y, , slope] = anchor.deck,
    at = z - back * grow; // the wing's middle, before the lid's edge
  return split(groups, (p) => [p[0] * span, y + slope * (z - at) - 0.008 + p[1] * grow, at + p[2] * grow]);
}
// The skirt model (length 1 along z, fixed at x 0, towards +x, top at y 0) under both sills.
export function skirtsFrom(groups, anchor) {
  const [y0, xf, xr] = anchor.sill,
    from = anchor.wheel.z[0] + anchor.arch.r[0] + 0.035,
    to = anchor.wheel.z[1] - anchor.arch.r[1] - 0.035,
    top = max(LOW + 0.074, y0 + 0.058), // the skirt's upper edge lies on the sill, 27 mm more of it reach up its side
    out = { paint: new Shape(), trim: new Shape() };
  const plain = groups.filter((g) => g.material !== 'alloy'); // without the model's row of screws
  for (const side of [-1, 1]) {
    const one = split(plain, (p) => {
      const t = p[2] + 0.5;
      return [side * (xf + (xr - xf) * t - 0.012 + p[0]), top + p[1], from + (to - from) * t];
    });
    out.paint.add(one.paint);
    out.trim.add(one.trim);
  }
  return out;
}
// The diffuser model (width 1 along x, fixed at z 0, towards +z) under the rear bumper.
export function diffuserFrom(groups, anchor) {
  const [z1, y1, half] = anchor.tail,
    deep = 0.9, // short, and its fins low (at most 52 mm): tucked up under the bumper, not a comb hanging from it
    y = max(LOW + 0.052, y1 - 0.012), // the plate's top lies in the bumper's lower edge
    tall = min(0.65, (y - LOW) / 0.08),
    black = tone(0x121216),
    out = { paint: new Shape(), trim: new Shape() };
  // tucked under the bumper, which curves in below: the plate ends a little before the bumper's rear
  for (const g of groups) out.trim.take(g, (p) => [p[0] * half * 1.3, y + p[1] * tall, z1 - 0.08 - 0.226 * deep + p[2] * deep], g.material === 'paint' ? () => black : keep);
  return out; // always black
}
// The arch model (a half ring of diameter 1 round the hub, fixed at x 0, towards +x) over each wheel opening.
//   edges: [front, rear] x of the arch's outer edge (stance.js)
export function archesFrom(groups, anchor, edges) {
  const out = { paint: new Shape(), trim: new Shape() },
    smooth = groups.filter((g) => g.material === 'paint'); // a moulded flare: the model's rivets and its dark seam are left off
  anchor.wheel.z.forEach((z0, i) => {
    const d = (anchor.arch.r[i] + 0.004) / 0.404, // the band's inner edge (0.404 of the model) follows the car's own opening
      reach = max(0.03, edges[i] - anchor.arch.x[i] + 0.02) / 0.083;
    for (const side of [-1, 1]) {
      const one = split(smooth, (p) => {
        // a slim band: what the model has outside its inner edge (0.404) is drawn in to 0.65 of it
        const r = hypot(p[1], p[2]),
          k = r > 0.404 ? (0.404 + (r - 0.404) * 0.65) / r : 1;
        return [side * (anchor.arch.x[i] - 0.02 + p[0] * reach), anchor.wheel.radius + p[1] * k * d, z0 + p[2] * k * d];
      });
      out.paint.add(one.paint);
      out.trim.add(one.trim);
    }
  });
  return out;
}
export const reachOf = (shape) => {
  let r = 0;
  for (let i = 0; i < shape.position.length; i += 3) r = max(r, hypot(shape.position[i + 1], shape.position[i + 2]));
  return r;
};
