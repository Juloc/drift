// A place file of the map builder (docs/MAPS.md): what a person draws (the source part) and what is made from it
// for the server (the generated part, written by geometry.mjs's compile()). This module is the format: the names,
// the limits, a plain validation function, and the text a place is saved as. No package, no drawing; it runs in
// node and in the page.
//
// The generated part has the names of game/sakura/track.json, so the server's RaceTrack.FromJson reads a place
// file as it reads the pass: id, name, laps, closed, loopLength, bounds, gates, grid (and clips, which is source).

export const FORMAT = 1;
export const KINDS = ['pass', 'ground', 'circuit', 'city'];
export const MOODS = {
  time: ['sunset', 'night', 'morning'],
  season: ['blossom', 'autumn', 'winter'],
  weather: ['clear', 'mist', 'rain']
};
/** What stands at one edge of a stretch of road. */
export const EDGES = ['rail', 'wall', 'kerb', 'open'];
/** On which side of a stretch trees or lamps stand. */
export const SIDES = ['none', 'left', 'right', 'both'];
export const OBJECTS = ['cone', 'tyres', 'barrel', 'sign', 'lamp'];
export const ZONE_SIDES = ['left', 'right'];

export const SOURCE = ['format', 'id', 'name', 'kind', 'closed', 'laps', 'mood', 'points', 'start', 'ground', 'scenery', 'objects', 'zones', 'clips'];
export const GENERATED = ['loopLength', 'halfWidth', 'startS', 'bounds', 'gates', 'grid', 'centre'];

export const LIMITS = {
  name: 60,
  laps: [1, 99],
  points: 400,
  reach: 5000, // x and z, metres from the origin
  height: [-500, 2000],
  width: [3, 30],
  bank: [-15, 15], // degrees; positive leans the road to the right
  gateEvery: [50, 2000],
  slots: [1, 16],
  lane: [0.5, 10],
  objects: 2000,
  zones: 200,
  clips: 200,
  clipRadius: [1, 30]
};

export const DEFAULTS = {
  width: 6.2,
  start: { s: 30, gateEvery: 300, slots: 8 },
  scenery: { left: 'rail', right: 'rail', trees: 'both', lamps: 'none' },
  mood: { time: 'sunset', season: 'blossom', weather: 'clear' }
};

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/** A new, empty place of a kind: everything but the line. */
export function blank(kind = 'pass') {
  return {
    format: FORMAT,
    id: 100,
    name: 'New place',
    kind,
    closed: false,
    laps: kind === 'pass' ? 1 : 3,
    mood: { ...DEFAULTS.mood },
    points: [],
    start: { ...DEFAULTS.start },
    scenery: { ...DEFAULTS.scenery, ...(kind === 'ground' ? { left: 'open', right: 'open', trees: 'none' } : kind === 'circuit' ? { left: 'kerb', right: 'kerb', trees: 'none' } : {}) },
    objects: [],
    zones: [],
    clips: []
  };
}

/** The place without its generated part: what a person drew. */
export function strip(place) {
  const out = {};
  for (const k of SOURCE) if (k in place) out[k] = place[k];
  return out;
}

/**
 * What is wrong with a place, as a list of sentences ("points[3].width: a number from 3 to 30"); empty when it is
 * a place. Checks the source part strictly (an unknown field is an error) and the generated part, when there,
 * for the shape the server reads. It does not judge the road: that is geometry.mjs's check().
 */
export function validate(place) {
  const bad = [];
  if (!isObject(place)) return ['the file is not a place (it must be one object)'];
  const say = (path, what) => bad.push(path + ': ' + what);
  const number = (path, v, [lo, hi], whole = false) => {
    if (!isNumber(v) || v < lo || v > hi || (whole && !Number.isInteger(v))) say(path, `a ${whole ? 'whole ' : ''}number from ${lo} to ${hi}`);
  };
  const one = (path, v, list) => {
    if (!list.includes(v)) say(path, 'one of ' + list.join(', '));
  };
  const fields = (path, v, names) => {
    for (const k of Object.keys(v)) if (!names.includes(k)) say(path ? path + '.' + k : k, 'not a field of a place');
  };
  const list = (path, v, most, each) => {
    if (!Array.isArray(v)) return say(path, 'a list');
    if (v.length > most) say(path, 'at most ' + most);
    v.slice(0, most).forEach((item, i) => (isObject(item) ? each(`${path}[${i}]`, item) : say(`${path}[${i}]`, 'an object')));
  };
  const reach = [-LIMITS.reach, LIMITS.reach];
  const scenery = (path, v, whole) => {
    if (!isObject(v)) return say(path, 'an object');
    fields(path, v, ['left', 'right', 'trees', 'lamps']);
    for (const k of ['left', 'right']) if (whole || k in v) one(path + '.' + k, v[k], EDGES);
    for (const k of ['trees', 'lamps']) if (whole || k in v) one(path + '.' + k, v[k], SIDES);
  };

  fields('', place, [...SOURCE, ...GENERATED]);
  if (place.format !== FORMAT) say('format', 'must be ' + FORMAT);
  number('id', place.id, [0, 2147483647], true);
  if (typeof place.name !== 'string' || !place.name.trim() || place.name.length > LIMITS.name) say('name', `a text of 1 to ${LIMITS.name} letters`);
  one('kind', place.kind, KINDS);
  if (typeof place.closed !== 'boolean') say('closed', 'true (a loop) or false (A to B)');
  number('laps', place.laps, LIMITS.laps, true);

  if (!isObject(place.mood)) say('mood', 'an object');
  else {
    fields('mood', place.mood, Object.keys(MOODS));
    for (const k in MOODS) one('mood.' + k, place.mood[k], MOODS[k]);
  }

  list('points', place.points, LIMITS.points, (path, p) => {
    fields(path, p, ['x', 'z', 'y', 'width', 'bank', 'scenery']);
    number(path + '.x', p.x, reach);
    number(path + '.z', p.z, reach);
    number(path + '.y', p.y, LIMITS.height);
    number(path + '.width', p.width, LIMITS.width);
    number(path + '.bank', p.bank, LIMITS.bank);
    if ('scenery' in p) scenery(path + '.scenery', p.scenery, false);
  });
  if (Array.isArray(place.points)) {
    const least = place.closed ? 3 : 2;
    if (place.points.length < least) say('points', `at least ${least} for ${place.closed ? 'a loop' : 'a road from A to B'}`);
  }

  if (!isObject(place.start)) say('start', 'an object');
  else {
    fields('start', place.start, ['s', 'gateEvery', 'slots', 'lane']);
    number('start.s', place.start.s, [0, 100000]);
    if ('gateEvery' in place.start) number('start.gateEvery', place.start.gateEvery, LIMITS.gateEvery);
    if ('slots' in place.start) number('start.slots', place.start.slots, LIMITS.slots, true);
    if ('lane' in place.start) number('start.lane', place.start.lane, LIMITS.lane);
  }

  if ('ground' in place) {
    const g = place.ground;
    if (!isObject(g)) say('ground', 'an object');
    else {
      fields('ground', g, ['x0', 'z0', 'x1', 'z1']);
      for (const k of ['x0', 'z0', 'x1', 'z1']) number('ground.' + k, g[k], reach);
      if (isNumber(g.x0) && isNumber(g.x1) && isNumber(g.z0) && isNumber(g.z1) && !(g.x0 < g.x1 && g.z0 < g.z1)) say('ground', 'x0 below x1 and z0 below z1');
    }
  }

  scenery('scenery', place.scenery, true);

  list('objects', place.objects, LIMITS.objects, (path, o) => {
    fields(path, o, ['type', 'x', 'z', 'h']);
    one(path + '.type', o.type, OBJECTS);
    number(path + '.x', o.x, reach);
    number(path + '.z', o.z, reach);
    number(path + '.h', o.h, [-7, 7]);
  });
  list('zones', place.zones, LIMITS.zones, (path, zone) => {
    fields(path, zone, ['from', 'to', 'side']);
    number(path + '.from', zone.from, [0, 100000]);
    number(path + '.to', zone.to, [0, 100000]);
    one(path + '.side', zone.side, ZONE_SIDES);
  });
  list('clips', place.clips, LIMITS.clips, (path, c) => {
    fields(path, c, ['x', 'z', 'r']);
    number(path + '.x', c.x, reach);
    number(path + '.z', c.z, reach);
    if ('r' in c) number(path + '.r', c.r, LIMITS.clipRadius);
  });

  if (GENERATED.some((k) => k in place)) bad.push(...serverReads(place));
  return bad;
}

/**
 * What the server's reader (src/Drift/Race/RaceTrack.cs, FromJson) would miss in a compiled place: the same
 * fields, read the same way. Empty when the server can read the file.
 */
export function serverReads(place) {
  const bad = [];
  const pair = (v) => Array.isArray(v) && v.length >= 2 && isNumber(v[0]) && isNumber(v[1]);
  if (!Number.isInteger(place.id)) bad.push('id: a whole number');
  if (typeof place.name !== 'string') bad.push('name: a text');
  if (!Number.isInteger(place.laps)) bad.push('laps: a whole number');
  if (!isNumber(place.loopLength)) bad.push('loopLength: a number');
  if (!Array.isArray(place.bounds) || place.bounds.length < 3 || !place.bounds.every(pair)) bad.push('bounds: a list of [x, z] corners');
  if (!Array.isArray(place.gates) || !place.gates.length) bad.push('gates: a list with at least one gate');
  else place.gates.forEach((g, i) => (isObject(g) && pair(g.a) && pair(g.b) && pair(g.d)) || bad.push(`gates[${i}]: a, b and d as [x, z]`));
  if (!Array.isArray(place.grid) || !place.grid.length) bad.push('grid: a list with at least one slot');
  else place.grid.forEach((g, i) => (isObject(g) && isNumber(g.x) && isNumber(g.z) && isNumber(g.h)) || bad.push(`grid[${i}]: x, z and h as numbers`));
  if ('clips' in place && Array.isArray(place.clips)) place.clips.forEach((c, i) => (isObject(c) && isNumber(c.x) && isNumber(c.z) && (!('r' in c) || isNumber(c.r))) || bad.push(`clips[${i}]: x and z as numbers`));
  return bad;
}

/** The text a place is saved as: one point, object, gate and slot a line, so a changed road is a readable diff. */
export function text(place) {
  const line = (v) => JSON.stringify(v);
  const rows = (a, per) => {
    if (!a.length) return '[]';
    const out = [];
    for (let i = 0; i < a.length; i += per) out.push('    ' + a.slice(i, i + per).map(line).join(', '));
    return '[\n' + out.join(',\n') + '\n  ]';
  };
  const out = [];
  for (const k of [...SOURCE, ...GENERATED]) {
    if (!(k in place)) continue;
    const v = place[k];
    out.push(`  ${line(k)}: ` + (Array.isArray(v) && k !== 'bounds' ? rows(v, k === 'centre' ? 8 : 1) : line(v)));
  }
  return '{\n' + out.join(',\n') + '\n}\n';
}
