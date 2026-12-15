// Horizontal envelopes measured on both detail levels and the supplied models.
// The simple plants must also fit while the kit loads and on touch devices.
function candidates(list, section) {
  let tree = section, shrub = section * 5;
  return list.map((plant) => {
    const { kind, x, y, z, rotation, height, width, depth = width } = plant;
    const size = Math.max(width, depth);
    const model = (kind, scale) => ({ kind, x, y, z, rotation, scale });
    let radius, spot, priority;
    if (kind === 'cherry') {
      const narrow = tree++ % 2;
      spot = narrow ? model('sakura-b', height / 6.45) : model('sakura-a', height / 5.5);
      radius = height * (narrow ? 0.68 : 0.73);
      priority = 3;
    } else if (kind === 'pine') {
      spot = model('pine-a', height / 8.52);
      radius = height * 0.27;
      priority = 3;
    } else if (kind === 'rock') {
      radius = size * 1.18;
      priority = size > 1 ? 3 : 1;
    } else {
      const k = shrub++ % 12;
      if (k === 5 && width <= 1.21) spot = model('stone-lantern', 0.8);
      else if (k === 9) spot = model('rocks', 0.45);
      else if (k % 2 === 0) spot = model('bush-grass', Math.max(0.55, Math.min(1.1, width * 0.7)));
      radius = Math.max(1.27 * size, 0.62);
      priority = spot?.kind === 'stone-lantern' ? 2 : k === 9 ? 1 : 0;
    }
    return { plant, section, radius, priority, spot };
  });
}

// Decide once, in world space, including hairpins and the last-to-first seam.
// Assign models before thinning so a rejected shrub never changes the next lantern.
export function planRoadside(lists) {
  const all = lists.flatMap(candidates);
  all.sort((a, b) => b.priority - a.priority || b.radius - a.radius);
  const plans = lists.map(() => ({ trees: [], low: [], kept: new Set(), replaced: new Set() }));
  const grid = new Map();
  const cell = (x) => Math.floor(x / 8);
  for (const item of all) {
    const { plant, section, radius, spot, priority } = item;
    const { x, z } = plant, pad = radius + 0.12;
    const buckets = [];
    for (let i = cell(x - pad); i <= cell(x + pad); i++) {
      for (let j = cell(z - pad); j <= cell(z + pad); j++) {
        const key = i + ',' + j;
        if (!grid.has(key)) grid.set(key, []);
        buckets.push(grid.get(key));
      }
    }
    if (buckets.some((bin) => bin.some((b) =>
      (x - b.plant.x) ** 2 + (z - b.plant.z) ** 2 < (pad + b.radius) ** 2))) continue;
    for (const bin of buckets) bin.push(item);
    const plan = plans[section];
    plan.kept.add(plant.matrix);
    if (spot) {
      plan.replaced.add(plant.matrix);
      (priority === 3 ? plan.trees : plan.low).push(spot);
    }
  }
  return plans;
}
