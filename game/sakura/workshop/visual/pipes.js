// Exhaust tips. Pure shapes (shape.js) in the body's measure (z to the tail). The stock car keeps the model's own
// pipe; the cat-back system shows two polished tips (one on each side where the car has two exits), the straight
// pipe one big tip of burnt titanium.
import { Shape, tone } from './shape.js';

const STEEL = tone(0xc6c6d0),
  SOOT = tone(0x060607),
  BURNT = [tone(0x8d8f9c), tone(0xb78a3a), tone(0x7a3f9a), tone(0x2f5fd0)]; // titanium, from the car to the tip's edge

function tip(s, [x, y, z], r, burnt) {
  const c = burnt ? BURNT : [STEEL, STEEL, STEEL, STEEL],
    len = burnt ? 0.07 : 0.05; // how far it stands out of the bumper
  s.turn(
    [
      [r * 0.94, -0.26, c[0]],
      [r * 0.94, -0.06, c[1]],
      [r, len - 0.045, c[2]],
      [r, len - 0.004, c[3]],
      [r, len - 0.004, c[3]],
      [r - 0.004, len, c[3]],
      [r - 0.008, len - 0.004, c[3]],
      [r - 0.008, len - 0.004, SOOT],
      [r - 0.01, -0.2, SOOT],
      [0, -0.2, SOOT]
    ],
    14,
    STEEL,
    { axis: 'z', at: [x, y, z] }
  );
}
// stage 1 cat-back, 2 straight;  exits: the car's tail pipes as [x, y, z of the bumper's face there]
export function tips(stage, exits) {
  const s = new Shape();
  if (!stage) return s;
  for (const exit of exits) {
    if (stage === 2) tip(s, exit, exits.length > 1 ? 0.052 : 0.062, true);
    else if (exits.length > 1) tip(s, exit, 0.045, false);
    else for (const dx of [-0.047, 0.047]) tip(s, [exit[0] + dx, exit[1], exit[2]], 0.04, false);
  }
  return s;
}
// Where the flame of the first exit starts.
export const muzzle = (exits) => exits[0];
