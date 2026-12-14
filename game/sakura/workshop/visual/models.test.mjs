import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { garage } from '../../cars.js';
import { anchors } from './anchors.js';
import { Shape } from './shape.js';
import { LOW } from './body.js';
import { rimRadius, paints, calipers, designs } from './wheels.js';
import { rimModel, rimFrom, caliperFrom, tipFrom, wingFrom, skirtsFrom, diffuserFrom, archesFrom, reachOf } from './fitted.js';

const DIR = new URL('../../../assets/parts/', import.meta.url);
// A part model as models.js hands it on: one group per primitive, by material name (read here without three.js).
function read(name) {
  const file = readFileSync(new URL(name + '.glb', DIR)),
    jsonLength = file.readUInt32LE(12),
    json = JSON.parse(file.subarray(20, 20 + jsonLength).toString()),
    bin = file.subarray(20 + jsonLength + 8),
    list = (i, size, Type) => {
      const a = json.accessors[i],
        v = json.bufferViews[a.bufferView],
        start = bin.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0);
      assert.ok(!v.byteStride || v.byteStride === size * Type.BYTES_PER_ELEMENT, name + ': packed tightly');
      return new Type(bin.buffer.slice(start, start + a.count * size * Type.BYTES_PER_ELEMENT));
    };
  for (const node of json.nodes) assert.ok(!node.translation && !node.rotation && !node.scale && !node.matrix, name + ': nodes are not moved');
  const groups = json.meshes.flatMap((m) =>
    m.primitives.map((p) => {
      const types = { 5123: Uint16Array, 5125: Uint32Array };
      return {
        material: json.materials[p.material].name,
        position: list(p.attributes.POSITION, 3, Float32Array),
        color: p.attributes.COLOR_0 === undefined ? null : list(p.attributes.COLOR_0, 3, Float32Array),
        index: Array.from(list(p.indices, 1, types[json.accessors[p.indices].componentType]))
      };
    })
  );
  return { json, groups };
}
const all = (groups) => {
  const s = new Shape();
  for (const g of groups) s.take(g, (p) => p, (c) => c);
  return s;
};
function sound(shape, name) {
  assert.ok(shape.triangles > 0, name + ': empty');
  assert.equal(shape.position.length, shape.color.length, name);
  for (const v of shape.position) assert.ok(Number.isFinite(v), name + ': a point is not a number');
  for (const v of shape.color) assert.ok(v >= 0 && v <= 1.0001, name + ': a colour out of range');
  for (const i of shape.index) assert.ok(i >= 0 && i < shape.points, name + ': a triangle names a missing point');
}
const near = (a, b, name, slack = 0.002) => assert.ok(Math.abs(a - b) <= slack, `${name}: ${a} is not ${b}`);
const names = readdirSync(DIR).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4));

test('part models: every file is plain glTF with the measures and material names docs/ASSETS.md gives', () => {
  assert.equal(names.length, 19);
  const used = { alloy: 0, graphite: 0, paint: 0, caliper: 0, steel: 0 };
  for (const name of names) {
    const { json, groups } = read(name);
    assert.ok(!json.extensionsUsed && !json.images && !json.textures, name + ': no extensions, no pictures');
    for (const g of groups) {
      assert.ok(g.material in used, name + ': unknown material ' + g.material);
      used[g.material]++;
    }
    sound(all(groups), name);
  }
  const size = (name) => {
    const b = all(read(name).groups).bounds();
    return [b[3] - b[0], b[4] - b[1], b[5] - b[2], b];
  };
  const has = (name, material) => read(name).groups.some((g) => g.material === material);
  for (const design of designs) {
    const name = rimModel[design],
      [w, h, d, b] = size(name);
    near(w, 0.45, name + ' width');
    near(h, 1, name + ' diameter');
    near(d, 1, name + ' diameter');
    near(b[0] + b[3], 0, name + ': the axle is x, the middle 0');
    assert.ok(has(name, 'alloy'), name + ': painted metal is named alloy');
    assert.ok(all(read(name).groups).triangles < 3000, name);
  }
  for (const name of ['brake-normal', 'brake-large']) {
    assert.ok(has(name, 'caliper'), name + ': a material to tint');
    const b = size(name)[3];
    assert.ok(b[2] > 0.25 && Math.hypot(Math.max(-b[1], b[4]), b[5]) < (name === 'brake-large' ? 0.643 : 0.607), name + ': mounted towards +z, inside its corner');
  }
  for (const name of ['wing-sport', 'wing-gt', 'wing-ducktail', 'skirt', 'flare', 'lip', 'diffuser']) assert.ok(has(name, 'paint'), name + ': paintable faces are named paint');
  for (const name of ['wing-sport', 'wing-gt']) {
    const [w, , , b] = size(name);
    near(w, 1, name + ' width');
    near(b[1], 0, name + ': feet on y 0');
  }
  for (const [name, length] of [['exhaust-twin', 0.225], ['exhaust-large', 0.255]]) {
    const b = size(name)[3];
    near(b[2], 0, name + ': fixed at z 0');
    near(b[5], length, name + ' length');
  }
  near(size('skirt')[2], 1, 'skirt length');
  near(size('skirt')[3][0], 0, 'skirt: fixed at x 0');
  near(size('skirt')[3][1], -0.074, 'skirt: hangs 74 mm below y 0');
  near(size('diffuser')[0], 1, 'diffuser width');
  near(size('diffuser')[3][2], 0, 'diffuser: fixed at z 0');
  near(size('flare')[2], 1, 'arch length');
  near(size('flare')[3][0], 0, 'arch: fixed at x 0');
  near(size('flare')[3][1], 0, 'arch: from the hub upwards');
});

test('part models on the cars: rims fit their tyres, calipers their barrels, the kit sits on every body', () => {
  for (const design of designs)
    for (const inches of [0, 15, 18])
      for (const R of [0.295, 0.326]) {
        const rimR = rimRadius(R, inches),
          width = 0.215,
          s = rimFrom(read(rimModel[design]).groups, { radius: rimR, width, paint: paints.gold }),
          b = s.bounds(),
          name = `${design} ${inches}`;
        sound(s, name);
        near(reachOf(s), rimR + 0.013, name + ': the lip');
        near(b[3] - b[0], width, name + ': width');
        for (const stage of [0, 1, 2])
          for (const front of [true, false]) {
            const x = -((design === 'dish' ? 0.047 : 0.007) * width) / 0.45 - 0.05,
              c = caliperFrom(read(stage === 2 ? 'brake-large' : 'brake-normal').groups, { rim: rimR, x, front, paint: calipers[stage], corner: stage === 2 ? 0.642 : 0.606 });
            sound(c.caliper, name + ' caliper');
            assert.ok(reachOf(c.caliper) <= rimR - 0.0235, name + ': the caliper fits inside the barrel');
            const cb = c.caliper.bounds();
            assert.ok(front ? cb[2] > 0 : cb[5] < 0, name + ': behind the axle at the front, before it at the rear');
            assert.ok(cb[0] > -width / 2 - 0.02 && cb[3] < -((design === 'dish' ? 0.047 : 0.007) * width) / 0.45, name + ': the caliper stays in the wheel, behind the spokes');
            assert.ok(c.disc > 0.08 && c.disc < rimR, name + ': a disc inside it');
          }
      }
  // gold stays gold where the model was painted, dark stays dark
  const gold = rimFrom(read('rim-six').groups, { radius: 0.2, width: 0.2, paint: 0xffffff });
  assert.ok(gold.color.some((v) => v > 0.95) && gold.color.some((v) => v < 0.05));
  for (const car of garage(true)) {
    const a = anchors[car.key],
      at = (what) => `${car.key} ${what}`,
      whole = (p) => new Shape().add(p.paint).add(p.trim),
      gt = whole(wingFrom(read('wing-gt').groups, a, { span: 2 * Math.min(a.body.half - 0.02, a.deck[2] + 0.14), grow: 1.15 })),
      mid = whole(wingFrom(read('wing-sport').groups, a, { span: 2 * a.deck[2] * 0.94, grow: 1.05, back: 0.09 })),
      skirt = whole(skirtsFrom(read('skirt').groups, a)),
      diffuser = diffuserFrom(read('diffuser').groups, a),
      arch = whole(archesFrom(read('flare').groups, a, [a.arch.x[0] + 0.05, a.arch.x[1] + 0.05]));
    for (const [name, s] of Object.entries({ gt, mid, skirt, diffuser: whole(diffuser), arch })) {
      sound(s, at(name));
      const b = s.bounds();
      near(b[0] + b[3], 0, at(name + ': as far left as right'), 0.003);
      assert.ok(b[1] >= LOW - 0.001, at(name + ': clears the road at the lowest ride height: ' + b[1]));
    }
    assert.ok(gt.bounds()[3] <= a.body.half && gt.bounds()[4] > mid.bounds()[4] && mid.bounds()[1] > a.deck[1] - 0.06, at('wings on the lid'));
    assert.ok(gt.bounds()[5] < a.tail[0] + 0.12 && gt.bounds()[2] > a.wheel.z[1] - 0.1, at('gt wing over the tail'));
    assert.ok(skirt.bounds()[2] > a.wheel.z[0] + a.wheel.radius && skirt.bounds()[5] < a.wheel.z[1] - a.wheel.radius, at('skirts between the wheels'));
    assert.equal(diffuser.paint.triangles, 0, at('the diffuser is always black'));
    assert.ok(whole(diffuser).bounds()[5] <= a.tail[0] + 0.05 && whole(diffuser).bounds()[2] > a.wheel.z[1], at('diffuser under the tail'));
    assert.ok(arch.bounds()[3] <= Math.max(...a.arch.x) + 0.0501 && arch.bounds()[1] >= a.wheel.radius - 0.001, at('arches over the wheels'));
    for (const exit of a.pipe) {
      const twin = tipFrom(read('exhaust-twin').groups, exit, { length: 0.225 }),
        big = tipFrom(read('exhaust-large').groups, exit, { length: 0.255, scale: 0.95, out: 0.07 });
      near(twin.bounds()[5], exit[2] + 0.05, at('twin tips stand 50 mm out'));
      near(big.bounds()[5], exit[2] + 0.07, at('the big tip stands 70 mm out'));
      assert.ok(big.bounds()[1] > 0.1, at('tip above the road'));
    }
  }
});
