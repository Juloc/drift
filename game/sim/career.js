// The career of the Sakura pass on the page's side: credits, driver level, owned cars and their fitted parts.
// The server keeps all of it and decides what is earned and what a purchase costs (src/Drift/Careers); this module
// works out what can be worked out from career.json (the one catalogue both sides read); asking the server is
// net/career.js. No page, no three.js, no network: it runs under node (net/career.test.mjs), and the server has the same
// rating in C# (CareerCatalogue.Rating); both read tests/vectors/career-class.json, so the two cannot drift apart.
//
// A car's fitted parts are the workshop's `build.parts`: { slot: part id }, a missing slot holds the stock part.
// A part of the catalogue is named 'slot/part'.

export const partKey = (slot, part) => `${slot}/${part}`;

// Does the part fitted in this slot count? Stock and unknown parts never do, and a part that needs another one
// (the boost controller needs a turbo) only beside it, as in the workshop (build.js usable).
function counted(catalogue, parts, slot) {
  const entry = catalogue.parts[partKey(slot, parts[slot])];
  if (!entry) return null;
  if (entry.needs && !entry.needs[1].includes(parts[entry.needs[0]])) return null;
  return entry;
}

/** The rating of a build: the car's base value plus the points of every fitted part that counts. Null for a car the catalogue does not have. */
export function rating(catalogue, car, parts = {}) {
  const row = Object.hasOwn(catalogue.cars, car) ? catalogue.cars[car] : null;
  if (!row) return null;
  let sum = row.base;
  for (const slot of Object.keys(parts || {})) sum += counted(catalogue, parts, slot)?.points ?? 0;
  return sum;
}

/** The class of a rating: the last class that starts at or below it (D to S); below the first class it is the first. */
export function classOf(catalogue, value) {
  let id = catalogue.classes[0].id;
  for (const c of catalogue.classes) if (value >= c.from) id = c.id;
  return id;
}

/** The performance class of a build, or null for a car the catalogue does not have. */
export function performanceClass(catalogue, car, parts = {}) {
  const value = rating(catalogue, car, parts);
  return value === null ? null : classOf(catalogue, value);
}

/** The driver level for an amount of experience, and the experience the next level starts at (null at the last level). */
export function levelOf(catalogue, xp) {
  let level = 1,
    next = null;
  for (const row of catalogue.levels) {
    if (xp >= row.xp) level = row.level;
    else {
      next = row.xp;
      break;
    }
  }
  return { level, next };
}

/** What a part costs on this car now: nothing when it is owned already, its price otherwise; null for stock and unknown parts. */
export function priceOf(catalogue, owned, slot, part) {
  const key = partKey(slot, part),
    entry = catalogue.parts[key];
  if (!entry) return null;
  return (owned || []).includes(key) ? 0 : entry.price;
}

/** The cars a new player picks the free first one from: [{ key, class }], in the catalogue's order. The server takes only these (career.json start.cars). */
export const firstCars = (catalogue) => catalogue.start.cars.map((key) => ({ key, class: performanceClass(catalogue, key) }));

/**
 * The career of somebody the server keeps nothing for (a guest of a link, a visitor without an account, a page
 * without a server): the starter car as it leaves the factory, no credits, level 1. The server answers the same.
 */
export function starter(catalogue) {
  const car = catalogue.start.car;
  return {
    kept: false,
    choose: false,
    credits: 0,
    xp: 0,
    ...levelOf(catalogue, 0),
    car,
    cars: [{ key: car, parts: {}, owned: [], rating: rating(catalogue, car), class: performanceClass(catalogue, car) }]
  };
}
