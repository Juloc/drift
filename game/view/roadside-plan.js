// Which plant of the pass becomes which model of the roadside kit. Pure: the same list gives the same roadside.
const HIGH = { 'sakura-a': 5.5, 'sakura-b': 6.45, 'pine-a': 8.52 }; // the models' heights (m), from the kit's table

/** list: [{kind, x, y, z, rotation, height, width}] as the pass planted them -> { trees, low } for the kit's scatter(). */
export function spotsOf(list, section = 0) {
  const trees = [],
    low = [];
  let tree = section,
    shrub = section * 5;
  for (const { kind, x, y, z, rotation, height, width } of list) {
    const put = (to, name, scale) => to.push({ kind: name, x, y, z, rotation, scale });
    if (kind === 'cherry') {
      const name = tree++ % 2 ? 'sakura-b' : 'sakura-a';
      put(trees, name, height / HIGH[name]);
    } else if (kind === 'pine') put(trees, 'pine-a', height / HIGH['pine-a']);
    else if (kind === 'shrub') {
      const k = shrub++ % 12;
      if (k === 5) put(low, 'stone-lantern', 0.8);
      else if (k === 9) put(low, 'rocks', 0.45);
      else if (k % 2 === 0) put(low, 'bush-grass', Math.max(0.55, Math.min(1.1, width * 0.7)));
    }
  }
  return { trees, low };
}
