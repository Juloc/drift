// The meeting place as it is built (game/sakura/meet-place.js), in node: every number of every geometry is a real number.
// A painted line of no length once gave six points "not a number", and three.js complained at every load of the page.
// The builder is loaded beside a stand-in for the world (stubs/sakura-world.mjs); three.js is the real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

const stub = new URL('./stubs/sakura-world.mjs', import.meta.url).href;
register(
  'data:text/javascript,' +
    encodeURIComponent(
      `export async function resolve(spec, ctx, next) {
         if (spec === './world.js' && ctx.parentURL && ctx.parentURL.endsWith('/game/sakura/meet-place.js')) return { url: ${JSON.stringify(stub)}, shortCircuit: true };
         return next(spec, ctx);
       }`
    )
);
const { fakePage, seen } = await import(stub);
globalThis.document = fakePage();
const { plan } = await import('../../game/sakura/meet-plan.js');
const { buildPlace } = await import('../../game/sakura/meet-place.js');

const file = JSON.parse(readFileSync(new URL('../../game/sakura/meet.json', import.meta.url), 'utf8'));
const words = { toPass: 'Zum Pass', from: 'Von hier aus', rows: [['Pass', 'a'], ['Übungsplatz', 'b'], ['Rennen', 'c']], garage: 'GARAGE', name: 'Treffpunkt' };
const view = buildPlace(plan(file), words);
const finite = (list) => list.every(Number.isFinite);

test('meeting place: every mesh it builds has real numbers for all its points, and a size', () => {
  let meshes = 0,
    points = 0;
  view.root.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const at = o.geometry.attributes.position;
    points += at.count;
    assert.ok(at.count > 0, 'a mesh without points');
    assert.ok(finite([...at.array]), 'a point that is not a number in a mesh of ' + at.count + ' points');
    o.geometry.computeBoundingSphere();
    assert.ok(Number.isFinite(o.geometry.boundingSphere.radius) && o.geometry.boundingSphere.radius > 0, 'a mesh without a size');
    if (o.isInstancedMesh) assert.ok(finite([...o.instanceMatrix.array]), 'a place that is not a number among ' + o.count + ' copies');
  });
  assert.ok(meshes >= 8, 'the place is built: ' + meshes + ' meshes');
  assert.ok(points > 20000, 'with its ground, paint, rail and buildings: ' + points + ' points');
});

test('meeting place: what it plants and lights stands at real places with real sizes', () => {
  assert.ok(seen.plants.length > 200, 'trees, bushes, rocks and flowers: ' + seen.plants.length);
  assert.ok(seen.glows.length > 10, 'lamps: ' + seen.glows.length);
  for (const p of seen.plants) {
    assert.ok(finite([...p.at, ...p.size, p.spin]), 'a ' + p.kind + ' at ' + p.at + ' sized ' + p.size);
    assert.ok(p.size.every((n) => n > 0), 'a ' + p.kind + ' of no size');
  }
  for (const g of seen.glows) assert.ok(finite([...g.at, g.size]) && g.size > 0, 'a glow at ' + g.at);
});

test('meeting place: the camera line and the place of a point are real numbers too', () => {
  const F = view.frame(40, 3, 0.5);
  assert.ok(finite([...F.p.toArray(), ...F.f.toArray(), ...F.r.toArray(), F.yaw, ...F.at(1, 2, 3).toArray(), ...view.at(-12, 60).toArray()]));
  view.stream();
  view.far();
});
