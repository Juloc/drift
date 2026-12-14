// Two players at one screen (coop.js), the parts without a page: how the window is shared, what is missing for the mode, the swap that lets the
// second picture be drawn by the pass's own camera and HUD code, the laps of a player, and who won. Pure, tested in node (split.test.mjs).

// The smallest window: side by side each picture is at least 480 px wide, stacked each at least 480 px high.
export const SMALLEST = { wide: [960, 400], high: [480, 960] };

/**
 * How a window of w x h (CSS px) is shared by two pictures: side by side, or stacked when the window is taller than wide.
 * @returns {{stacked: boolean, views: number[][]}|null} each picture as [x, y, w, h] from the top left; null: the window is too small
 */
export function split(w, h) {
  if (!(w > 0 && h > 0)) return null;
  if (w >= h) {
    const half = Math.floor(w / 2);
    return w >= SMALLEST.wide[0] && h >= SMALLEST.wide[1] ? { stacked: false, views: [[0, 0, half, h], [half, 0, w - half, h]] } : null;
  }
  const half = Math.floor(h / 2);
  return w >= SMALLEST.high[0] && h >= SMALLEST.high[1] ? { stacked: true, views: [[0, 0, w, half], [0, half, w, h - half]] } : null;
}
/** The same, but never null: a window that has become too small is still shared (the mode is not left because a window was dragged). */
export function share(w, h) {
  const half = w >= h ? Math.floor(w / 2) : Math.floor(h / 2);
  return split(w, h) ?? (w >= h ? { stacked: false, views: [[0, 0, half, h], [half, 0, w - half, h]] } : { stacked: true, views: [[0, 0, w, half], [0, half, w, h - half]] });
}

/** What is missing for two players: null (nothing), 'screen' (the window is too small) or 'pad' (no controller: the second player needs one). */
export function missing(w, h, pads) {
  if (!split(w, h)) return 'screen';
  return pads >= 1 ? null : 'pad';
}

/** Is this device's screen big enough at all? A phone never shows the mode (two pictures cost about twice the drawing). */
export const bigEnough = (screenW, screenH) => !!(split(screenW, screenH) || split(screenH, screenW));

/** The scale of a HUD in a picture of w x h: the pass's own rule (its HUD is laid out for 1350 x 941). */
export const hudScale = (w, h) => Math.min(w / 1350, h / 941);

// What says who a car is, not where it is: these stay when two cars trade places.
export const WHO = ['i', 'car', 'lane', 'human', 'own', 'drive', 'onHit'];
/**
 * Two cars trade everything they are doing (place, speed, wheels, engine, controls) but not who they are. The pass's camera, HUD and map read the
 * one car `driver`; for the second picture the second player's car trades with it, the same code draws, and they trade back.
 */
export function trade(a, b, who = WHO) {
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (who.includes(key)) continue;
    const mine = a[key];
    a[key] = b[key]; // no delete: the cars keep their shape, the physics reads them 180 times a second
    b[key] = mine;
  }
}

/**
 * One step of a player's laps. now: { lap, lapTime }, s: the car's way along the road (it keeps growing), track: { length, start }.
 * @returns {{lap: number, lapTime: number, crossed: number}} crossed: the time of the lap just finished, else 0
 */
export function lapStep(now, s, dt, track) {
  const lapTime = now.lapTime + dt;
  if (s >= now.lap * track.length + track.start) return { lap: now.lap + 1, lapTime: 0, crossed: lapTime };
  return { lap: now.lap, lapTime, crossed: 0 };
}

/** How far a car is behind another along the road, in metres (never negative). */
export const behind = (ahead, back) => Math.max(0, ahead - back);

/** The place of a car among all: 1 is the front. */
export const placeOf = (s, others) => 1 + others.filter((o) => o > s).length;
