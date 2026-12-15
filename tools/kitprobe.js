// The page of tools/kitprobe.py: the tuning kit on the cars in an empty scene, front and rear quarter, as one contact sheet, with the measured places as text.
// ?cars=r34,rx7&flare=track&wing=gt&views=front,rear (views also: side, frontlow, rearlow, under). Not shipped.
const q = new URLSearchParams(location.search);
const post = (path, body) => fetch(path, { method: 'POST', body });
try {
  const { T, scene, renderer, sunlight } = await import('../game/view/world.js');
  const { vehicle } = await import('../game/view/car/fleet.js');
  const { cars, geometry } = await import('../game/sim/cars.js');
  const { catalogue } = await import('../game/data/parts.js');
  const { stockBuild } = await import('../game/sim/build.js');
  const { dress } = await import('../game/view/workshop/fit.js');
  const want = { rim: 'five', brake: 'normal', flare: 'track', lip: 'club', skirt: 'club', rear: 'club', diffuser: 'club', wing: 'gt', exhaust: 'twin' };
  for (const k of Object.keys(want)) if (q.has(k)) want[k] = q.get(k);
  const build = stockBuild();
  for (const c of catalogue) for (const slot of c.slots) for (const p of slot.parts) for (const [k, v] of Object.entries(p.look || {})) if (want[k] === v && !(slot.id === 'body' && k === 'flare')) build.parts[slot.id] = p.id;
  const views = { front: [-3.9, 1.35, -4.6], rear: [3.9, 1.5, 4.7], side: [-6.3, 0.8, 0], frontlow: [-2.2, 0.45, -5.2], rearlow: [2.2, 0.45, 5.4], nose: [0, 0.7, -6.5], tail: [0, 0.7, 6.5] };
  const keys = q.get('cars').split(','), shown = (q.get('views') || 'front,rear').split(',');
  const W = 900, H = 500, sheet = document.getElementById('sheet'), g = sheet.getContext('2d');
  sheet.width = W * shown.length; sheet.height = H * keys.length;
  renderer.setPixelRatio(1); renderer.setSize(W, H, false); renderer.setClearColor(0xb9bcc4, 1);
  scene.fog = null;
  const floor = new T.Mesh(new T.PlaneGeometry(30, 30), new T.MeshStandardMaterial({ color: 0x8d9097, roughness: 1 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const cam = new T.PerspectiveCamera(32, W / H, 0.1, 60), report = {};
  const f3 = (n) => Math.round(n * 1000) / 1000;
  for (const [row, key] of keys.entries()) {
    const index = cars.findIndex((c) => c.key === key), car = await vehicle(index), { base, track } = geometry(index);
    const r = { cfg: { base, track, spacer: 0 } };
    let v;
    for (let i = 0; i < 200; i++) { v = dress(car, r, build); if (v && !v.waiting) break; await new Promise((ok) => setTimeout(ok, 100)); }
    if (!v || v.waiting || !v.shop) throw Error(key + ': the kit did not come on');
    for (const w of car.wheels) w.pivot.position.x = w.x0 + w.side * v.out[w.front ? 0 : 1];
    car.root.visible = true; car.root.position.set(0, 0, 0);
    car.root.updateMatrixWorld(true);
    const out = (report[key] = {}), box = (o) => new T.Box3().setFromObject(o, true), line = (b) => [b.min, b.max].map((p) => [f3(p.x), f3(p.y), f3(p.z)]);
    for (const o of v.shop.group.children) { const b = box(o); if (!b.isEmpty()) out[o.name] = line(b); }
    for (const w of car.wheels) if (w.side > 0) for (const o of v.adopted) if (/^(rubber|rim)/.test(o.name)) { let p = o; while (p && p !== w.pivot) p = p.parent; if (p) out[(w.front ? 'front ' : 'rear ') + o.name] = line(box(o)); }
    out.stands = v.out.map(f3);
    // where the stock body ends, by height: [height, nose z, tail z, half width]
    const rows = new Map(), p = new T.Vector3();
    car.hull.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      for (let a = o; a; a = a.parent) if (a === v.shop.group) return;
      const at = o.geometry.attributes.position;
      for (let i = 0; i < at.count; i++) { p.fromBufferAttribute(at, i).applyMatrix4(o.matrixWorld); const k = Math.round(p.y * 20) / 20, s = rows.get(k) || [k, 9, -9, 0]; if (Math.abs(p.x) < 0.45) { s[1] = Math.min(s[1], p.z); s[2] = Math.max(s[2], p.z); } s[3] = Math.max(s[3], Math.abs(p.x)); rows.set(k, s); }
    });
    out.body = [...rows.values()].sort((a, b) => a[0] - b[0]).map((s) => s.map(f3)).filter((s) => s[0] < 1.15);
    sunlight.position.set(-6, 9, -5); sunlight.target.position.set(0, 0, 0); sunlight.target.updateMatrixWorld();
    for (const [col, name] of shown.entries()) {
      cam.position.set(...views[name]); cam.lookAt(0, 0.5, 0);
      sunlight.position.set(views[name][0] * 1.2 - 2, 8, views[name][2] || 3); 
      renderer.render(scene, cam);
      g.drawImage(renderer.domElement, col * W, row * H);
      g.font = '24px sans-serif'; g.fillStyle = '#000'; g.fillText(key + ' ' + name, col * W + 12, row * H + 28);
    }
    car.root.visible = false;
  }
  const blob = await new Promise((ok) => sheet.toBlob(ok, 'image/jpeg', 0.9));
  await post('/done/' + keys.join('-') + '.json', JSON.stringify(report));
  await post('/done/' + keys.join('-') + '.jpg', blob);
} catch (e) { await post('/done/error.txt', String(e.stack || e)); }
await post('/end', '');
