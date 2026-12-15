// The delivered roadside models on the pass. Loaded beside the game; without them the pass keeps its simple plants.
import { dressRoadside } from '../view/roadside.js';

if (!globalThis.matchMedia?.('(pointer: coarse)').matches) dressRoadside().catch((e) => console.warn('roadside', e));
