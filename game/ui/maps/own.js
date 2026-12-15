// The player's own place on this device: the builder keeps it here, the game reads it from here (app/tracks.js).
// What lies in the storage is never trusted: every way in and out goes through drivable(), the format and the road checks.
import { strip, text, validate } from '../../sim/maps/place.mjs';
import { check, compile, passes, sample } from '../../sim/maps/geometry.mjs';

const KEY = 'drift.own-place';
/** The name ?place= knows it by; no file of data/places/ may be called so. */
export const OWN = 'own';
/** Metres: a longer road is too much to build in the browser at once (the pass has 2449 m). */
export const LONGEST = 12000;

/** { place } ready to drive, its generated part made afresh, or { wrong } with the first reason in English. */
export function drivable(data) {
  const format = validate(data);
  if (format.length) return { wrong: format[0] };
  const place = strip(data),
    line = sample(place.points, place.closed),
    issues = check(place, line);
  if (!passes(issues)) return { wrong: issues.find((i) => i.level === 'error').text };
  if (line.length > LONGEST) return { wrong: `The road is longer than ${LONGEST / 1000} km.` };
  return { place: compile(place) };
}

/** Keeps a place for the game; the answer is drivable()'s, or { wrong } when the device does not keep it. */
export function keepOwn(data, storage = localStorage) {
  const made = drivable(data);
  if (made.wrong) return made;
  try {
    storage.setItem(KEY, text(made.place));
  } catch {
    return { wrong: 'This device does not keep the place (private window or full storage).' };
  }
  return made;
}

/** What the device holds, checked again: { place } to drive, { wrong } when what lies there is broken, { none } when there is nothing. */
export function readOwn(storage) {
  let raw, data;
  try {
    raw = (storage ?? localStorage).getItem(KEY);
  } catch {
    return { none: true };
  }
  if (raw == null) return { none: true };
  try {
    data = JSON.parse(raw);
  } catch {
    return { wrong: 'The place on this device is not readable.' };
  }
  try {
    return drivable(data);
  } catch {
    return { wrong: 'The place on this device is broken.' };
  }
}

/** The kept place, checked again, or null. */
export const ownPlace = (storage) => readOwn(storage).place ?? null;

/** The part of a page's query both pages hand on: the language and the door a guest came through. */
export function handOn(search, more = {}) {
  const from = new URLSearchParams(search),
    to = new URLSearchParams();
  for (const key of ['lang', 'from']) if (from.has(key)) to.set(key, from.get(key));
  for (const [key, value] of Object.entries(more)) to.set(key, value);
  return to.size ? '?' + to : '';
}
