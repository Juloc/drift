// The career of the Sakura pass on the page's side: credits, driver level, owned cars and their fitted parts.
// The server keeps all of it and decides what is earned and what a purchase costs (src/Drift/Careers); this module
// only reads career.json (the one catalogue both sides read), works out what can be worked out from it, and asks
// the server. No page, no three.js: the pure part runs under node (career.test.mjs), and the server has the same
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

/**
 * The career of somebody the server keeps nothing for (a guest of a link, a visitor without an account, a page
 * without a server): the starter car as it leaves the factory, no credits, level 1. The server answers the same.
 */
export function starter(catalogue) {
  const car = catalogue.start.car;
  return {
    kept: false,
    credits: 0,
    xp: 0,
    ...levelOf(catalogue, 0),
    car,
    cars: [{ key: car, parts: {}, owned: [], rating: rating(catalogue, car), class: performanceClass(catalogue, car) }]
  };
}

// Where the career lives for each kind of player net.js identify() knows. Guests and visitors can only read.
export const doors = {
  person: '/api/sakura/career',
  games: '/api/games/sakura/career',
  guest: '/api/guest/sakura/career',
  open: '/api/open/sakura/career'
};

/** The catalogue file, which lies beside this module. */
export async function loadCatalogue(fetch = globalThis.fetch, url = new URL('./career.json', import.meta.url)) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('career.json: ' + r.status);
  return r.json();
}

/**
 * The server's side of the career for one player. Every call resolves to { ok: true, career } with the whole state
 * as the server has it now, or { ok: false, status, code }: the code names the failure and has a text in German and
 * English ('credits_short', 'car_owned', 'car_unknown', 'car_not_owned', 'part_unknown', 'part_needs', 'too_many';
 * 'offline' when no answer came, 'read_only' for a player who cannot buy). The page never sends a price or an
 * amount: the server reads both from the catalogue.
 * @param {{fetch?: Function, kind?: 'person'|'games'|'guest'|'open'|null}} env  kind: as net.js identify() says
 */
export function careerClient({ fetch = globalThis.fetch, kind = null } = {}) {
  const url = doors[kind] ?? null,
    writes = kind === 'person' || kind === 'games';
  const ask = async (path, body) => {
    if (!url) return { ok: false, status: 0, code: 'offline' };
    if (body && !writes) return { ok: false, status: 0, code: 'read_only' };
    try {
      const r = await fetch(url + path, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Base': '1' } : { Accept: 'application/json' },
        ...(body && { body: JSON.stringify(body) })
      });
      const json = await r.json().catch(() => null);
      return r.ok && json ? { ok: true, career: json } : { ok: false, status: r.status, code: json?.error ?? 'failed' };
    } catch {
      return { ok: false, status: 0, code: 'offline' };
    }
  };
  return {
    writes,
    load: () => ask(''),
    buyCar: (car) => ask('/cars', { car }),
    fitPart: (car, slot, part) => ask('/parts', { car, slot, part }),
    removePart: (car, slot) => ask('/parts/remove', { car, slot }),
    selectCar: (car) => ask('/car', { car })
  };
}
