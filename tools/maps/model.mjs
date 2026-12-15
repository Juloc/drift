// The map builder's editing rules as plain functions (no page in here, so node tests them:
// tests/js/maps-editor.test.mjs): the view on the map, what a click hits, every change of a place, and the history
// for undo and redo. A change never touches the place it gets: it returns a new one.
import { at, locate } from '../../game/sim/maps/geometry.mjs';
import { DEFAULTS, LIMITS } from '../../game/sim/maps/place.mjs';

const { hypot, min, max, round, floor, PI } = Math;
const clamp = (v, a, b) => max(a, min(v, b));
/** Places on the map are kept to 10 cm. */
export const tidy = (v) => round(v * 10) / 10 + 0;
const copy = (place) => structuredClone(place);

// ---- The view: `x`, `z` is the place in the middle of the picture, `k` pixels per metre ----

export const ZOOM = [0.04, 80];
export const toScreen = (view, size, x, z) => [(x - view.x) * view.k + size.w / 2, (z - view.z) * view.k + size.h / 2];
export const toWorld = (view, size, sx, sy) => [(sx - size.w / 2) / view.k + view.x, (sy - size.h / 2) / view.k + view.z];

/** The view zoomed by `factor`, with the place under (sx, sy) staying where it is. */
export function zoomAt(view, size, sx, sy, factor) {
  const k = clamp(view.k * factor, ZOOM[0], ZOOM[1]),
    [wx, wz] = toWorld(view, size, sx, sy);
  return { k, x: wx - (sx - size.w / 2) / k, z: wz - (sy - size.h / 2) / k };
}

/** The view moved by a drag of (dx, dy) pixels. */
export const panBy = (view, dx, dy) => ({ ...view, x: view.x - dx / view.k, z: view.z - dy / view.k });

/** The view that shows a box [x0, z0, x1, z1] with `pad` pixels around it. */
export function fit(box, size, pad = 40) {
  const [x0, z0, x1, z1] = box,
    k = clamp(min((size.w - 2 * pad) / max(x1 - x0, 1), (size.h - 2 * pad) / max(z1 - z0, 1)), ZOOM[0], 8);
  return { k, x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
}

/** The box around everything a place has (its points, things and ground); a patch of 120 m when it is empty. */
export function extent(place) {
  let x0 = Infinity,
    z0 = Infinity,
    x1 = -Infinity,
    z1 = -Infinity;
  const take = (x, z) => {
    x0 = min(x0, x);
    x1 = max(x1, x);
    z0 = min(z0, z);
    z1 = max(z1, z);
  };
  for (const p of [...place.points, ...place.objects, ...place.clips]) take(p.x, p.z);
  if (place.ground) {
    take(place.ground.x0, place.ground.z0);
    take(place.ground.x1, place.ground.z1);
  }
  return x0 > x1 ? [-60, -60, 60, 60] : [x0 - 10, z0 - 10, x1 + 10, z1 + 10];
}

/** The distance between two lines of the metre grid, so they stand at least `gap` pixels apart. */
export function gridStep(k, gap = 36) {
  for (const step of [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000]) if (step * k >= gap) return step;
  return 5000;
}

// ---- What a click hits ----

/**
 * The thing under (sx, sy), within `reach` pixels: { kind: 'point' | 'object' | 'clip' | 'start' | 'zone', index },
 * the nearest of them, points first; or { kind: 'line', s, side } when only the road is there; or null.
 */
export function pick(place, line, view, size, sx, sy, reach = 10) {
  const [wx, wz] = toWorld(view, size, sx, sy),
    r = reach / view.k;
  let best = null;
  const offer = (kind, index, d, bonus = 0) => {
    if (d <= r && (!best || d - bonus < best.d)) best = { kind, index, d: d - bonus };
  };
  place.points.forEach((p, i) => offer('point', i, hypot(p.x - wx, p.z - wz), r));
  place.objects.forEach((o, i) => offer('object', i, hypot(o.x - wx, o.z - wz), r / 2));
  place.clips.forEach((c, i) => offer('clip', i, hypot(c.x - wx, c.z - wz), r / 2));
  if (best) return { kind: best.kind, index: best.index };
  if (!line) return null;
  const l = locate(line, wx, wz),
    half = at(line, l.s).width / 2;
  if (l.distance > half + r + 4) return null;
  const start = place.start.s,
    away = line.closed ? min(Math.abs(l.s - start), line.length - Math.abs(l.s - start)) : Math.abs(l.s - start);
  if (away <= max(r, 1.5) && l.distance <= half + r) return { kind: 'start', index: 0 };
  const zone = place.zones.findIndex((zone) => {
    const inside = zone.from <= zone.to ? l.s >= zone.from && l.s <= zone.to : l.s >= zone.from || l.s <= zone.to,
      out = zone.side === 'left' ? -l.side : l.side;
    return inside && out > half - min(r, 1) && out < half + 3 + r;
  });
  if (zone >= 0) return { kind: 'zone', index: zone };
  return l.distance <= half + r ? { kind: 'line', s: l.s, side: l.side, piece: l.piece } : null;
}

// ---- Changes ----

const fresh = (x, z, like) => ({ x: tidy(x), z: tidy(z), y: like ? tidy(like.y) : 0, width: like ? tidy(like.width) : DEFAULTS.width, bank: like ? like.bank : 0 });

/** A new point after point `after` (at the end without one). It takes height, width and bank from its neighbour. */
export function addPoint(place, x, z, after = place.points.length - 1) {
  const next = copy(place),
    index = clamp(after + 1, 0, next.points.length);
  if (next.points.length >= LIMITS.points) return { place, index: -1 };
  next.points.splice(index, 0, fresh(x, z, next.points[index - 1] ?? next.points[index]));
  return { place: next, index };
}

/** A new point on the road at way `s`: between the two points of that stretch, with the road's own height, width and bank there. */
export function insertOnLine(place, line, s) {
  const c = at(line, s),
    next = copy(place);
  if (next.points.length >= LIMITS.points) return { place, index: -1 };
  let piece = line.knots.length - 1;
  while (piece > 0 && line.knots[piece] > c.s) piece--;
  const p = fresh(c.x, c.z, { y: c.y, width: c.width, bank: round(c.bank * 2) / 2 });
  if (next.points[piece].scenery) p.scenery = { ...next.points[piece].scenery };
  next.points.splice(piece + 1, 0, p);
  return { place: next, index: piece + 1 };
}

const limits = { y: LIMITS.height, width: LIMITS.width, bank: LIMITS.bank };

/** Point `i` with other values (x, z, y, width, bank, scenery), each kept inside its limits. `scenery: null` clears it. */
export function setPoint(place, i, patch) {
  const next = copy(place),
    p = next.points[i];
  for (const k in patch) {
    if (k === 'x' || k === 'z') p[k] = tidy(clamp(patch[k], -LIMITS.reach, LIMITS.reach));
    else if (k in limits) p[k] = tidy(clamp(patch[k], ...limits[k]));
    else if (k === 'scenery') {
      const s = { ...(p.scenery || {}), ...(patch.scenery || {}) };
      for (const key in s) if (s[key] == null) delete s[key];
      if (patch.scenery && Object.keys(s).length) p.scenery = s;
      else delete p.scenery;
    }
  }
  return next;
}

/** The place without point `i`. A loop that is left with two points is a road from A to B again. */
export function deletePoint(place, i) {
  const next = copy(place);
  next.points.splice(i, 1);
  if (next.points.length < 3) next.closed = false;
  return next;
}

/** A loop or a road from A to B. A loop needs three points. */
export function setClosed(place, closed) {
  const next = copy(place);
  next.closed = closed && next.points.length >= 3;
  return next;
}

// A stretch's scenery seen from the other direction: left is right.
function mirrored(hints) {
  const flip = { left: 'right', right: 'left' },
    out = {};
  if (hints.left) out.right = hints.left;
  if (hints.right) out.left = hints.right;
  for (const k of ['trees', 'lamps']) if (hints[k]) out[k] = flip[hints[k]] ?? hints[k];
  return out;
}

/**
 * The same road driven the other way round. A stretch's scenery belongs to its first point, which after the turn
 * is the one that was its second; left and right change places, the banking too. The zones are measured along the
 * line and are dropped.
 */
export function reverse(place) {
  const next = copy(place),
    n = next.points.length,
    hints = next.points.map((p) => p.scenery);
  next.points.reverse();
  next.points.forEach((p, i) => {
    const from = i < n - 1 ? hints[n - 2 - i] : next.closed ? hints[n - 1] : undefined;
    delete p.scenery;
    if (from) p.scenery = mirrored(from);
    p.bank = -p.bank + 0;
  });
  next.scenery = { ...next.scenery, ...mirrored(next.scenery) };
  next.zones = [];
  return next;
}

const turn = (h) => ((h % (2 * PI)) + 2 * PI) % (2 * PI);

export function addObject(place, type, x, z, h = 0) {
  const next = copy(place);
  if (next.objects.length >= LIMITS.objects) return { place, index: -1 };
  next.objects.push({ type, x: tidy(x), z: tidy(z), h: round(turn(h) * 100) / 100 });
  return { place: next, index: next.objects.length - 1 };
}

export function addClip(place, x, z, r = 9) {
  const next = copy(place);
  if (next.clips.length >= LIMITS.clips) return { place, index: -1 };
  next.clips.push({ x: tidy(x), z: tidy(z), r });
  return { place: next, index: next.clips.length - 1 };
}

/** A drift zone of `length` metres around way `s`, on the side `side` (metres to the right of the line) lies on. */
export function addZone(place, line, s, side, length = 30) {
  const next = copy(place);
  if (next.zones.length >= LIMITS.zones) return { place, index: -1 };
  const wrap = (v) => (line.closed ? ((v % line.length) + line.length) % line.length : clamp(v, 0, line.length));
  next.zones.push({ from: round(wrap(s - length / 2)), to: round(wrap(s + length / 2)), side: side < 0 ? 'left' : 'right' });
  return { place: next, index: next.zones.length - 1 };
}

/** One thing of a list (`objects`, `zones`, `clips`) with other values. */
export function setItem(place, list, i, patch) {
  const next = copy(place),
    item = next[list][i];
  for (const k in patch) {
    if (k === 'x' || k === 'z') item[k] = tidy(clamp(patch[k], -LIMITS.reach, LIMITS.reach));
    else if (k === 'h') item.h = round(turn(patch.h) * 100) / 100;
    else if (k === 'r') item.r = clamp(round(patch.r), ...LIMITS.clipRadius);
    else if (k === 'from' || k === 'to') item[k] = max(0, round(patch[k]));
    else item[k] = patch[k];
  }
  return next;
}

export function deleteItem(place, list, i) {
  const next = copy(place);
  next[list].splice(i, 1);
  return next;
}

/** The start line and what hangs on it: `s`, `gateEvery`, `slots`. */
export function setStart(place, patch) {
  const next = copy(place);
  for (const k in patch) {
    if (k === 's') next.start.s = max(0, round(patch.s));
    else if (k === 'gateEvery') next.start.gateEvery = clamp(round(patch.gateEvery / 10) * 10, ...LIMITS.gateEvery);
    else if (k === 'slots') next.start.slots = clamp(round(patch.slots), ...LIMITS.slots);
  }
  return next;
}

/** A ground's own rectangle: the box around the line and the things, `margin` metres wider. Null takes it away. */
export function fitGround(place, margin = 20) {
  const next = copy(place);
  if (margin == null || !next.points.length) {
    delete next.ground;
    return next;
  }
  const [x0, z0, x1, z1] = extent({ ...next, ground: undefined });
  next.ground = { x0: floor(x0 - margin + 10), z0: floor(z0 - margin + 10), x1: -floor(-(x1 + margin - 10)), z1: -floor(-(z1 + margin - 10)) };
  return next;
}

/** The thing a choice names, or null when it is gone (after an undo, say). */
export function chosen(place, choice) {
  if (!choice) return null;
  if (choice.kind === 'start') return place.start;
  const list = { point: 'points', object: 'objects', zone: 'zones', clip: 'clips' }[choice.kind];
  return (list && place[list][choice.index]) || null;
}

// ---- Undo and redo ----

/** The steps back and forward: `commit(before)` after a change, `undo(now)` and `redo(now)` give the place to show, or null. */
export function history(most = 200) {
  const past = [],
    future = [];
  return {
    commit(before) {
      past.push(before);
      if (past.length > most) past.shift();
      future.length = 0;
    },
    undo(now) {
      if (!past.length) return null;
      future.push(now);
      return past.pop();
    },
    redo(now) {
      if (!future.length) return null;
      past.push(now);
      return future.pop();
    },
    clear() {
      past.length = future.length = 0;
    },
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    }
  };
}
