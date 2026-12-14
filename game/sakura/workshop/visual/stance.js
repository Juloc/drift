// How the wheels stand under the body: how far out, how wide, and where the wide arches end. Pure numbers.
// Ride height and camber come straight from the build's figures (build.js: drop in mm, camber in radians) and
// are set on the body and the wheels by the race; this file adds what must not look wrong: a wider tyre grows
// outwards, and a wheel that sits up in its arch is not pushed through the wing.
//
//   anchor   a car's row of anchors.js (wheel: radius, tyre width, the hubs' x;  arch: the wing's x and the
//            opening's radius, front and rear)
//   setup    the figures of build.js (spacer, drop, camberFront, camberRear)
//   look     look.js (tyreFront, tyreRear, wide)
const { sin, abs, max, min } = Math;

export const FLARE = 0.05, // an arch stands at least this far out of the wing
  CLEAR = 0.012; // a tyre nearer than this to the arch's top counts as inside it

export function axle(anchor, setup, look, front) {
  const i = front ? 0 : 1,
    extra = front ? look.tyreFront : look.tyreRear,
    width = anchor.wheel.width + extra,
    radius = anchor.wheel.radius,
    hub = anchor.wheel.x[i],
    wished = setup.spacer + extra / 2,
    lean = sin(abs(front ? setup.camberFront : setup.camberRear)) * radius;
  // the arch covers the tyre: its edge stands outside the tyre's outer wall
  const wing = look.wide ? max(anchor.arch.x[i] + FLARE, hub + wished + width / 2 + 0.014) : anchor.arch.x[i];
  const gap = anchor.arch.r[i] - radius - setup.drop / 1000;
  let out = wished;
  // up in the arch: the tyre's top stays inside the wing (camber leans it in)
  if (gap < CLEAR) out = min(wished, max(0, wing - 0.006 - width / 2 + lean - hub));
  return { out, width, wing, gap, tucked: gap < CLEAR };
}

export function stance(anchor, setup, look) {
  return { front: axle(anchor, setup, look, true), rear: axle(anchor, setup, look, false) };
}
