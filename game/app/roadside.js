import { feature } from './registry.js';
import { dressRoadside } from '../view/roadside.js';

// attach runs after the pass exists, even when cached trees load before the cars.
feature('roadside', {
  attach(game) {
    if (globalThis.matchMedia?.('(pointer: coarse)').matches) return;
    dressRoadside().then(() => game.repaint()).catch((e) => console.warn('roadside', e));
  }
});
