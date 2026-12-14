// The mood of a place as numbers: time of day, season and weather give the sky, the light, the fog, how wet the
// road looks and how much grip is left. Pure: no page and no three.js, so it is tested in node. mood.js turns the
// numbers into the picture, on a built place and on the pass, the meeting place and the practice ground alike.
//
// `sunset` with `clear` weather and the `blossom` season is the pass as it always was: plan() then says
// `plain: true` and mood.js touches nothing.

export const TIMES = ['sunset', 'night', 'day', 'morning', 'overcast'];
export const WEATHERS = ['clear', 'fog', 'rain'];
export const SEASONS = ['blossom', 'autumn', 'winter'];
// A place file says `mist`; the page's link may say either.
const ALIAS = { mist: 'fog' };

/** How much grip is left on a wet road: the one number rain changes in the physics (dynamics.js, setGrip). */
export const RAIN_GRIP = 0.82;

// Colours are 0xRRGGBB as seen on the screen. `sun`: the colour and strength of the one light that throws shadows
// (the moon at night), `lift` how high it stands (the pass's own sun is 0.064), `sky` and `ground` the light from
// above and below, `fill` the soft light from the side, `top` and `low` the sky's colours, `fog` its colour and
// density (the pass has 0.011), `glare` the low sun's shine on the road, `lamps` whether headlights are on,
// `smoke` how bright tyre smoke is (1 when left out), `hill` and `far` the colours of the mountain ranges at the
// horizon (their dark sides, and their haze and the lake), `dim` how bright the painted sky is shown (1 when left out).
const TIME = {
  sunset: { top: 0x5e519b, low: 0xe9a3b4, fog: 0xe38da3, density: 0.011, sky: 0xffdeee, ground: 0xc389c1, hemi: 1.96, sun: 0xffab5d, power: 2.95, lift: 0.064, fill: 0xff9fae, side: 0.72, glare: [0.342, 0.125, 0.043], lamps: 0, stars: 0, disc: 0, hill: 0x6a4a78, far: 0xe9a3b4 },
  night: { top: 0x05081c, low: 0x1a2148, fog: 0x10152f, density: 0.0085, sky: 0x7f93e0, ground: 0x2a2850, hemi: 0.7, sun: 0xa9bcff, power: 0.75, lift: 0.34, fill: 0x4a5c9a, side: 0.2, glare: [0.03, 0.04, 0.07], lamps: 1, stars: 1, disc: 0.6, smoke: 0.3, hill: 0x070b22, far: 0x27336a, dim: 0.62 },
  day: { top: 0x3a86dc, low: 0xcfe6f7, fog: 0xcfe2f2, density: 0.0065, sky: 0xffffff, ground: 0xa9b6a4, hemi: 2.0, sun: 0xfff3dc, power: 3.1, lift: 0.4, fill: 0xbfd8ff, side: 0.5, glare: [0.1, 0.1, 0.09], lamps: 0, stars: 0, disc: 1, hill: 0x4b6a86, far: 0xc3dcee },
  morning: { top: 0x6f9fde, low: 0xffe0c2, fog: 0xf0d8cc, density: 0.0085, sky: 0xfff1e6, ground: 0xb3a6bb, hemi: 1.9, sun: 0xffd6a2, power: 2.7, lift: 0.26, fill: 0xd6c6ff, side: 0.55, glare: [0.26, 0.17, 0.08], lamps: 0, stars: 0, disc: 1, hill: 0x6f6893, far: 0xf6dcc6 },
  overcast: { top: 0x8a93a2, low: 0xbcc2ca, fog: 0xb6bcc6, density: 0.0095, sky: 0xe8ecf2, ground: 0x8d9098, hemi: 2.25, sun: 0xdde2ea, power: 0.7, lift: 0.7, fill: 0xc8ccd6, side: 0.35, glare: [0.05, 0.05, 0.05], lamps: 0, stars: 0, disc: 0, hill: 0x4d5464, far: 0xb3b9c3 }
};

// What a season does to a built place: the trees it plants (`trees`: cherry to pine, 1 is all cherry), the tint
// laid over their leaves and a light of their own (snow cannot be made by tinting), the grass, and snow on the
// ground (0 to 1).
const SEASON = {
  blossom: { cherry: 0.45, leaf: 0xffffff, glow: 0x000000, grass: 0x8dbd4a, grassDark: 0x507360, snow: 0 },
  autumn: { cherry: 0.6, leaf: 0xffa24a, glow: 0x1c0800, grass: 0xa9a04a, grassDark: 0x6b5f3e, snow: 0 },
  winter: { cherry: 0.3, leaf: 0x8f98a8, glow: 0x555c66, grass: 0xe9eef5, grassDark: 0xb9c3d3, snow: 1 }
};

const bytes = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const hex = ([r, g, b]) => (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b);
/** Two colours mixed, t of the second. */
export const blend = (a, b, t) => hex(bytes(a).map((v, i) => v + (bytes(b)[i] - v) * t));
/** A colour as three numbers from 0 to 1, as a shader that writes the screen's colours takes them. */
export const rgb = (c) => bytes(c).map((v) => v / 255);

/** What was asked for, as a mood this module knows: unknown or missing words become the pass's own. */
export function tidy(mood = {}) {
  const word = (v, list) => {
    v = ALIAS[v] || v;
    return list.includes(v) ? v : list[0];
  };
  return { time: word(mood.time, TIMES), season: word(mood.season, SEASONS), weather: word(mood.weather, WEATHERS) };
}

/** The numbers of a mood (see TIME and SEASON for the names), with `grip`, `wet`, `rain` and `plain`. */
export function plan(mood) {
  const m = tidy(mood),
    t = { ...TIME[m.time] },
    s = SEASON[m.season],
    grey = m.time === 'night' ? 0x1a1e30 : 0x9aa0ac;
  let wet = 0,
    rain = 0,
    grip = 1,
    veil = 0, // how much of the pass's painted sunset sky is covered when the time itself keeps it
    // The painted sky of the mood (game/assets/sky/sky-<image>.png), null for the pass's own sunset; `shade` darkens
    // it (rain at night) and `haze` lays the fog's colour over it.
    image = { night: 'night', day: 'day', morning: 'day', overcast: 'overcast' }[m.time] || null,
    shade = t.dim ?? 1,
    haze = 0;
  if (m.weather === 'fog') {
    t.density = Math.max(t.density * 2, 0.02);
    t.fog = blend(t.fog, grey, 0.35);
    t.top = blend(t.top, t.fog, 0.6);
    t.low = t.fog;
    t.power *= 0.6;
    t.glare = t.glare.map((v) => v * 0.3);
    t.disc = 0;
    t.stars *= 0.2;
    t.hill = blend(t.hill, t.fog, 0.7);
    t.far = t.fog;
    veil = 0.8;
    haze = 0.65;
  }
  if (m.weather === 'rain') {
    t.density = Math.max(t.density * 1.2, 0.012);
    t.fog = blend(t.fog, m.time === 'night' ? grey : 0x8f96a6, 0.75);
    t.top = blend(t.top, grey, 0.6);
    t.low = blend(t.low, grey, 0.55);
    t.power *= 0.35;
    t.hemi *= 0.8;
    t.sun = blend(t.sun, 0xb9c4dc, 0.7);
    t.sky = blend(t.sky, 0xc4cee6, 0.7);
    t.ground = blend(t.ground, 0x6f7488, 0.6);
    t.fill = blend(t.fill, 0x8f9ab8, 0.7);
    t.glare = t.glare.map((v) => v * 0.15);
    if (m.time === 'sunset') t.lift = 0.5; // no low sun under rain clouds
    t.disc = 0;
    t.stars = 0;
    t.hill = blend(t.hill, m.time === 'night' ? 0x0a0d1c : 0x474c5c, 0.7);
    t.far = blend(t.far, t.fog, 0.8);
    wet = 1;
    rain = 1;
    grip = RAIN_GRIP;
    veil = 0.62;
    image = 'rain';
    shade = m.time === 'night' ? 0.3 : m.time === 'sunset' ? 0.9 : 1;
  }
  if (s.snow) {
    t.ground = blend(t.ground, 0xdfe6f2, 0.5);
    t.fog = blend(t.fog, 0xe6ecf5, 0.25);
  }
  return {
    ...m,
    ...t,
    wet,
    rain,
    grip,
    veil,
    image,
    shade,
    haze,
    season: m.season,
    leaf: s.leaf,
    leafGlow: s.glow,
    smoke: t.smoke ?? (rain ? 0.85 : 1),
    cherry: s.cherry,
    grass: s.grass,
    grassDark: s.grassDark,
    snow: s.snow,
    plain: m.time === 'sunset' && m.weather === 'clear'
  };
}
