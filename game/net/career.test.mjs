// The career's catalogue (career.json) and what the page works out from it (career.js). The class vectors in
// tests/vectors/career-class.json are read by the server's C# test too (CareerTests).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { garage } from '../sim/cars.js';
import { exercises } from '../sim/drills.js';
import { classOf, firstCars, levelOf, partKey, performanceClass, priceOf, rating, starter } from '../sim/career.js';
import { TEXT } from '../ui/firstcar.js';
import { careerClient, doors, loadCatalogue } from './career.js';

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const catalogue = read('../data/career.json');
const vectors = read('../../tests/vectors/career-class.json');
const KEY = /^[a-z0-9-]{1,32}$/;

test('the shared class vectors (the server reads the same file) give their ratings and classes', () => {
  assert.ok(vectors.cases.length >= 12);
  for (const c of vectors.cases) {
    assert.equal(rating(vectors.catalogue, c.car, c.parts), c.rating, c.name);
    assert.equal(performanceClass(vectors.catalogue, c.car, c.parts), c.class, c.name);
  }
  assert.deepEqual([...new Set(vectors.cases.map((c) => c.class))].sort(), ['A', 'B', 'C', 'D', 'S', null].sort(), 'every class comes up');
});

test('the catalogue prices every car of the car table and nothing else, and the starter car is one of them', () => {
  assert.deepEqual(Object.keys(catalogue.cars).sort(), garage(true).map((car) => car.key).sort());
  for (const [key, car] of Object.entries(catalogue.cars)) {
    assert.match(key, KEY);
    assert.ok(Number.isInteger(car.price) && car.price > 0, `${key}: price`);
    assert.ok(Number.isInteger(car.base) && car.base > 0, `${key}: base`);
  }
  assert.equal(catalogue.start.car, 'ae-black');
  assert.ok(Number.isInteger(catalogue.start.credits) && catalogue.start.credits >= 0);
});

test('the free first car is the AE86, the MX-5 or the 180SX, each of the lowest class, with 1 000 credits (the owner\'s decision)', () => {
  assert.deepEqual(firstCars(catalogue), ['ae-black', 'mx5', '180sx'].map((key) => ({ key, class: 'D' })));
  assert.ok(catalogue.start.cars.includes(catalogue.start.car));
  assert.equal(catalogue.start.credits, 1000);
  for (const { key } of firstCars(catalogue)) assert.ok(TEXT[key], `${key}: a line in the panel`);
  for (const [key, text] of Object.entries(TEXT)) assert.ok(text.length === 2 && text.every(Boolean), `${key}: German and English`);
});

test('prices are brisk: a useful part after two or three good races, the next car after about ten', () => {
  // a good race: second place online and 20 000 judged drift points, with the rewards of the levels reached on the way
  const race = catalogue.pay.race.online[1] + (20000 * catalogue.pay.drift.per1000) / 1000;
  const after = (races) => {
    const xp = race * races * catalogue.xp.perCredit;
    return catalogue.start.credits + race * races + catalogue.levels.filter((row) => row.xp <= xp).reduce((sum, row) => sum + (row.credits ?? 0), 0);
  };
  const racesFor = (price) => {
    let n = 0;
    while (after(n) < price) n++;
    return n;
  };
  const coilovers = catalogue.parts['suspension/coilovers'].price;
  assert.ok(racesFor(coilovers) >= 2 && racesFor(coilovers) <= 3, `coilovers: ${racesFor(coilovers)} races`);
  for (const { key } of firstCars(catalogue)) {
    const next = Math.min(...Object.entries(catalogue.cars).filter(([other]) => other !== key).map(([, car]) => car.price));
    const races = racesFor(coilovers + next); // the part is bought on the way
    assert.ok(races >= 8 && races <= 12, `the next car after ${key}: ${races} races`);
  }
});

test('every part has a group, a stage, a price and points, and what it needs exists', () => {
  const slots = new Map();
  for (const [key, part] of Object.entries(catalogue.parts)) {
    const [slot, id, more] = key.split('/');
    assert.ok(KEY.test(slot) && KEY.test(id) && more === undefined && id !== 'stock', key);
    assert.match(part.group, KEY);
    assert.ok(Number.isInteger(part.stage) && part.stage >= 1, `${key}: stage`);
    assert.ok(Number.isInteger(part.price) && part.price >= 0, `${key}: price`);
    assert.ok(Number.isInteger(part.points), `${key}: points`);
    slots.set(slot, [...(slots.get(slot) || []), part]);
  }
  for (const [slot, parts] of slots) {
    assert.deepEqual(parts.map((part) => part.stage).sort(), parts.map((_, i) => i + 1), `${slot}: stages 1 to n`);
    assert.equal(new Set(parts.map((part) => part.group)).size, 1, `${slot}: one group`);
  }
  for (const [key, part] of Object.entries(catalogue.parts).filter(([, part]) => part.needs)) {
    const [slot, ids] = part.needs;
    assert.notEqual(slot, key.split('/')[0], `${key}: needs another slot`);
    assert.ok(ids.length > 0);
    for (const id of ids) assert.ok(catalogue.parts[partKey(slot, id)], `${key} needs ${slot}/${id}`);
  }
});

test('the parts are the workshop\'s: the same slots, ids, groups and needs (once its catalogue is beside this one)', async (t) => {
  const file = new URL('../data/parts.js', import.meta.url);
  if (!existsSync(file)) return t.skip('game/data/parts.js is not in this branch yet');
  const { catalogue: workshop } = await import(file.href);
  const theirs = {};
  for (const category of workshop)
    for (const slot of category.slots)
      slot.parts.forEach((part, stage) => {
        if (stage > 0) theirs[partKey(slot.id, part.id)] = { group: category.id, stage, ...(part.needs && { needs: part.needs }) };
        else assert.equal(part.id, 'stock', `${slot.id}: the first part is the stock one`);
      });
  const ours = Object.fromEntries(Object.entries(catalogue.parts).map(([key, { group, stage, needs }]) => [key, { group, stage, ...(needs && { needs }) }]));
  assert.deepEqual(ours, theirs);
});

test('classes rise from D to S, and a full build lifts the starter car by classes', () => {
  assert.deepEqual(catalogue.classes.map((c) => c.id), ['D', 'C', 'B', 'A', 'S']);
  assert.equal(catalogue.classes[0].from, 0);
  for (let i = 1; i < catalogue.classes.length; i++) assert.ok(catalogue.classes[i].from > catalogue.classes[i - 1].from);
  const best = {};
  for (const [key, part] of Object.entries(catalogue.parts)) {
    const [slot, id] = key.split('/');
    if (!best[slot] || part.points > catalogue.parts[partKey(slot, best[slot])].points) best[slot] = id;
  }
  const car = catalogue.start.car;
  assert.equal(performanceClass(catalogue, car), 'D');
  assert.ok(rating(catalogue, car, best) >= catalogue.classes[3].from, 'the starter car reaches class A with every best part');
  assert.equal(classOf(catalogue, 1e9), 'S');
});

test('levels start at 1 with no experience, rise with it, and every level after the first has a reward', () => {
  catalogue.levels.forEach((row, i) => {
    assert.equal(row.level, i + 1);
    assert.ok(i === 0 ? row.xp === 0 && row.credits === undefined : row.xp > catalogue.levels[i - 1].xp && Number.isInteger(row.credits) && row.credits > 0, `level ${row.level}`);
  });
  assert.deepEqual(levelOf(catalogue, 0), { level: 1, next: catalogue.levels[1].xp });
  assert.deepEqual(levelOf(catalogue, catalogue.levels[1].xp - 1), { level: 1, next: catalogue.levels[1].xp });
  assert.deepEqual(levelOf(catalogue, catalogue.levels[1].xp), { level: 2, next: catalogue.levels[2].xp });
  assert.deepEqual(levelOf(catalogue, 1e12), { level: catalogue.levels.length, next: null });
  assert.ok(Number.isInteger(catalogue.xp.perCredit) && catalogue.xp.perCredit >= 0);
});

test('the pay rates are whole credits: drift, race places, practice exercises once, daily and weekly tasks', () => {
  const { drift, race, practice, daily, weekly } = catalogue.pay;
  assert.ok(Number.isInteger(drift.per1000) && drift.per1000 > 0 && drift.tandemPer1000 > drift.per1000, 'tandem pays more');
  for (const list of [race.bots, race.online]) {
    assert.ok(list.length > 0 && list.every(Number.isInteger));
    for (let i = 1; i < list.length; i++) assert.ok(list[i] <= list[i - 1], 'a better place never pays less');
  }
  assert.ok(race.online[0] > race.bots[0], 'online pays more than against bots');
  for (const [id, credits] of Object.entries(practice)) assert.ok(KEY.test(id) && Number.isInteger(credits) && credits > 0, id);
  for (const task of [...daily, ...weekly]) {
    assert.match(task.id, KEY);
    assert.ok(['drift', 'races'].includes(task.measure) && Number.isInteger(task.goal) && task.goal > 0 && Number.isInteger(task.credits) && task.credits > 0, task.id);
  }
  assert.equal(new Set([...daily, ...weekly].map((task) => task.id)).size, daily.length + weekly.length);
});

test('every exercise of the practice ground has its pay, and nothing else is paid as practice', () => {
  const ids = exercises().list.map((exercise) => exercise.id);
  assert.deepEqual(Object.keys(catalogue.pay.practice).sort(), ids.sort());
});

test('a part costs its price until it is owned, and stock costs nothing to name', () => {
  assert.equal(priceOf(catalogue, [], 'turbo', 'small'), catalogue.parts['turbo/small'].price);
  assert.equal(priceOf(catalogue, ['turbo/small'], 'turbo', 'small'), 0);
  assert.equal(priceOf(catalogue, [], 'turbo', 'stock'), null);
});

test('the starter state: the starter car from the factory, no credits, level 1, nothing kept', () => {
  const s = starter(catalogue);
  assert.deepEqual(s, {
    kept: false, choose: false, credits: 0, xp: 0, level: 1, next: catalogue.levels[1].xp, car: 'ae-black',
    cars: [{ key: 'ae-black', parts: {}, owned: [], rating: catalogue.cars['ae-black'].base, class: 'D' }]
  });
});

test('the client asks the right door, never sends a price, and a guest cannot buy', async () => {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url: String(url), ...init });
    if (String(url).endsWith('/cars')) return { ok: false, status: 409, json: async () => ({ error: 'credits_short' }) };
    return { ok: true, status: 200, json: async () => ({ credits: 5 }) };
  };
  const games = careerClient({ fetch, kind: 'games' });
  assert.deepEqual(await games.load(), { ok: true, career: { credits: 5 } });
  assert.deepEqual(await games.buyCar('mx5'), { ok: false, status: 409, code: 'credits_short' });
  await games.fitPart('mx5', 'turbo', 'small');
  await games.removePart('mx5', 'turbo');
  await games.selectCar('mx5');
  await games.chooseStart('180sx');
  assert.deepEqual(calls.map((c) => [c.method, c.url, c.body]), [
    ['GET', doors.games, undefined],
    ['POST', doors.games + '/cars', '{"car":"mx5"}'],
    ['POST', doors.games + '/parts', '{"car":"mx5","slot":"turbo","part":"small"}'],
    ['POST', doors.games + '/parts/remove', '{"car":"mx5","slot":"turbo"}'],
    ['POST', doors.games + '/car', '{"car":"mx5"}'],
    ['POST', doors.games + '/start', '{"car":"180sx"}']
  ]);
  assert.ok(calls.slice(1).every((c) => c.headers['X-Base'] === '1'));
  assert.equal(doors.person, '/api/sakura/career');

  calls.length = 0;
  const guest = careerClient({ fetch, kind: 'guest' });
  assert.equal(guest.writes, false);
  assert.equal((await guest.load()).ok, true);
  assert.deepEqual(await guest.buyCar('mx5'), { ok: false, status: 0, code: 'read_only' });
  assert.deepEqual(calls.map((c) => c.url), [doors.guest]);

  assert.deepEqual(await careerClient({ fetch, kind: null }).load(), { ok: false, status: 0, code: 'offline' });
  const down = careerClient({ fetch: async () => { throw new Error('no network'); }, kind: 'person' });
  assert.deepEqual(await down.load(), { ok: false, status: 0, code: 'offline' });
  assert.deepEqual(await loadCatalogue(async () => ({ ok: true, json: async () => catalogue })), catalogue);
});
