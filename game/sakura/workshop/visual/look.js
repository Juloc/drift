// What a build shows on the car. The catalogue's parts carry a `look` beside their physics (parts.js); this file
// gathers the looks of the fitted parts into one plain object. Pure, no page.
import { catalogue } from '../parts.js';
import { fitted, usable } from '../build.js';

// A stock car: the model as its author made it, nothing added.
export const stockLook = () => ({
  rim: '', // a design of wheels.js, '' = the model's own wheels
  inches: 0, // rim size, 0 = the one that fits the car
  rimPaint: 'silver', // a name of wheels.js paints
  brake: 0, // 0 stock, 1 sport pads, 2 big kit
  pipe: 0, // 0 stock, 1 cat-back, 2 straight
  tyreFront: 0, // metres of tread added
  tyreRear: 0,
  wide: false, // bolt-on arches
  lip: false,
  skirts: false,
  diffuser: false,
  wing: '', // 'duck', 'mid', 'gt'
  kitPaint: false, // the kit in the car's paint instead of black
  glow: '' // a name of glow.js colours, '' = off
});

export function look(build) {
  const all = stockLook();
  if (!build) return all;
  for (const category of catalogue)
    for (const slot of category.slots) {
      const part = fitted(build, slot);
      if (part.look && usable(build, part)) Object.assign(all, part.look);
    }
  return all;
}
// One line that changes exactly when the look does.
export const lookKey = (l) => Object.values(l).join('|');
