// What a build shows on the car. The catalogue's parts carry a `look` beside their physics (parts.js); this file
// gathers the looks of the fitted parts into the choice the fitting kit takes (fit/workshop.js: one part or none
// in each of its nine slots) and the underglow, which is the game's own. Pure, no page.
//
//   look(build)        -> { kit: { rim: 'mesh', wing: 'gt', ... }, glow: 'blue' | '' }
//   kitOf(carKey)      -> the kit's name of a car ('ae86' for 'ae-black'), or null: the kit has no row for it
//   has(carKey, look)  -> true where a part's look cannot be fitted to this car (ui.js greys the tile)
//   pack(look) / unpack(number)   the whole look in 27 bits, for sending a build to other players (net: not yet)
import { catalogue } from '../parts.js';
import { fitted, usable } from '../build.js';
import { slots, profiles } from '../fit/workshop.js';

export const glows = ['white', 'blue', 'cyan', 'green', 'pink', 'purple', 'red', 'amber'];
export const stockLook = () => ({ kit: {}, glow: '' });

export function look(build) {
  const all = stockLook();
  if (!build) return all;
  for (const category of catalogue)
    for (const slot of category.slots) {
      const part = fitted(build, slot);
      if (!part.look || !usable(build, part)) continue;
      for (const [k, v] of Object.entries(part.look)) {
        if (k === 'glow') all.glow = v;
        else all.kit[k] = v;
      }
    }
  return all;
}
// One line that changes exactly when the look does.
export const lookKey = (l) => Object.keys(slots).map((k) => l.kit[k] || '').join('|') + '|' + l.glow;

export const kitOf = (key) => (key === 'ae-black' ? 'ae86' : Object.hasOwn(profiles, key) ? key : null);
export const has = (key, partLook) => !!partLook && !kitOf(key) && Object.keys(partLook).some((k) => k !== 'glow');

// The look as one number: each slot's choice as its place in the slot's list plus one (0 = stock), in as few bits
// as the list needs, the slots in the kit's own order, then the underglow. 27 bits: four bytes on the wire.
const fields = [...Object.entries(slots), ['glow', glows]].map(([name, list]) => ({ name, list, bits: Math.ceil(Math.log2(list.length + 1)) }));
export const packBits = fields.reduce((sum, f) => sum + f.bits, 0);
export function pack(l) {
  let n = 0,
    shift = 1;
  for (const f of fields) {
    const v = f.name === 'glow' ? l.glow : l.kit[f.name];
    n += (f.list.indexOf(v) + 1) * shift;
    shift *= 2 ** f.bits;
  }
  return n;
}
export function unpack(n) {
  const l = stockLook();
  for (const f of fields) {
    const size = 2 ** f.bits,
      v = f.list[(n % size) - 1];
    n = Math.floor(n / size);
    if (!v) continue;
    if (f.name === 'glow') l.glow = v;
    else l.kit[f.name] = v;
  }
  return l;
}

// --- the size of a tuning rim ---
// The kit sets every rim at a fixed share of the wheel (KIT_RIM), which on some cars is smaller than the stock rim.
// A tuning rim is one inch larger than the car's stock rim and at least 82 % of the wheel; never so large that
// no tyre is left. `radius` is the wheel's outer radius (m), `share` the stock rim's share of the wheel's
// diameter as measured on the model (none or out of reason: 0.82).
export const KIT_RIM = 1.516; // the kit's rim diameter over the wheel's radius (fit/workshop.js)
export function rimSize(radius, share) {
  const wheel = 2 * radius,
    stock = (share > 0.6 && share < 0.9 ? share : 0.82) * wheel,
    diameter = Math.min(0.88 * wheel, Math.max(stock + 0.0254, 0.82 * wheel));
  return { diameter, scale: diameter / (radius * KIT_RIM) };
}
