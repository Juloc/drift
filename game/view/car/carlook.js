// How a car's materials are treated when it is loaded: which material is paint, glass, a lamp, a rim or
// a tyre, and the figures each kind gets. Plain data and plain functions, no three.js (carshine.js and
// fleet.js apply them). The model files themselves are never changed: every decision is taken from what
// the file says about a material (its name, colour, gloss, where its faces are) at load time.

// The paint of each car, as a finish of the owner's paint module (materials/drift-materials.js): 'pearl' for the
// plain colours (a deep colour under a clear coat, a little lighter at the edges), 'metallic' with metal flake.
export const paints = {
  'ae-black': 'pearl',
  s13: 'pearl',
  r34: 'metallic',
  rx7: 'pearl',
  mx5: 'pearl',
  '180sx': 'metallic',
  p930: 'metallic',
  sileighty: 'metallic',
  onevia: 'metallic',
  e30: 'pearl',
  nsx: 'pearl',
  '300zx': 'pearl'
};

// The figures of a kind of material. `env` is how strongly it mirrors the surroundings (times the level of the
// place, see carshine.js); `depth` darkens a paint's own colour so that the evening light does not burn it out.
// `amount` is the module's own (flake, pearl); `edge` is how far a pearl's edge colour leaves the paint's own colour
// towards white. `far` is the cheaper stand-in for the cars one does not drive (no second gloss layer).
export const recipes = {
  pearl: { amount: 0.4, edge: 0.25, depth: 0.6, env: 1, far: { metalness: 0.1, roughness: 0.22 } },
  metallic: { amount: 0.85, depth: 0.95, env: 1, far: { metalness: 0.62, roughness: 0.27 } },
  glass: { tint: [0.006, 0.008, 0.012], opacity: [0.78, 0.9], roughness: 0.02, env: 1.3 },
  lens: { opacity: [0.3, 0.6], roughness: 0.04, env: 1.8 },
  chrome: { metalness: 1, roughness: [0.03, 0.16], env: 1.15 },
  mirror: { metalness: 1, roughness: [0, 0.04], env: 1.2 },
  rim: { metalness: 1, roughness: [0.2, 0.36], env: 1.1 },
  metal: { roughness: [0.25, 0.7], env: 1 },
  disc: { metalness: 1, roughness: [0.38, 0.6], env: 0.9 },
  caliper: { metalness: 0.2, roughness: [0.35, 0.5], env: 0.8 },
  tyre: { metalness: 0, roughness: [0.78, 0.9], env: 0.55, sidewall: 0.56 },
  rubber: { metalness: 0, roughness: [0.7, 0.9], env: 0.5 },
  gloss: { roughness: [0.04, 0.12], env: 1.3 },
  trim: { roughness: [0.42, 1], env: 0.6 },
  plate: { roughness: [0.45, 0.8], env: 0.6 }
};

// The lamps. `colour` is what glows where the lamp has no picture of its own; `idle` and `lit` are the glow of a
// lamp nothing drives (the head lamps at dusk, the markers). The tail lamps are driven by the game: it sets
// their glow to `level(brake, hand)` in every frame, so their colour is set for that scale.
export const lamps = {
  rear: { colour: [1, 0.07, 0.035], lens: [0.5, 0.012, 0.01], opacity: [0.7, 0.88], roughness: 0.05, env: 1.7 },
  front: { colour: [1, 0.86, 0.66], lens: [0.03, 0.03, 0.032], opacity: [0.2, 0.34], roughness: 0.03, env: 2, idle: 0.2, picture: 0.55, inner: 0.9, day: 0.12 },
  marker: { idle: 0.7 }
};
/**
 * The glow of a part of a head lamp: 'inner' (what sits behind the lens), 'picture' (a lens with a picture of its
 * own) or 'idle' (a plain lens). In full only with the lights on; by day a faint share of it, so that the lamp
 * reads as glass and metal and not as a white blob.
 */
export const headGlow = (part, on = false) => lamps.front[part] * (on ? 1 : lamps.front.day);
/**
 * Whether the cars drive with their head lamps on: at night, in rain and under an overcast sky. `mood` is what
 * place/mood.js shows (`time`, and `rain` above 0 or `weather: 'rain'`); none: off.
 */
export const lightsOn = (mood) => !!mood && (mood.time === 'night' || mood.time === 'overcast' || mood.rain > 0 || mood.weather === 'rain');
// The glow of a tail lamp, as race.js sets it: tail lights on, brighter with the foot brake, and with the hand brake.
export const level = (brake = 0, hand = 0) => 0.33 + brake * 0.9 + hand * 0.43;

// The car that comes packed (motors.js) has no names: its materials are numbers.
export const packed = {
  'ae-black': { paint: [2, 18], glass: [19], lamp_rear: [13, 14], lamp_front: [1], lamp_front_inner: [0], decal: [9, 10], dull: [24], rotor: 23 }
};

// What the names do not tell, per car.
//   atlas:  one picture holds all the lamps of the car; its faces behind the rear axle are the tail lamps
//   panes:  the windows share an opaque black with the trim; its faces above this height (m) are the windows
export const special = {
  rx7: { panes: { name: 'Material.003', above: 0.84, inside: 1.72 } },
  mx5: { atlas: 'Material.012' },
  '300zx': { atlas: 'Material.011' }
};

const names = [
  [/^paint__|^body_paint/, 'paint'],
  [/^glass__/, 'glass'],
  [/^(lamp|light)_front/, 'lamp_front'],
  [/^(lamp|light)_rear/, 'lamp_rear'],
  [/^headlight_brake/, 'lamp_rear_inner'],
  [/^blinker_glass/, 'lens'],
  [/tire|tyre/, 'tyre'],
  [/brake_disc1|caliper/, 'caliper'],
  [/brake_disc/, 'disc'],
  [/wheel_rims/, 'rim'],
  [/mirror/, 'mirror'],
  [/chrome/, 'chrome'],
  [/rubber/, 'rubber'],
  [/number|plate/, 'plate'],
  [/pianoblack|win_frame/, 'gloss'],
  [/plastic|focus|interior|int\./, 'trim']
];
const amber = ([r, g, b]) => r > 0.4 && g > 0.08 && g < r * 0.75 && b < 0.08;

/**
 * The kind of one material of a whole model.
 * m: { name, color [r,g,b] (linear), metalness, roughness, opacity, transparent, transmission, map, emissive,
 *      wheel (it hangs on a wheel), box [[x,y,z] least, [x,y,z] most] in the car's frame (nose towards -z, ground at 0) }
 * base: the wheelbase. Returns one of the keys of `recipes`, or 'paint', 'lamp_front', 'lamp_rear',
 * 'lamp_front_inner', 'lamp_rear_inner', 'lamp_atlas', 'panes', 'marker'.
 */
export function kind(key, m, base = 2.5) {
  const more = special[key] || {};
  if (m.name === more.atlas) return 'lamp_atlas';
  if (m.name === more.panes?.name) return 'panes';
  for (const [pattern, role] of names) if (pattern.test(m.name)) return m.wheel && role === 'chrome' ? 'rim' : m.wheel && role === 'rubber' ? 'tyre' : role;
  const [least, most] = m.box || [[0, 0, 0], [0, 0, 0]],
    tail = least[2] > base / 2 + 0.2,
    nose = most[2] < -base / 2 - 0.2,
    dark = Math.max(...m.color) < 0.08;
  if (m.wheel) {
    if (least[1] < 0.035) return 'tyre';
    if (m.metalness >= 0.5) return dark && m.roughness > 0.8 ? 'disc' : 'rim';
    return 'trim';
  }
  if (m.emissive) return tail ? 'lamp_rear_inner' : nose ? 'lamp_front_inner' : 'marker';
  if (m.transparent || m.transmission) return amber(m.color) ? 'lens' : tail ? 'lamp_rear' : nose ? 'lamp_front' : 'lens';
  if (m.metalness >= 0.5) return m.roughness <= 0.5 && !dark ? 'chrome' : 'metal';
  if (dark && m.roughness <= 0.05) return 'gloss';
  return 'trim';
}

/** The kinds of all materials of a car, in the file's order. A car whose file marks no head lamp gets its clear or amber lens at the nose as one. */
export function kinds(key, materials, base) {
  const list = materials.map((m) => kind(key, m, base));
  if (!list.some((k) => k === 'lamp_front' || k === 'lamp_atlas')) {
    const nose = (m) => m.box && m.box[1][2] < -base / 2 - 0.2;
    let i = list.findIndex((k, n) => k === 'lens' && nose(materials[n]));
    if (i < 0) i = list.findIndex((k, n) => k === 'lens' && materials[n].box && materials[n].box[0][2] < -base / 2 - 0.2);
    if (i >= 0) list[i] = 'lamp_front';
  }
  // Bright metal that lies wholly behind a lamp's lens is its reflector: it is lit with the lamp.
  for (const end of ['lamp_front', 'lamp_rear']) {
    const lenses = materials.filter((m, n) => list[n] === end && m.box);
    list.forEach((k, n) => {
      const m = materials[n];
      if ((k !== 'chrome' && k !== 'mirror') || m.wheel || !m.box) return;
      const within = (l) => [0, 1, 2].every((a) => m.box[0][a] > l.box[0][a] - 0.12 && m.box[1][a] < l.box[1][a] + 0.12);
      if (lenses.some(within)) list[n] = end + '_inner';
    });
  }
  return list;
}

/** The kinds of a packed car's numbered materials (motors.js). */
export function packedKind(key, index) {
  for (const [role, list] of Object.entries(packed[key])) if (Array.isArray(list) && list.includes(index)) return role;
  return 'trim';
}

/** What a car has, for the checks: every car needs paint, glass and a lamp at each end. */
export function summary(list) {
  const has = (...roles) => list.some((k) => roles.includes(k));
  return { paint: has('paint'), glass: has('glass', 'panes'), front: has('lamp_front', 'lamp_atlas'), rear: has('lamp_rear', 'lamp_atlas') };
}

const clamp = (x, [a, b]) => Math.min(b, Math.max(a, x));
/** The figures a material of this kind gets, from the file's own: its gloss is kept within the kind's range. */
export function figures(role, m) {
  const r = recipes[role];
  if (!r) return null;
  const out = { env: r.env };
  if (Array.isArray(r.roughness)) out.roughness = clamp(m.roughness ?? 0.5, r.roughness);
  else if (r.roughness !== undefined) out.roughness = r.roughness;
  if (r.metalness !== undefined) out.metalness = r.metalness;
  if (r.opacity) out.opacity = clamp(m.opacity ?? 1, r.opacity);
  return out;
}

/** A paint's own colour as it is given to the material: darker by the recipe's depth, and a near-white kept below white. */
export function paintColour(which, [r, g, b]) {
  const d = recipes[which].depth,
    limit = Math.min(1, 0.8 / Math.max(r, g, b, 1e-6));
  return [r * d * limit, g * d * limit, b * d * limit];
}
/**
 * How a paint of this colour (linear) shines: `env` is how strongly it mirrors the surroundings, `amount` the
 * module's flake or pearl. A dark paint (luminance below 0.08) gets less of both, down to 30 % for pure black:
 * what it mirrors is all one sees of it, and a bright ceiling in full would turn black into silver.
 */
export function paintShine(which, [r, g, b]) {
  const p = recipes[which],
    dark = Math.min(1, Math.max(0, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 0.08)),
    share = 0.3 + 0.7 * dark;
  return { env: p.env * share, amount: p.amount * share };
}
/** The colour a pearl paint turns to at its edges: its own colour, a little towards a warm white (no colour flip). */
export function edgeColour(which, colour) {
  const e = recipes[which].edge ?? 0;
  return paintColour(which, colour).map((x, i) => x + ([1, 0.92, 0.82][i] - x) * e);
}
/** The finishes of the paint module the tuning parts may ask for (carshine.js `finish`). */
export const finishes = ['pearl', 'metallic', 'carbon', 'brushed', 'titanium'];
