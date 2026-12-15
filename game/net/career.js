// The career's link to the server (GAME-05): where it lives for each kind of player, the catalogue file, the client. The rules that
// need no server (rating, class, level, price) are sim/career.js.
// Where the career lives for each kind of player net.js identify() knows. Guests and visitors can only read.
export const doors = {
  person: '/api/sakura/career',
  games: '/api/games/sakura/career',
  guest: '/api/guest/sakura/career',
  open: '/api/open/sakura/career'
};

/** The catalogue file, data/career.json. */
export async function loadCatalogue(fetch = globalThis.fetch, url = new URL('../data/career.json', import.meta.url)) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error('career.json: ' + r.status);
  return r.json();
}

/**
 * The server's side of the career for one player. Every call resolves to { ok: true, career } with the whole state
 * as the server has it now, or { ok: false, status, code }: the code names the failure and has a text in German and
 * English ('credits_short', 'car_owned', 'car_unknown', 'car_not_owned', 'part_unknown', 'part_needs', 'start_car', 'start_chosen', 'too_many';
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
    chooseStart: (car) => ask('/start', { car }), // the free first car, once, while the career says `choose`
    buyCar: (car) => ask('/cars', { car }),
    fitPart: (car, slot, part) => ask('/parts', { car, slot, part }),
    removePart: (car, slot) => ask('/parts/remove', { car, slot }),
    selectCar: (car) => ask('/car', { car })
  };
}
