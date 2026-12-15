// Both offline modes use the place viewer and its ground, with their own
// starting grid, scoring and rematch. Load asynchronously before changing scenes.
import { frame, curvature, stream, lengthM } from '../view/world.js';
import { lampRow, setMood } from '../view/place/mood.js';
import { data } from '../data/resources.js';
import { build, moved } from '../sim/place/build.mjs';
import { raise } from '../view/place/scene.js';
import { siteOf } from './tracks.js';

export async function loadCourse(track) {
  if (!track || track === 'pass') return null;
  return moved(await data('data/places/' + track + '.json'), 3000, 3000);
}

export function openCourse(h, { track, time = 'sunset', weather = 'clear' }, place) {
  let base = { frame, curvature, stream, park: [h.line, 1.35] };
  let start = h.line, length = lengthM, finish, view;
  function dispose() {
    view?.dispose();
    setMood(null);
    lampRow(1);
  }
  try {
    if (place) {
      const mood = setMood({ ...place.mood, time, weather }, { kind: place.closed ? 'sea' : 'ranges' });
      const world = build(place, mood);
      view = raise(world, mood, h.repaint);
      lampRow(world.layout.kinds.some((side) => side.includes('rail')) ? 1 : 0);
      view.root.visible = true;
      base = siteOf(track, place, world, view);
      start = place.startS;
      if (!place.closed) finish = place.gates.at(-1).s;
      length = finish ? finish - start : world.layout.line.length;
    } else setMood({ time, weather });
    return { base: { ...base, open: true, apart: true }, start, length, finish, dispose,
      slot(i) {
        return place?.grid[i] ?? { s: start - 1.5 - Math.floor(i / 2) * 7, side: i % 2 ? -1.6 : 1.6 };
      }
    };
  } catch (error) {
    dispose();
    throw error;
  }
}
