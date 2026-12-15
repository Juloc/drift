// The performance class of a car as it stands, D to S, from the same figures the workshop shows (build.js summary): power per tonne and grip.
import { classes, scale } from '../data/classes.js';

export const index = ({ ratio, grip }) => (ratio * scale.perTonne * grip) / scale.grip;

/** The class of a summary(): the last one that starts at or below its index. */
export function classOf(figures) {
  const value = index(figures);
  let id = classes[0].id;
  for (const c of classes) if (value >= c.from) id = c.id;
  return id;
}
