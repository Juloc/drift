// What a build shows on the car. The catalogue's parts carry a `look` beside their physics (parts.js); this file
// gathers the looks of the fitted parts into the choice the fitting kit takes (fit/workshop.js: one part or none
// in each of its nine slots) and the underglow, which is the game's own. Pure, no page.
//
//   look(build)        -> { kit: { rim: 'mesh', wing: 'gt', ... }, glow: 'blue' | '' }
//   kitOf(carKey)      -> the kit's name of a car ('ae86' for 'ae-black'), or null: the kit has no row for it
//   has(carKey, look)  -> true where a part's look cannot be fitted to this car (ui.js greys the tile)
//   pack(look) / unpack(number)   the whole look in 27 bits, for sending a build to other players (net.js `look`)
import { catalogue } from '../../data/parts.js';
import { fitted, usable } from '../../sim/build.js';
import { slots, profiles } from '../../kit/fit/workshop.js';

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

// --- what the kit's table does not know of a car (fit/profiles.js stays as it came) ---
// The stock faces that go when a kit part takes their place: with a kit wing, every face of the body behind `behind`
// and above `above` (metres in the kit's frame: z to the tail, y up). The AE86's own spoiler stands on its hatch.
export const stockMask = { ae86: { wing: { behind: 1.765, above: 0.887 } } };
// Where a kit part sits beside the kit's own place for it, [up, to the tail] in metres. 'diffuser' moves the
// undertray and its infill together. The AE86: the wing down onto the hatch its spoiler stood on, the apron and
// the undertray up and back to the bumper's lower edge.
export const nudges = { ae86: { wing: [-0.058, 0], rear: [0.06, 0.07], diffuser: [0.03, 0.05] } };
export const nudgeOf = (carKit, name) => nudges[carKit]?.[name === 'rear_transition' ? 'diffuser' : name.split('-')[0]] || null;

// --- a wheel flush with its flare ---
// Each flare kind: the kit's width class and how far the model's outer edge stands out of the arch (m).
export const flares = { street: [0.026, 0.061], club: [0.05, 0.086], track: [0.073, 0.117] };
export const FLUSH = 0.015; // the tyre's outer face stays this far inside the flare's edge
// How far out a kit wheel stands (m): its outer face just inside the flare's outer edge, never less than the kit's
// own place for it (`kit`), never beyond the edge. `arch` is the arch's half width, `x` the wheel's, `width` the tyre's.
export function flushOut(flare, arch, x, width, kit = 0) {
  const f = flares[flare];
  if (!f) return kit;
  const edge = arch - 0.003 + f[1];
  return Math.max(0, kit, Math.min(edge - FLUSH, edge) - x - width / 2);
}
