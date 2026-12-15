import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cars } from '../../sim/cars.js';
import { kinds, packed, packedKind, summary, figures, recipes, lamps, level, paints, paintColour, edgeColour, finishes, special, paintShine, headGlow, lightsOn } from './carlook.js';
import { createDriftMaterial, driftFinishes } from '../../kit/materials/drift-materials.js';

// What a model file says about its materials, as fleet.js hands it to carlook.js: read from the file's own
// description (no three.js), each material with the box of its faces in the car's frame (nose towards -z).
function read(file) {
  const bytes = readFileSync(fileURLToPath(new URL('../../' + file, import.meta.url))),
    json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString('utf8'));
  const times = (a, b) => Array.from({ length: 16 }, (_, n) => [0, 1, 2, 3].reduce((sum, k) => sum + a[(n >> 2) * 4 + k] * b[k * 4 + (n & 3)], 0));
  const local = (node) => {
    if (node.matrix) return Array.from({ length: 16 }, (_, n) => node.matrix[(n & 3) * 4 + (n >> 2)]);
    const [x, y, z, w] = node.rotation || [0, 0, 0, 1],
      s = node.scale || [1, 1, 1],
      t = node.translation || [0, 0, 0];
    const r = [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
    return [r[0] * s[0], r[1] * s[1], r[2] * s[2], t[0], r[3] * s[0], r[4] * s[1], r[5] * s[2], t[1], r[6] * s[0], r[7] * s[1], r[8] * s[2], t[2], 0, 0, 0, 1];
  };
  const hubs = {},
    found = json.materials.map((m) => ({ m, on: 0, off: 0, used: false, least: [9, 9, 9], most: [-9, -9, -9] }));
  const walk = (index, parent, wheel) => {
    const node = json.nodes[index],
      m = times(parent, local(node));
    if (/^wheel_/.test(node.name || '')) wheel = true;
    if (/^wheel_(fl|fr|rl|rr)$/.test(node.name || '')) hubs[node.name.slice(6)] = [m[3], m[7], m[11]];
    for (const p of node.mesh === undefined ? [] : json.meshes[node.mesh].primitives) {
      const entry = found[p.material],
        { min, max, count } = json.accessors[p.attributes.POSITION];
      entry.used = true;
      entry[wheel ? 'on' : 'off'] += count;
      for (let corner = 0; corner < 8; corner++) {
        const v = [0, 1, 2].map((a) => ((corner >> a) & 1 ? max : min)[a]);
        [0, 1, 2].forEach((a) => {
          const at = m[a * 4] * v[0] + m[a * 4 + 1] * v[1] + m[a * 4 + 2] * v[2] + m[a * 4 + 3];
          entry.least[a] = Math.min(entry.least[a], at);
          entry.most[a] = Math.max(entry.most[a], at);
        });
      }
    }
    for (const child of node.children || []) walk(child, m, wheel);
  };
  for (const rootNode of json.scenes[json.scene || 0].nodes) walk(rootNode, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], false);
  const turn = hubs.fl[2] > hubs.rl[2] ? -1 : 1,
    middle = (turn * (hubs.fl[2] + hubs.fr[2] + hubs.rl[2] + hubs.rr[2])) / 4,
    base = Math.abs(hubs.fl[2] - hubs.rl[2]);
  const materials = found
    .filter((entry) => entry.used)
    .map(({ m, on, off, least, most }) => {
      const pbr = m.pbrMetallicRoughness || {},
        colour = pbr.baseColorFactor || [1, 1, 1, 1],
        z = [turn * least[2] - middle, turn * most[2] - middle].sort((a, b) => a - b);
      return {
        name: m.name,
        color: colour.slice(0, 3),
        metalness: pbr.metallicFactor ?? 1,
        roughness: pbr.roughnessFactor ?? 1,
        opacity: colour[3],
        transparent: m.alphaMode === 'BLEND',
        transmission: !!m.extensions?.KHR_materials_transmission,
        map: !!pbr.baseColorTexture,
        emissive: (m.emissiveFactor || []).some((x) => x > 0) || !!m.emissiveTexture,
        wheel: on > off,
        box: [
          [least[0], least[1], z[0]],
          [most[0], most[1], z[1]]
        ]
      };
    });
  return { materials, base };
}

const whole = cars.filter((car) => !car.packed);
const known = new Set([...Object.keys(recipes), 'paint', 'panes', 'marker', 'lamp_atlas', 'lamp_front', 'lamp_rear', 'lamp_front_inner', 'lamp_rear_inner']);

test('every car of the garage has paint, glass, a head lamp and a tail lamp', () => {
  for (const car of cars) {
    let list;
    if (car.packed) list = Array.from({ length: 30 }, (_, i) => packedKind(car.key, i));
    else {
      const { materials, base } = read(car.file);
      list = kinds(car.key, materials, base);
    }
    assert.deepEqual(summary(list), { paint: true, glass: true, front: true, rear: true }, car.key);
    assert.ok(paints[car.key] in recipes, car.key + ' has a kind of paint');
  }
});

test('no car loses a material: every material of every file gets a kind the game knows how to draw', () => {
  for (const car of whole) {
    const { materials, base } = read(car.file),
      list = kinds(car.key, materials, base);
    assert.equal(list.length, materials.length, car.key);
    list.forEach((role, i) => {
      assert.ok(known.has(role), `${car.key} ${materials[i].name}: ${role}`);
      if (role in recipes) {
        const f = figures(role, materials[i]);
        assert.ok(f.env > 0 && (f.roughness === undefined || (f.roughness >= 0 && f.roughness <= 1)), `${car.key} ${materials[i].name}`);
      }
    });
  }
});

test('every whole model has rims and tyres, found on its wheels', () => {
  for (const car of whole) {
    const { materials, base } = read(car.file),
      list = kinds(car.key, materials, base);
    for (const role of ['tyre', 'rim']) {
      const at = list.findIndex((k) => k === role);
      assert.ok(at >= 0 && materials[at].wheel, `${car.key} ${role}`);
    }
    assert.ok(!list.some((k, i) => k === 'paint' && materials[i].wheel), car.key);
  }
});

test('the lamps the files do not name are found: by the lamp picture, by the glow, by where they are', () => {
  const of = (key) => {
    const { materials, base } = read(cars.find((car) => car.key === key).file);
    return Object.fromEntries(kinds(key, materials, base).map((role, i) => [materials[i].name, role]));
  };
  assert.equal(of('mx5')[special.mx5.atlas], 'lamp_atlas');
  assert.equal(of('300zx')[special['300zx'].atlas], 'lamp_atlas');
  const rx7 = of('rx7');
  assert.equal(rx7['Material.017'], 'lamp_rear_inner'); // the red glow behind the smoked cover
  assert.equal(rx7['light_rear__Material.016'], 'lamp_rear');
  assert.equal(rx7[special.rx7.panes.name], 'panes'); // the windows, opaque black in the file
  assert.equal(of('mx5')['Material.009'], 'lamp_front_inner'); // the reflector behind the head lamp's lens
});

test('the brake changes the tail lamp, and only the tail lamp', () => {
  assert.ok(level(1, 0) > level(0, 0) * 3);
  assert.ok(level(1, 1) > level(1, 0));
  assert.ok(level(0, 0) > 0, 'the tail lights are on at dusk');
  const glow = (brake) => lamps.rear.colour.map((c) => c * level(brake));
  assert.ok(glow(1)[0] > 1 && glow(0)[0] < 0.5);
  assert.ok(lamps.front.idle > 0 && lamps.front.inner > lamps.front.idle);
  for (const key of Object.keys(packed)) assert.ok(packed[key].lamp_rear.length > 0 && packed[key].lamp_front.length > 0);
});

test('a paint keeps its colour: darker, never burnt out, the same hue, and it comes from the paint module', () => {
  for (const which of ['pearl', 'metallic']) {
    const [r, g, b] = paintColour(which, [1, 0.64, 0]);
    assert.ok(r <= 0.8 && r > 0.4);
    assert.ok(Math.abs(g / r - 0.64) < 1e-9 && b === 0);
    assert.ok(Math.max(...paintColour(which, [1, 1, 1])) <= 0.8);
    assert.ok(driftFinishes.includes(which));
  }
  const edge = edgeColour('pearl', [1, 0.64, 0]),
    own = paintColour('pearl', [1, 0.64, 0]);
  assert.ok(edge.every((x, i) => x >= own[i] && x <= 1) && edge[0] > edge[1] && edge[1] > edge[2], 'the edge stays the paint, lighter');
  // the module as it came: a physical material with a clear coat, named paint, with its own shader step
  class Material {
    constructor(given) {
      Object.assign(this, given, { userData: {} });
    }
  }
  const three = { MeshPhysicalMaterial: Material, Color: class { constructor(value) { this.value = value; } } };
  for (const kind of finishes) {
    assert.ok(driftFinishes.includes(kind), kind);
    const made = createDriftMaterial(three, kind, { color: 0x123456 });
    assert.equal(made.color, 0x123456);
    assert.ok(made.clearcoat > 0 && typeof made.onBeforeCompile === 'function');
    assert.equal(made.name, kind === 'pearl' || kind === 'metallic' ? 'paint' : kind);
  }
});

test('a black paint mirrors less than a bright one, so black stays black', () => {
  const black = paintShine(paints['ae-black'], [0.006, 0.006, 0.007]),
    yellow = paintShine(paints.rx7, [0.9, 0.62, 0.02]);
  assert.ok(black.env < yellow.env * 0.5 && black.amount < yellow.amount * 0.5);
  assert.equal(yellow.env, recipes[paints.rx7].env);
  assert.equal(paintShine('metallic', [0.2, 0.2, 0.2]).amount, recipes.metallic.amount); // a mid grey is not dark
  assert.ok(paintShine('pearl', [0, 0, 0]).env > 0.25); // still a gloss: small, sharp highlights
});

test('a head lamp glows faintly by day and in full with the lights on', () => {
  for (const part of ['inner', 'picture', 'idle']) {
    assert.ok(headGlow(part) <= 0.12 && headGlow(part) > 0, part);
    assert.equal(headGlow(part, true), lamps.front[part]);
  }
});

test('the head lamps are on at night, in rain and under an overcast sky, and off on a clear day', () => {
  for (const time of ['night', 'overcast']) assert.equal(lightsOn({ time, rain: 0 }), true, time);
  for (const time of ['day', 'morning', 'sunset']) {
    assert.equal(lightsOn({ time, rain: 0 }), false, time);
    assert.equal(lightsOn({ time, rain: 0.6 }), true, time + ' in rain');
    assert.equal(lightsOn({ time, weather: 'rain' }), true);
  }
  assert.equal(lightsOn(null), false);
});
