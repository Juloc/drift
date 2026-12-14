import { makeAssembly } from './assembly.js';
import {
  T,
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  min,
  max,
  atan2,
  clamp,
  mix,
  mod,
  approach,
  range,
  rand,
  color,
  scene,
  renderer,
  camera,
  radial,
  glow,
  frame,
  point,
  N,
  step,
  curvature,
  lengthM,
  section,
  count,
  stream,
  Batch,
  unlit,
  $
} from './world.js';
import { part, cyl } from './parts.js';
import { sunlight } from './world.js';
import { horizon } from './dome.js';
import { startMood, moodFrame } from './place/mood.js';
import { passLens } from '../view/speed.js';
import { savedKeyboard, steeringPanel } from '../view/steering.js';
import { vehicle, names } from './fleet.js';
import { cars, opponents, saved } from './cars.js';
import { dynamics } from './dynamics.js';
import { scoreStep } from './score.js';
import { unlock, mixSound, volume, toggleMute } from './exhaust.js';
import { data } from './resources.js';
import { updateBodyKit } from './widebody.js';
import { settings, build, keep } from './tuning.js';
import { workshop } from './workshop/ui.js';
import { passOnline, pale } from './remote.js';
import { pads } from './padui.js';
import { duo } from './coop.js';
import { trade } from './split.js';
import { within } from './world.js';
import { attach as attachPractice } from './practice.js';
import { attach as attachMeet } from './meet.js';
import { attach as attachTracks, openFromLink } from './place/tracks.js';
import { start as startMode } from './modes.js';
import { enter as enterRoom, leave as leaveRoom, show as showRoom, focus as focusRoom } from './garage-room.js';
import { ambience } from './carshine.js';
const query = new URLSearchParams(location.search);
const de = (query.get('lang') || 'de') !== 'en';
document.documentElement.lang = de ? 'de' : 'en';
const online = passOnline(query, de ? 'de' : 'en'); // the other people on the pass (remote.js); does nothing without drift's server
let selected = 0;
try {
  selected = saved(localStorage.getItem('sakura.car')); // kept by key; a car that is gone gives the first
} catch {}
const session = { model: selected, assist: true, automatic: true };
let pendingPaint = true;
async function startGrid() {
  const [first, ...bots] = await Promise.all([vehicle(selected), ...opponents.map((i) => vehicle(i, false))]);
  first.root.visible = true;
  return [first, bots.map((car, i) => ({ car, i }))];
}
let [player, enemies] = await startGrid().catch((err) => {
  $('loader').textContent = de ? 'Fehler beim Laden der Fahrzeuge' : 'Car loading failed';
  throw err;
});
const {
  driver,
  wrap,
  place,
  integrate,
  pilot,
  contacts,
  recoverCar,
  changeGear,
  setMechanical,
  retune,
  body,
  transmission,
  setGround,
  setGrip
} = dynamics(session, enemies, (msg) => {
  combo = 1;
  chain = grace = 0;
  note(msg, 0.9);
});
online.physics(body); // contact with the other people on the pass (netcontact.js)
// Where the game runs: the pass, until a mode brings its own place (practice.js). A place gives
// the line the camera, the sun and the petals follow and where the car stands in the garage; one
// that is no route (`open`) also brings its ground for the physics and its own reset, step and map.
// A place that lies outside the pass's world (`apart`) shows nobody else and sends nothing.
// (the pass parks the car on the right of the road, so the workshop's camera has room beside it on the left)
const pass = { frame, curvature, stream, park: [23, 3.4] };
let site = pass;
function travel(next) {
  site = next || pass;
  setGround(site.ground);
  reset();
}
const back = query.get('from');
$('lobby').href =
  (['games.html', 'guest.html', 'demo.html', 'index.html'].includes(back) ? back : 'index.html') +
  '?lang=' +
  document.documentElement.lang;
if (location.protocol === 'file:') $('lobby').hidden = true;
async function credits() {
  const db = await data('data/credits.json');
  // The cars of the garage (a glb's entry is real-<key>), then what every car shares.
  const shown = [
    ...cars.map((car) => (car.packed ? '' : 'real-') + car.key),
    'tyre-squeal',
    'f20c-sound',
    'v8-sound',
    'three',
    'sakura-sky'
  ];
  for (let entry of db.entries.filter((e) => shown.includes(e.id))) {
    const item = document.createElement('p');
    function link(text, url) {
      if (!url?.startsWith('https://')) return document.createTextNode(text);
      const a = document.createElement('a');
      a.textContent = text;
      a.href = url;
      a.rel = 'noopener noreferrer';
      a.target = '_blank';
      return a;
    }
    item.append(
      link(entry.name, entry.source),
      ' · ',
      link(entry.author, entry.authorUrl),
      ' · ',
      link(entry.licence, entry.licenceUrl),
      document.createElement('br'),
      entry.use[de ? 'de' : 'en']
    );
    $('credits').append(item);
  }
}
credits();

function instructions() {
  return mobile
    ? t(
        'Gas halten, lenken und in der Kurve kurz auf Drift drücken.',
        'Hold throttle, steer, then tap Drift in a corner.'
      )
    : t(
        'W / S Gas und Bremse · A / D Lenken\nLeertaste Handbremse · Umschalt Kupplung\nG Schaltmodus · Q / E Gang runter / hoch\n1 – 0 Auto · X Technik · T halten für Zeitlupe\nMaus ziehen und zoomen · C Kamera zurück\nF Auf die Strecke · H Lenkhilfe · M Ton\nO Garage und PC-Lenkung',
        'W / S Throttle and brake · A / D Steer\nSpace Handbrake · Shift Clutch\nG Transmission · Q / E Downshift / upshift\n1 – 0 Car · X Cutaway · T Hold for slow motion\nDrag and scroll · C Reset camera\nF Recover · H Steering assist · M Audio\nO Garage and keyboard steering'
      );
}
const labels = {
  Zeit: 'Time',
  Beste: 'Best',
  Gas: 'Throttle',
  Bremse: 'Brake',
  Handbremse: 'Handbrake',
  Driftwinkel: 'Drift angle',
  'T halten · Zeitlupe': 'Hold T · Slow motion',
  Rad: 'Wheel',
  'Last kN': 'Load kN',
  Reifen: 'Tyre',
  Scheibe: 'Disc',
  'WASD / Pfeile': 'WASD / arrows',
  'Leertaste Drift': 'Space drift',
  'Maus ziehen / Rad zoomen': 'Drag / scroll to zoom',
  'O Garage und Lenkung': 'O Garage and steering',
  'X Technik': 'X Cutaway',
  'Im Querformat hast du die beste Sicht.': 'Turn your phone to landscape.',
  Neustart: 'Restart',
  Weiter: 'Resume',
  'Zur Lobby': 'Back to lobby',
  'Fahrzeugmodelle und Lizenzen': 'Models and credits',
  Automatik: 'Automatic',
  'Manuell · Q / E': 'Manual · Q / E',
  'Ton aus': 'Sound off',
  'Ton an': 'Sound on',
  'Lenkhilfe aus': 'Steering assist off',
  'Lenkhilfe an': 'Steering assist on',
  'Wieder auf der Strecke': 'Back on track',
  'Leitplanke · Combo verloren': 'Barrier · combo lost',
  'Kontakt · Combo verloren': 'Impact · combo lost'
};
function translate(text) {
  text = text.replace(/\s+/g, ' '); // a text of the page may be broken over two lines
  return (
    labels[text] || text.replace('Bestzeit!', 'Best lap!').replace('Runde ', 'Lap ').replace('ZEITLUPE', 'SLOW MOTION')
  );
}
if (!de) {
  let walker = document.createTreeWalker($('game'), NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    let el = walker.currentNode,
      txt = el.data.trim();
    if (txt) el.data = el.data.replace(txt, translate(txt));
  }
}

const keyboard = savedKeyboard();
let shop = null,
  testing = false,
  swapTicket = 0;
const t = (a, b) => (de ? a : b);
function labelCar() {
  $('model').textContent = names[selected];
  try {
    localStorage.setItem('sakura.car', cars[selected].key);
  } catch {}
}
async function selectCar(id) {
  const ticket = ++swapTicket;
  id = mod(id, names.length);
  if (id === selected) return;
  try {
    const next = await vehicle(id);
    if (ticket !== swapTicket) return;
    player.root.visible = false;
    player = next;
    session.model = selected = id;
    player.root.visible = true;
    labelCar();
    if (shop) {
      setMechanical(shop.real, id, settings(id));
      place(driver, ...site.park, 0);
      bench.refresh();
      return;
    }
    if (state === 'intro' || state === 'end') reset();
    else {
      setMechanical(driver, id);
      note(names[id]);
      draw();
    }
  } catch (e) {
    note(t('Modell konnte nicht geladen werden', 'Could not load model'));
    console.error(e);
  }
}
function cycleCar(step) {
  selectCar(selected + step);
}
// The workshop screen (workshop/ui.js) and the few things it needs from the race. openWorkshop() and
// closeWorkshop() of that file lead to openShop() and closeShop() here.
function rev(on) {
  testing = on && !!shop;
  if (testing) {
    unlock();
    if (!volume()) volume(0.56);
  }
}
function cutaway() {
  diagnostic = !diagnostic;
  bench.tech(diagnostic);
  return diagnostic;
}
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const bench = workshop({
  de,
  car: () => cars[selected],
  name: () => names[selected],
  cycle: cycleCar,
  build: () => build(selected),
  // A part fitted or a slider moved: kept, and at once on the standing car and on the one that drives on.
  fit(next) {
    keep(selected, next);
    retune(driver);
    if (shop) retune(shop.real);
  },
  open: () => openShop(),
  close: () => closeShop(),
  controls: (root) => steeringPanel(root, keyboard, de),
  volume,
  rev,
  tech: cutaway,
  look(turn, height, group) {
    if (shop) shop.aim = [turn, height];
    focusRoom(group, turn, height); // the room's camera goes to the group of parts, or to that side of the car
  }
});
function openShop(steering = false) {
  if (shop) return;
  if (state === 'end') reset();
  if (state === 'race') menu();
  shop = { real: { ...driver }, state, orbit, elevation, zoom, diagnostic, heading: followHeading, aim: [0.74, 0.05], sway: 0 };
  state = 'garage';
  if (diagnostic) toggleTech();
  keys.clear();
  keyboard.reset();
  testing = false;
  place(driver, ...site.park, 0);
  syncPlayer();
  followHeading = driver.heading;
  orbit = 0.74;
  elevation = 0.05;
  zoom = 1;
  $('overlay').style.display = 'none';
  $('game').classList.add('in-shop');
  bench.show(steering);
  [orbit, elevation] = shop.aim;
  enterRoom(player); // the workshop room takes the car, the light and the camera (garage-room.js)
  ambience('room'); // the cars mirror the hall, not the pass (carshine.js)
  pendingPaint = true;
}
function closeShop() {
  if (!shop) return;
  bench.hide();
  testing = false;
  Object.assign(driver, shop.real);
  state = shop.state;
  orbit = shop.orbit;
  elevation = shop.elevation;
  zoom = shop.zoom;
  diagnostic = shop.diagnostic;
  $('hud').classList.toggle('tech', diagnostic);
  followHeading = shop.heading;
  shop = null;
  leaveRoom();
  ambience('pass');
  keys.clear();
  $('game').classList.remove('in-shop');
  syncPlayer();
  if (state === 'pause') {
    toggle();
  } else reset();
  audioUpdate();
  pendingPaint = true;
}
function showroom(dt) {
  driver.gas = approach(driver.gas, testing ? 1 : 0, testing ? 13 : 18, dt);
  for (let i = 0; i < Math.ceil(dt * 180); i++)
    transmission(driver, dt / Math.ceil(dt * 180), { clutch: 1, preview: true });
  bench.meter(driver.motor.rpm, driver.motor.spec.limit, driver.motor.boost);
  // The camera eases to where the chosen category looks and sways a little around it; a drag takes it over.
  const sway = calm ? 0 : 0.22 * sin((shop.sway += dt) * 0.3);
  if (drag) shop.aim = [orbit - sway, elevation];
  else {
    const ease = 1 - Math.exp(-dt * 2.4);
    orbit += wrap(shop.aim[0] + sway - orbit) * ease;
    elevation += (shop.aim[1] - elevation) * ease;
  }
  draw(dt);
  audioUpdate();
}
function shopKey(e) {
  if (!shop) return false;
  const down = e.type === 'keydown';
  if (bench.key(e)) {
    e.preventDefault();
    return true;
  }
  if (e.code === 'KeyW') {
    rev(down);
    e.preventDefault();
  } else if (down && !e.repeat) {
    if (['Escape', 'KeyO', 'KeyP'].includes(e.code)) {
      e.preventDefault();
      closeShop();
    } else if (e.code === 'KeyC') {
      shop.aim = [0.74, 0.05];
      zoom = 1;
    } else if (e.code === 'KeyX') cutaway();
    else if (/^Digit\d$/.test(e.code)) selectCar((+e.code.at(-1) + 9) % 10);
  }
  return true;
}
$('garage').onclick = () => openShop();
$('workshop').onclick = () => openShop();
for (const el of document.querySelectorAll('[data-step]')) el.onclick = () => cycleCar(+el.dataset.step);
window.addEventListener('blur', () => {
  testing = false;
  keyboard.reset();
});
labelCar();

for (let j = 0; j < count; j++) section(j);
let pace = 0,
  w,
  h,
  scale,
  quality = 1,
  orbit = 0,
  elevation = 0,
  zoom = 1,
  drag = null,
  followHeading = 0;
function resize() {
  w = innerWidth;
  h = innerHeight;
  scale = min(w / 1350, h / 941);
  $('hud').style.width = w / scale + 'px';
  $('hud').style.height = h / scale + 'px';
  $('hud').style.transform = 'scale(' + scale + ')';
  renderer.setPixelRatio(min(devicePixelRatio, 1920 / w) * quality);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = (360 / PI) * Math.atan(Math.tan((35 * PI) / 360) * max(1, 1.42 / camera.aspect));
  camera.updateProjectionMatrix();
  pendingPaint = true;
}
resize();
window.addEventListener('resize', resize);
function centerCamera() {
  orbit = elevation = 0;
  zoom = 1;
  pendingPaint = true;
}
const canvas = $('view');
canvas.onpointerdown = (e) => {
  if (drag || e.button > 2) return;
  drag = [e.pointerId, e.clientX, e.clientY];
  canvas.setPointerCapture(e.pointerId);
  canvas.style.cursor = 'grabbing';
};
canvas.onpointermove = (e) => {
  if (!drag || drag[0] !== e.pointerId) return;
  orbit += ((e.clientX - drag[1]) / w) * 5.45;
  elevation = clamp(elevation + ((e.clientY - drag[2]) * 2.4) / h, -0.099, 1.29);
  drag[1] = e.clientX;
  drag[2] = e.clientY;
  pendingPaint = true;
};
canvas.onlostpointercapture =
  canvas.onpointercancel =
  canvas.onpointerup =
    (e) => {
      if (drag && drag[0] === e.pointerId) {
        drag = null;
        canvas.style.cursor = 'grab';
      }
    };
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom = clamp(zoom * Math.exp(e.deltaY * 0.0009), 0.43, 1.67);
  pendingPaint = true;
};
canvas.oncontextmenu = (e) => e.preventDefault();
canvas.ondblclick = centerCamera;
function shot(dt) {
  const F = site.frame(s),
    k = site.curvature(s + 7, 15),
    turn = clamp(k * 38, -1, 1),
    lane = site.open ? 0 : x;
  let direction = driver.heading,
    travel = atan2(driver.vx, -driver.vz);
  if (state === 'intro') followHeading = F.yaw;
  else {
    let base = v > 3 ? travel : direction;
    if (driver.forward < -0.5) base = direction;
    followHeading += wrap(base - followHeading) * (1 - Math.exp(-dt * 5.2));
  }
  const theta = followHeading + orbit;
  const manual = Math.min(1, abs(elevation) * 3 + abs(wrap(orbit)) * 0.66);
  pace = state === 'intro' || shop ? 0 : approach(pace, v * (1 - manual), 4.6, dt);
  const lens = passLens(pace, selected, camera.aspect);
  const fast = lens.fast;
  camera.fov = pace < 0.01 ? (360 / PI) * Math.atan(Math.tan((35 * PI) / 360) * max(1, 1.42 / camera.aspect)) : lens.fov;
  camera.updateProjectionMatrix();
  let side = new V(cos(theta), 0, sin(theta)),
    forward = new V(sin(theta), 0, -cos(theta));
  let watch = clamp(1 - abs(wrap(orbit)) * 1.6) * clamp((zoom - 0.44) * 2.1);
  let aim = (turn * 0.046 + clamp(slip, -0.82, 0.82) * 0.031 + lane * 0.003) * watch,
    dist = lens.distance + 0.115;
  // In the workshop the car fills the part of the screen the panels leave free.
  const stage = shop && bench.stage(),
    half = Math.tan((camera.fov * PI) / 360);
  let span = stage ? zoom * max(2.75 / (half * camera.aspect * stage.w), 1.5 / (half * stage.h)) : dist * zoom,
    pitch = clamp(lens.pitch + elevation, -0.043, 1.42);
  let center = driver.pos.clone();
  center.y += shop ? 0.59 : 0.685;
  let along = forward.dot(F.f),
    bank = F.slope * along;
  camera.position
    .copy(center)
    .addScaledVector(forward, -span * cos(pitch))
    .addScaledVector(side, -lane * 0.14 * watch);
  camera.position.y += span * (sin(pitch) - sin(bank) * cos(pitch));
  // The pass's walls hold the camera in; an open place has none near.
  let sideOffset = site.open ? 0 : camera.position.clone().sub(F.p).dot(F.r);
  let ground = site.frame(s + camera.position.clone().sub(F.p).dot(F.f)).p.y;
  if (abs(sideOffset) > 6.45) camera.position.y = max(camera.position.y, ground + 1.49);
  if (sideOffset < -7.8 || sideOffset > 8.5) {
    let d = abs(sideOffset - x),
      t = clamp((7.3 - Math.sign(sideOffset) * x) / d, 0.16, 1);
    camera.position.lerp(center, 1 - t);
    camera.position.y = max(camera.position.y, ground + 1.35);
  }
  camera.position.y = max(camera.position.y, ground + 0.32);
  let at = center.clone().addScaledVector(side, aim * span + lane * -0.14 * watch);
  at.y += (0.19 + 0.44 * fast) * zoom * watch;
  if (stage) {
    at.addScaledVector(side, -span * half * camera.aspect * stage.x);
    at.y -= span * half * stage.y;
  }
  camera.lookAt(at);
  camera.rotateZ(turn * 0.016 * watch);
  horizon(F.at(0, 2, 14));
  moodFrame(driver); // time of day and weather, when a link or a place asks for one (place/mood.js)
  let light = sunlight.position.clone().sub(sunlight.target.position).transformDirection(camera.matrixWorldInverse);
  for (let car of [player, ...enemies.map((r) => r.car)]) for (let mat of car.shiny) mat.uniforms.sun.value.copy(light);
  site.stream(s);
}
function updatePipes(car, r) {
  if (!car.tail) {
    const metal = new T.MeshPhongMaterial({ color: 0xb4b3c5, specular: 0xffffff, shininess: 62 });
    const blue = new T.MeshPhongMaterial({ color: 0x626bc8, specular: 0x86edf2, shininess: 42 });
    const black = new T.MeshBasicMaterial({ color: 0x160f1f });
    const nozzle = new T.Group();
    car.hull.add(nozzle);
    const depth = cars[r.model].exhaust;
    nozzle.position.set(-r.cfg.track * 0.31, r.model === 1 ? 0.258 : 0.235, depth);
    let modes = [null];
    for (let twin of [true, false]) {
      let set = new T.Group();
      nozzle.add(set);
      modes.push(set);
      for (let x of twin ? [-0.073, 0.073] : [0]) {
        let radius = twin ? 0.053 : 0.084;
        cyl(set, metal, radius, 0.49, x, 0, -0.196, 'z');
        cyl(set, twin ? metal : blue, radius + 0.007, 0.084, x, 0, 0.053, 'z');
        cyl(set, black, radius - 0.009, 0.008, x, 0, 0.098, 'z');
      }
    }
    const pop = glow(nozzle, new V(0, 0, 0.155), 0.73, 0xff963a, 0);
    const core = part(
      nozzle,
      new T.ConeGeometry(0.074, 0.41, 12),
      new T.MeshBasicMaterial({ color: 0xffd999, transparent: true, opacity: 0.9 }),
      0,
      0,
      0.3
    );
    core.rotation.x = PI / 2;
    car.tail = { modes, pop, core };
  }
  const { modes, pop, core } = car.tail;
  modes[1].visible = r.setup.pipe === 1;
  modes[2].visible = r.setup.pipe === 2;
  let strength = clamp((r.flash || 0) * 11);
  pop.material.opacity = strength;
  core.visible = strength > 0.03;
  core.scale.y = strength;
  core.material.opacity = strength;
}
function initializeCars() {
  place(driver, s, x, 17.4, 0.51);
  driver.gas = 0.74;
  driver.steer = -0.375;
  driver.rate = 0.59;
  for (let t of driver.rubber) if (t.front) t.angle = driver.steer;
  enemies.forEach((r, i) => {
    let ahead = [24, 39, 55, -39, -60][i];
    place(r, s + ahead, [-0.62, 1.46, -1.54, -1.36, 1.77][i], i < 3 ? 15.7 : 17.4, i === 0 ? 0.34 : 0);
    r.lane = [-1.42, 1.54, -1.47, 1.62, -1.39][i];
    r.car.root.visible = false;
  });
  syncPlayer();
  rank = rankOf();
  followHeading = driver.road.yaw;
}
function syncPlayer() {
  s = driver.s;
  x = driver.x;
  v = driver.v;
  slip = driver.slip;
  steer = driver.steer;
  gas = driver.gas;
  brake = driver.brake;
  hand = driver.hand;
  lateral = driver.vz * driver.road.fx - driver.vx * driver.road.fz;
}
function toggleAssist() {
  session.assist = !session.assist;
  note('Lenkhilfe ' + (session.assist ? 'an' : 'aus'));
  if (state === 'pause') menu();
}
function recover() {
  if (state !== 'race') return;
  keyboard.reset();
  if (site.reset) site.reset(true);
  else recoverCar(driver, clamp(x, -2, 2), min(v, 9));
  syncPlayer();
  grace = chain = 0;
  combo = 1;
  followHeading = driver.heading;
  centerCamera();
  note(site.back || 'Wieder auf der Strecke');
}
function showChassis(car, r) {
  let F = r.road,
    rel = wrap(r.heading - F.yaw);
  if (car.hull) {
    car.root.position.copy(r.pos);
    car.root.rotation.set(0, -r.heading, 0, 'YXZ');
    let offset = r.cfg.base * (r.cfg.front - 0.5);
    car.body.position.z = offset;
    car.hull.position.y = -offset * r.pitch - r.setup.drop * 0.001;
    updatePipes(car, r);
    updateBodyKit(car, r);
    car.hull.rotation.set(r.pitch, 0, r.roll, 'YXZ');
    car.steeringWheel.rotation.z = -r.steer * r.setup.wheel;
    car.shadows.position.y = F.y - r.pos.y - offset * F.grade * cos(rel);
    car.shadows.rotation.set(F.grade * cos(rel), 0, -F.grade * sin(rel), 'YXZ');
    for (let wheel of car.wheels) {
      let a = r.rubber[(wheel.front ? 0 : 2) + (wheel.side > 0 ? 1 : 0)];
      let squash = clamp(a.load / (r.cfg.mass * 2.4525), 0, 2.4) * 0.014;
      wheel.pivot.position.x = wheel.x0 + wheel.side * r.cfg.spacer;
      wheel.pivot.position.y = wheel.y0 * (1 - squash) + max(a.ground, r.pitch * a.a + r.roll * a.b - 0.115);
      wheel.pivot.scale.y = 1 - squash;
      wheel.pivot.rotation.order = 'YXZ';
      wheel.pivot.rotation.z = a.sign * (0.025 - (a.front ? r.setup.camberFront : r.setup.camberRear) + (a.travel || 0) * 0.215);
      if (wheel.rotor) wheel.rotor.emissive.setRGB(1, 0.073, 0.003).multiplyScalar(clamp((a.disc - 270) / 310) * 1.8);
      wheel.pivot.rotation.y = -a.angle;
      wheel.spin.rotation.x = -a.spin;
    }
    if (r === driver) updateMechanics(car, r);
    for (let light of car.lights) light.material.opacity = 0.38 + r.brake * 0.56 + r.hand * 0.21;
    for (let m of car.lamps) m.emissiveIntensity = 0.33 + r.brake * 0.9 + r.hand * 0.43;
  }
}
function showCars() {
  showChassis(player, driver);
  pale(player, online.ghost && state === 'race' && !shop); // ghost mode: this car can be driven through for now
  for (let r of enemies) {
    let delta = mod(r.s - s + lengthM / 2, lengthM) - lengthM / 2;
    r.car.root.visible = !shop && (abs(delta) < 105 || duo.sees(r)); // with two players: near either of them
    if (r.car.root.visible) showChassis(r.car, r);
  }
}
function raceStep(dt) {
  const held = (...a) => Number(a.some((c) => keys.has(c)));
  seconds += dt;
  lapTime += dt;
  let c = driver.control;
  c.gas = held('KeyW', 'ArrowUp');
  c.brake = held('KeyS', 'ArrowDown');
  c.hand = held('Space');
  c.steer = keyboard.update({ left: held('KeyA', 'ArrowLeft'), right: held('KeyD', 'ArrowRight') }, dt).steer;
  c.clutch = held('ShiftLeft', 'ShiftRight');
  pads.drive(c); // a controller over the keys: the larger pedal wins, a moved stick is the steering (padui.js)
  integrate(driver, c, dt);
  for (let r of enemies) integrate(r, r.human ? r.drive() : pilot(r, dt), dt); // a second person at this screen drives its own car (coop.js)
  contacts(online.bodies(dt)); // the pass's own cars, and the other people's as this page guesses them
  online.settle(driver, dt, !site.open);
  syncPlayer();
  // the score formula is score.js (the server has the same): this is the live number
  ({ score, chain, combo, grace } = scoreStep(
    { score, chain, combo, grace },
    { slip, v, forward: driver.forward, impact: driver.impact, skidding: driver.skidding },
    dt
  ));
  for (let r of [driver, ...enemies]) {
    let delta = mod(r.s - s + lengthM / 2, lengthM) - lengthM / 2;
    if (r.smoking && (abs(delta) < 56 || r.human)) {
      r.trail -= dt;
      if (r.trail <= 0) {
        for (let t of r.rubber) if (t.heatSlip > 0.08 && t.skid > 2.4) tyrePuff(r, t);
        r.trail = r === driver || r.human ? 0.024 : 0.058;
      }
      if (!r.lastMark || r.pos.distanceToSquared(r.lastMark) > 0.27) markTyres(r);
    } else r.pair = null;
  }
  if (site.step) return site.step(dt);
  rank = rankOf();
  if (s >= lap * lengthM + startAt) {
    let best = !record || lapTime < record;
    if (best) {
      record = lapTime;
      try {
        localStorage.setItem('sakura-pass.best', record);
      } catch {}
    }
    note((best ? 'Bestzeit! ' : 'Runde ' + lap + ' · ') + timeString(lapTime), 3.25);
    if (lap === 3) {
      menu(true);
    } else {
      lap++;
      lapTime = 0;
    }
  }
}
function wheelContact(r, t) {
  const sn = sin(r.heading),
    cs = cos(r.heading);
  return new V(r.pos.x + t.a * sn + t.b * cs, r.pos.y + t.ground + 0.017, r.pos.z - t.a * cs + t.b * sn);
}
function tyrePuff(r, t) {
  let p = smoke[nextPuff++ % smoke.length],
    out = -Math.sign(r.slip || 1),
    scale = r === driver || r.human ? 1 : 0.84;
  p.intro = false;
  p.mesh.visible = true;
  p.age = 0;
  p.life = range(0.56, 0.94);
  p.base = wheelContact(r, t);
  p.base.y += 0.076;
  p.mag = range(0.74, 1.08) * scale * (0.44 + 0.56 * t.heatSlip);
  p.dir = new V(cos(r.heading), 0, sin(r.heading)).multiplyScalar(
    out * range(1.7, 3.8) * clamp(abs(r.slip) * 3, 0.24, 1) + t.sign * 0.68
  );
  p.dir.y = range(0.63, 1.3);
  p.opacity = range(0.33, 0.56) * scale * (0.39 + 0.61 * t.heatSlip);
  p.mesh.rotation.set(rand() * 6, rand() * 6, rand() * 6);
}
function markTyres(r) {
  const pair = r.rubber.map((t) => {
    if (t.heatSlip < 0.1 || t.skid < 2.4 || t.load < 100) return null;
    const axis = new V(cos(r.heading + t.angle), 0, sin(r.heading + t.angle));
    let p = wheelContact(r, t),
      width = r.cfg.half * 0.111;
    return [p.clone().addScaledVector(axis, -width), p.addScaledVector(axis, width)];
  });
  if (r.pair && r.lastMark.distanceToSquared(r.pos) < 3) {
    for (let side = 0; side < 4; side++) {
      if (!pair[side] || !r.pair[side]) continue;
      let [a, b] = r.pair[side],
        [c, d] = pair[side];
      for (let u of [a, b, c, b, d, c]) {
        skidBuffer.setXYZ(markIndex++, u.x, u.y, u.z);
        markIndex %= skidBuffer.count;
      }
    }
    skidBuffer.needsUpdate = true;
  }
  r.pair = pair;
  r.lastMark = r.pos.clone();
}
let diagnostic = false,
  storedView;
function toggleTech() {
  diagnostic = !diagnostic;
  $('hud').classList.toggle('tech', diagnostic);
  if (diagnostic) {
    storedView = [orbit, elevation, zoom];
    orbit = -0.58;
    elevation = 0.45;
    zoom = 0.72;
  } else [orbit, elevation, zoom] = storedView;
  pendingPaint = true;
}
for (let i = 0; i < 4; i++) {
  let row = $('wheelStats').insertRow();
  row.insertCell().textContent = (de ? ['VL', 'VR', 'HL', 'HR'] : ['FL', 'FR', 'RL', 'RR'])[i];
  for (let j = 0; j < 4; j++) row.insertCell().id = 't' + i + j;
}
function telemetry(r) {
  let e = r.motor;
  write('engineType', cars[selected].label + ' · ' + Math.round(e.torque) + ' Nm');
  write(
    'thermal',
    t('Öl ', 'Oil ') + Math.round(e.oil) + t(' °C  ·  Wasser ', ' °C  ·  Coolant ') + Math.round(e.water) + ' °C'
  );
  write('coupling', t('Kupplung ', 'Clutch ') + Math.round(e.clutch * 100) + ' %  ·  ' + Math.round(e.clutchT) + ' °C');
  for (let i = 0; i < 4; i++) {
    let t = r.rubber[i],
      vals = [
        Math.round(t.omega * r.cfg.radius * 3.6),
        (t.load / 1000).toFixed(1).replace('.', de ? ',' : '.'),
        Math.round(t.temperature) + '°',
        Math.round(t.disc) + '°'
      ];
    for (let j = 0; j < 4; j++) write('t' + i + j, vals[j]);
    $('t' + i + '0').style.color = t.heatSlip > 0.26 ? '#ff8baf' : '';
  }
}
// Schematic cutaway. Housing, exhaust and frame shapes are illustrative.
function updateMechanics(car, r) {
  car.hull.visible = !diagnostic;
  car.cabin.visible = diagnostic || !!cars[car.model].packed;
  car.cabin.rotation.copy(car.hull.rotation);
  car.cabin.position.copy(car.hull.position);
  for (let plane of car.shadows.children)
    if (plane.userData.alpha) plane.material.opacity = plane.userData.alpha * (diagnostic ? 0.47 : 1);
  if (diagnostic) {
    if (!car.mechanics) car.mechanics = makeAssembly(car, r);
    car.mechanics.update(r, state, remainder);
    telemetry(r);
  }
  if (car.mechanics) car.mechanics.root.visible = diagnostic;
}
const startAt = 23,
  keys = new Set(),
  mobile = matchMedia('(pointer:coarse)').matches;
let state = 'intro',
  s,
  x,
  v,
  lateral,
  steer,
  slip,
  gas,
  brake,
  hand,
  seconds,
  lapTime,
  lap,
  score,
  combo,
  chain,
  grace,
  lockout,
  flash,
  rank,
  rot,
  spawnTimer,
  record;
try {
  record = Number(localStorage.getItem('sakura-pass.best')) || 0;
} catch {}
function timeString(t) {
  let ms = Math.floor(t * 1000),
    p = (n) => String(n).padStart(2, '0');
  return p(Math.floor(ms / 60000)) + ':' + p(Math.floor(ms / 1000) % 60) + '.' + String(ms % 1000).padStart(3, '0');
}
function write(id, text) {
  let e = $(id);
  if (e.textContent !== String(text)) e.textContent = text;
}
function note(msg, t = 1.5) {
  if (!de) msg = translate(msg);
  // At the start line the message lies under the car picker: at 26 % as ever, or lower where the picker ends
  // lower (its buttons are higher on a touch screen, and on a narrow one it lies under the exercises).
  const pick = $('picker');
  $('message').style.top = state === 'intro' ? max(0.26 * $('hud').offsetHeight, pick.offsetTop + pick.offsetHeight + 14) + 'px' : '19%';
  write('message', msg);
  flash = t;
}
function rankOf() {
  return enemies.reduce((p, r) => p + (r.s > s ? 1 : 0), 1);
}
const fmt = new Intl.NumberFormat(de ? 'de-DE' : 'en-GB', { maximumFractionDigits: 0 });
function reset() {
  $('slow').hidden = true;
  $('picker').style.display = 'flex';
  keyboard.reset();
  state = 'intro';
  s = startAt;
  x = 1.57;
  v = 124 / 3.6;
  lateral = -0.95;
  steer = 0.48;
  slip = 0.507;
  gas = 0.92;
  brake = 0;
  hand = 0.21;
  remainder = 0;
  if (site.reset) {
    site.reset();
    syncPlayer();
    followHeading = driver.heading;
  } else initializeCars();
  seconds = lapTime = score = chain = grace = lockout = flash = rot = spawnTimer = 0;
  lap = combo = 1;
  rank = rankOf();
  for (let a of smoke) a.mesh.visible = false;
  clearMarks();
  if (!site.open) introSmoke();
  keys.clear();
  write('message', '');
  $('overlay').style.display = 'none';
  $('hint').style.opacity = 1;
  $('rotate').style.visibility = 'visible';
  if (mobile) write('hint', t('Zum Starten Gas geben', 'Press throttle to start'));
  draw();
  audioUpdate();
}
// The pass opens on a car caught mid-drift behind another: the smoke of both.
function introSmoke() {
  for (let i = 0; i < 54; i++) puff(i * 0.0054, i % 2 ? 1 : -1, true);
  for (let i = 0; i < 8; i++) puff(0.075 + i * 0.014, 0, true);
  let lead = enemies[0];
  for (let i = 0; lead && i < 17; i++) {
    let wheel = lead.rubber[2 + (i % 2)];
    tyrePuff(lead, { ...wheel, heatSlip: 0.87 });
    let p = smoke[(nextPuff - 1) % smoke.length];
    p.age = 0.021 * i;
    p.base.x -= lead.vx * p.age;
    p.base.z -= lead.vz * p.age;
    p.base.y -= lead.vy * p.age;
    p.opacity = 0.37;
  }
}
function start() {
  if (state === 'intro') {
    $('picker').style.display = 'none';
    state = 'race';
    for (let p of smoke) p.mesh.visible = false;
    $('hint').style.opacity = 0;
    $('rotate').style.visibility = 'hidden';
    prev = performance.now();
  }
}
function menu(done = false) {
  state = done ? 'end' : 'pause';
  if (done) online.finish({ laps: lap, seconds, score, model: selected });
  keys.clear();
  keyboard.reset();
  audioUpdate();
  $('overlay').style.display = 'grid';
  write('title', done ? t('Ziel erreicht!', 'Finish!') : t('Pause', 'Paused'));
  $('resume').style.display = done ? 'none' : 'inline-block';
  $('result').textContent = done
    ? t('Platz ', 'Place ') +
      rank +
      ' / 6 · ' +
      fmt.format(score) +
      t(' Drift-Punkte', ' drift points') +
      '\n' +
      timeString(seconds) +
      ' · ' +
      t('Bestzeit ', 'Best ') +
      timeString(record)
    : instructions();
}
function toggle() {
  if (state === 'race') menu();
  else if (state === 'pause') {
    state = 'race';
    $('overlay').style.display = 'none';
    prev = performance.now();
    audioUpdate();
  } else if (state === 'end') reset();
}
$('resume').onclick = toggle;
$('restart').onclick = reset;
$('pauseBtn').onclick = toggle;
function audioUpdate() {
  mixSound(driver, enemies, state === 'race' || !!shop, !!shop, online.link.remotes());
}
let driveKeys = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
function press(code) {
  if (state === 'pause' || state === 'end') return;
  keys.add(code);
  start();
  unlock();
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.altKey || e.metaKey) return;
  if (shopKey(e)) return;
  let k = e.code;
  if (k === 'KeyO' && !e.repeat) {
    openShop();
    return;
  }
  if (e.target.tagName === 'BUTTON' && (k === 'Enter' || k === 'Space') && state !== 'race') return;
  if ([...driveKeys, 'KeyR', 'KeyM', 'KeyP', 'Escape', 'Enter'].includes(k)) e.preventDefault();
  if (e.repeat) return;
  if (k === 'KeyT') {
    if (state !== 'pause') keys.add(k);
    return;
  }
  if (k === 'KeyX') {
    toggleTech();
    return;
  }
  if (k === 'KeyG') {
    session.automatic = !session.automatic;
    pendingPaint = true;
    if (state === 'pause') menu();
    else note(session.automatic ? 'Automatik' : 'Manuell · Q / E');
    return;
  }
  if ((k === 'KeyE' || k === 'KeyQ') && state !== 'pause' && state !== 'end') {
    session.automatic = false;
    changeGear(driver, k === 'KeyE' ? 1 : -1);
    pendingPaint = true;
    return;
  }
  if (k === 'ShiftLeft' || k === 'ShiftRight') {
    press(k);
    return;
  }
  if (/^Digit\d$/.test(k)) selectCar((+k.at(-1) + 9) % 10);
  else if (k === 'KeyC') centerCamera();
  else if (k === 'KeyH') toggleAssist();
  else if (k === 'KeyF') recover();
  else if (driveKeys.includes(k)) press(k);
  else if (k === 'KeyR') reset();
  else if (k === 'Escape' || k === 'KeyP' || k === 'Enter') toggle();
  else if (k === 'KeyM') {
    let muted = toggleMute();
    if (!muted) unlock();
    audioUpdate();
    if (state === 'pause') menu();
    else note(muted ? 'Ton aus' : 'Ton an', 1);
  }
});
window.addEventListener('keyup', (e) => {
  shopKey(e);
  keys.delete(e.code);
});
for (const b of document.querySelectorAll('[data-key]')) {
  b.onpointerdown = (e) => {
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    b.classList.add('pressed');
    press(b.dataset.key);
  };
  b.onlostpointercapture =
    b.onpointercancel =
    b.onpointerup =
      () => {
        b.classList.remove('pressed');
        keys.delete(b.dataset.key);
      };
}
window.addEventListener('blur', () => {
  keys.clear();
  if (state === 'race') menu();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'race') menu();
});
// Each puff is a small lit polygonal cloud drifting out from a rear tyre.
let puffGeometry = new T.IcosahedronGeometry(1, 2),
  smoke = [],
  nextPuff = 0;
const puffPositions = puffGeometry.attributes.position;
for (let i = 0; i < puffPositions.count; i++) {
  let n = new V().fromBufferAttribute(puffPositions, i);
  n.multiplyScalar(0.95 + 0.082 * sin(n.x * 5 + n.z * 3) * cos(n.y * 4) + 0.037 * sin(n.z * 8 + n.y * 3));
  puffPositions.setXYZ(i, n.x, n.y, n.z);
}
puffGeometry.computeVertexNormals();
for (let i = 0; i < 114; i++) {
  let m = part(
    scene,
    puffGeometry,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { opacity: { value: 0 }, tint: { value: range(0.93, 1.06) } },
      vertexShader: `varying vec3 n; varying vec3 dir;varying vec3 radial;
 void main(){vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;dir=-p.xyz;radial=normalMatrix*position;gl_Position=projectionMatrix*p;}`,
      fragmentShader: `varying vec3 n;varying vec3 dir;varying vec3 radial;uniform float tint;uniform float opacity;
 void main(){vec3 N=normalize(n);float light=dot(normalize(mix(N,normalize(radial),.44)),normalize(vec3(.57,.81,.04)))*.5+.5;
 float edge=smoothstep(-.075,.51,dot(normalize(dir),normalize(radial)));
 gl_FragColor=vec4(mix(vec3(.558,.47,.605),vec3(1.,.831,.913),light)*tint,opacity*edge);}`
    })
  );
  m.visible = false;
  smoke.push({ mesh: m });
}
function puff(age, side, intro = false) {
  let p = smoke[nextPuff++ % smoke.length],
    a = slip;
  p.intro = true;
  p.mesh.visible = true;
  p.age = age;
  p.life = range(0.46, 0.79);
  let F = frame(s - age * v * 0.79),
    out = -Math.sign(a || 1);
  p.base = F.at(
    x + side * 0.88 * cos(a) - 1.4 * sin(a) + range(-0.1, 0.1),
    range(0.03, 0.105),
    -1.42 * cos(a) - side * 0.87 * sin(a)
  );
  p.dir = F.r.clone().multiplyScalar(out * range(8.7, 12.5) + side * 0.08);
  p.dir.y = side === out ? range(1.6, 2.76) : range(0.37, 1.16);
  p.mag = range(0.83, 1.23) * (side === out ? 1.41 : 0.79);
  p.opacity = range(0.54, 0.79);
  p.mesh.rotation.set(rand() * 6, rand() * 6, rand() * 6);
  if (intro) {
    p.dir.x *= 1.63;
    p.dir.z *= 1.63;
    p.dir.y += side === out ? age * 8 : age * 1.35;
    if (side === 0) {
      p.dir.x *= 0.71;
      p.dir.z *= 0.71;
      p.base.y -= 0.03;
      p.mag *= 1.35;
      p.opacity = 0.47;
    }
    p.life = 0.59;
  }
}
function smokeStep(dt) {
  for (let p of smoke) {
    let m = p.mesh;
    if (!m.visible) continue;
    p.age += dt;
    let a = p.age;
    m.position.copy(p.base).addScaledVector(p.dir, a);
    let distance = m.position.distanceTo(camera.position);
    if (shop) {
      m.material.uniforms.opacity.value = 0;
      continue;
    }
    if (a >= p.life || distance < 1.6) {
      m.visible = false;
      continue;
    }
    let r = (0.103 + a * (p.intro ? 2.61 + clamp(a * 6) * 1.47 : 1.75)) * p.mag;
    m.scale.set(r * 1.24, r * 0.96, r);
    m.rotation.z += dt * 0.78;
    m.material.uniforms.opacity.value =
      p.opacity *
      (1 - (a / p.life) ** 2) *
      (p.intro
        ? diagnostic
          ? 0
          : clamp((distance - 1.6) / 2)
        : clamp((distance - 2.8) / 4) * (distance < camera.position.distanceTo(driver.pos) ? 0.56 : 1));
  }
}
let ctx = $('map').getContext('2d'); // the second player's picture has a map of its own (see `seat` at the end)
function minimap() {
  let c = ctx,
    F = frame(s),
    forward = F.f
      .clone()
      .lerp(
        point(s + 136)
          .sub(F.p)
          .normalize(),
        0.21
      )
      .normalize(),
    right = new V(-forward.z, 0, forward.x).normalize();
  c.setTransform(2, 0, 0, 2, 0, 0);
  c.clearRect(0, 0, 265, 232);
  let project = (d) => {
    let u = point(s + d).sub(F.p);
    return [132.5 + u.dot(right) * 1.035, 169 - u.dot(forward) * 0.612];
  };
  let grad = c.createLinearGradient(0, 0, 0, 220);
  grad.addColorStop(0, '#ffecf707');
  grad.addColorStop(0.24, '#ffecf785');
  grad.addColorStop(0.7, '#fff5f5ee');
  grad.addColorStop(1, '#fff5f5');
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.lineWidth = 9;
  c.strokeStyle = grad;
  c.beginPath();
  for (let d = -128; d < 421; d += 3) c.lineTo(...project(d));
  c.stroke();
  for (let r of enemies) {
    let d = mod(r.s - s + lengthM / 2, lengthM) - lengthM / 2;
    if (d > -108 && d < 305) {
      c.fillStyle = '#ffae87';
      c.beginPath();
      c.arc(...project(d), 3.4, 0, TAU);
      c.fill();
    }
  }
  c.save();
  c.translate(132.5 + x, 169);
  c.rotate(atan2(F.f.dot(right), F.f.dot(forward)) + slip * 0.52);
  c.fillStyle = '#fff';
  c.strokeStyle = '#ff4282';
  c.lineWidth = 5;
  c.beginPath();
  c.moveTo(0, -21);
  c.lineTo(17, 15);
  c.lineTo(0, 9);
  c.lineTo(-17, 15);
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
}
const meterPoint = (t) => [228 + 236 * t - 45 * t * abs(t), 34 + 74 * t * t];
function tick(t, size) {
  let [x, y] = meterPoint(t),
    dx = -t * 0.664;
  return 'M' + (x - dx * size * 0.5) + ' ' + (y - size * 0.5) + 'l' + dx * size + ' ' + size;
}
for (let i = -6; i <= 6; i++) {
  let p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', tick(i / 6, i % 3 === 0 ? 22 : 14));
  $('ticks').append(p);
}
function hud() {
  $('axis').style.left = 50 + driver.control.steer * 49 + '%'; // the wanted steering: the keys' ramp, or a controller's stick
  write('lap', site.title || (de ? 'Runde ' : 'Lap ') + lap + ' / 3');
  write('time', timeString(lapTime));
  write('best', record ? timeString(record) : '--:--.---');
  write('score', fmt.format(score));
  write('place', rank + ' / ' + (enemies.length + 1));
  write('speed', Math.round(v * 3.6));
  write('gear', driver.reverse ? 'R' : driver.motor.gear);
  let eng = driver.motor,
    rev = eng.rpm / eng.spec.limit;
  write('rpmLabel', (session.automatic ? 'A' : 'M') + ' · ' + fmt.format(Math.round(eng.rpm / 10) * 10));
  $('rpm').style.width = 100 * clamp(rev) + '%';
  $('rpm').style.background = rev > 0.89 ? '#ff466e' : '#ffce94';
  $('score').style.fontSize = score > 99999 ? '46px' : '56px';
  write('mult', '×' + combo.toFixed(1).replace('.', de ? ',' : '.'));
  for (let [id, n] of [
    ['gas', gas],
    ['brake', brake],
    ['hand', hand],
    ['streak', grace / 1.36]
  ])
    $(id).style.width = 100 * n + '%';
  let t = clamp(slip / 0.93, -1, 1);
  write('degrees', Math.round((abs(slip) * 180) / PI) + '°');
  $('arc').setAttribute('d', 'M228 34 Q' + (228 + 118 * t) + ' 34 ' + meterPoint(t).join(' '));
  $('needle').setAttribute('d', tick(t, 36));
  if (site.map) site.map(ctx);
  else minimap();
}
function draw(dt = 0) {
  if (duo.active) {
    pendingPaint = false;
    return duo.draw(dt); // two pictures (coop.js), each drawn by the functions below through the hooks at the end
  }
  shot(dt);
  showCars();
  if (shop) showRoom(dt, player);
  online.show(driver.pos, !!shop || !!site.apart); // nobody is drawn into a place that is no part of the pass's world
  pendingPaint = false;
  smokeStep(dt);
  effects();
  hud();
  renderer.render(scene, camera);
}
let remainder = 0;
const interval = 1 / 180;
let prev = performance.now(),
  frameCount = 0,
  slowTime = 0;
function animate(now) {
  requestAnimationFrame(animate);
  let raw = (now - prev) * 0.001,
    dt = clamp(raw, 0, 0.25);
  prev = now;
  if (flash > 0 && state !== 'pause') {
    flash -= dt;
    if (flash <= 0) write('message', '');
  }
  driver.flash = max(0, (driver.flash || 0) - dt);
  // A place apart (the practice ground lies where the start grid is) is no part of the pass's world: nothing
  // is sent from it. The link falls silent and joins again with the next race (net.js). The meeting place
  // lies beside the pass in the same world: there the others are drawn and the car is sent as on the pass.
  if (!site.apart) online.pose(shop ? shop.real : driver, state === 'race', selected);
  else online.alone(driver);
  if (shop) {
    showroom(dt);
    return;
  }
  if (state !== 'race') {
    if (pendingPaint) draw();
    return;
  }
  if (raw > 0 && frameCount++ < 90) slowTime += raw;
  if (frameCount === 90 && slowTime > 2.65) {
    quality = 0.8;
    renderer.shadowMap.enabled = false;
    resize();
  }
  const slow = keys.has('KeyT');
  if (slow) dt /= 12;
  $('slow').hidden = !slow;
  remainder += dt;
  while (remainder >= interval && state === 'race') {
    raceStep(interval);
    remainder -= interval;
  }
  draw(dt);
  audioUpdate();
}
window.addEventListener('resize', () => draw());
const stripe = new Batch();
for (let i = 0; i < 24; i++)
  for (let j = 0; j < 3; j++) {
    let a = frame(startAt - 0.72 + j * 0.48),
      b = frame(startAt - 0.24 + j * 0.48),
      x0 = (i - 12) * 0.48;
    stripe.quad(
      a.at(x0, 0.017),
      a.at(x0 + 0.48, 0.017),
      b.at(x0 + 0.48, 0.017),
      b.at(x0, 0.017),
      (i + j) % 2 ? 0x382636 : 0xffe6dc
    );
  }
const finishLine = stripe.make(scene, unlit);
const skidGeo = new T.BufferGeometry(),
  skidBuffer = new T.BufferAttribute(new Float32Array(2 * 6 * 3 * 710), 3);
skidBuffer.setUsage(T.DynamicDrawUsage);
skidGeo.setAttribute('position', skidBuffer);
const skids = part(
  scene,
  skidGeo,
  new T.MeshBasicMaterial({
    color: 0x1a1122,
    side: T.DoubleSide,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2
  })
);
skids.frustumCulled = false;
let markIndex;
function clearMarks() {
  markIndex = 0;

  skidBuffer.array.fill(0);
  skidBuffer.needsUpdate = true;
}
const petalMesh = new T.InstancedMesh(
  new T.IcosahedronGeometry(1, 0),
  new T.MeshBasicMaterial({ color: 0xffafcd, side: T.DoubleSide }),
  146
);
petalMesh.frustumCulled = false;
scene.add(petalMesh);
const petalDummy = new T.Object3D(),
  petals = Array.from({ length: petalMesh.count }, () => [range(0, 86), range(-8, 8), rand() * 6.4, range(0.011, 0.045)]);
function effects() {
  let d = mod(startAt - s + lengthM / 2, lengthM) - lengthM / 2;
  finishLine.visible = site === pass && s > startAt + 75 && d > -10 && d < 142; // the pass's own line, not another place's
  for (let i = 0; i < petals.length; i++) {
    let [start, dx, y, r] = petals[i],
      phase = seconds * 1.8 + i * 12.7,
      t = mod(start - s + 8, 86) - 8,
      offset = dx + sin(phase) * 0.72;
    let F = site.frame(s + t);
    petalDummy.position.copy(F.at(offset, mod(y - seconds * 0.52, 6.4) + 0.065));
    petalDummy.rotation.set(phase, phase * 0.63, i + seconds);
    petalDummy.scale.set(r, 0.213 * r, 0.69 * r);
    petalDummy.updateMatrix();
    petalMesh.setMatrixAt(i, petalDummy.matrix);
  }
  petalMesh.instanceMatrix.needsUpdate = true;
}

attachPractice({ driver, place, enemies, de, note, travel, touch: mobile });
// The meeting place and free drive (meet.js): the same hooks, and the keys held, the first key press, the link to the others,
// a standing car drawn, "back to track" and the start smoke taken away.
attachMeet({ driver, place, enemies, de, note, travel, keys, start, online, show: showChassis, recover: recoverCar, calm: () => smoke.forEach((p) => (p.mesh.visible = false)) });
attachTracks({ driver, place, enemies, de, note, travel, recover: recoverCar }); // built places (place/tracks.js)
startMood(query, {
  grip: setGrip,
  smoke(k) {
    for (const p of smoke) p.mesh.material.uniforms.tint.value = (p.tone ??= p.mesh.material.uniforms.tint.value) * k;
  }
});
reset();
$('loader').remove();
requestAnimationFrame(animate);

// The page opens in the main menu (menu.js); the race and the garage are modes started from it (modes.js). These are the only hooks the menu has.
import { mainMenu } from './menu.js';
import { attach as attachLobby } from './lobby.js';
attachLobby({ de, link: online.link, query }); // public or private, at every place (lobby.js); it moves the link between the places' worlds
mainMenu({
  de,
  session,
  state: () => state,
  reset,
  garage: openShop,
  volume,
  pads,
  // the menu's own look at the car: the camera turned round it and moved closer, the picture moved right and up (parts of the screen), the start smoke away
  look(angle = 0, near = 1, right = 0, up = 0) {
    orbit = angle;
    zoom = near;
    if (right || up) camera.setViewOffset(w, h, -right * w, up * h, w, h);
    else camera.clearViewOffset();
    for (const p of smoke) p.mesh.visible = false;
    pendingPaint = true;
  },
  quality(q) {
    if (q) {
      quality = q;
      renderer.shadowMap.enabled = q >= 1;
      resize();
    }
    return quality;
  }
});

// A controller (padui.js): its buttons press the keys above; these hooks are for what a key cannot say.
pads.join({
  de,
  state: () => state,
  manual: () => !session.automatic,
  car: () => driver,
  turn(a, b) {
    orbit += a;
    elevation = clamp(elevation + b, -0.099, 1.29);
    pendingPaint = true;
  },
  pause() {
    if (state === 'race') menu();
  }
});

// Two players at one screen (coop.js): the second car is one of `enemies` marked as a person, the place is the pass with coop's own start and laps
// (`site`), and each picture is drawn by the camera, HUD and map code above.
duo.join({
  de,
  session,
  driver,
  enemies,
  place,
  recoverCar,
  changeGear,
  travel,
  reset,
  note,
  line: startAt,
  state: () => state,
  go: start,
  clock: () => seconds,
  points: () => score,
  time: timeString,
  number: (n) => fmt.format(n),
  words: (msg) => (de ? msg : translate(msg)),
  // the first player's lap, lap time and place, which coop counts for both
  count(o) {
    ({ lap = lap, lapTime = lapTime, rank = rank } = o);
  },
  clear() {
    for (const p of smoke) p.mesh.visible = false;
  },
  repaint() {
    pendingPaint = true;
  },
  cars() {
    showCars();
    online.show(driver.pos, !!shop);
  },
  // one picture's camera, smoke, petals and HUD; `age` is the time the smoke grows older by (only once per frame, not once per picture)
  view(dt, age) {
    shot(dt);
    smokeStep(age);
    effects();
    hud();
  },
  // The second picture: for the length of fn() the second player's car and numbers stand where the first one's are, so everything above draws them
  // unchanged. q: { r: the car, n: its numbers, own: its gearbox, root: its copy of the HUD }.
  seat(q, fn) {
    const take = () => ({ followHeading, orbit, elevation, zoom, pace, selected, score, combo, chain, grace, lap, lapTime, rank, ctx }),
      give = (o) => ({ followHeading, orbit, elevation, zoom, pace, selected, score, combo, chain, grace, lap, lapTime, rank, ctx } = o),
      mine = take(),
      gearbox = session.automatic;
    give(q.n);
    session.automatic = q.own.automatic;
    trade(driver, q.r);
    syncPlayer();
    within(q.root);
    try {
      fn();
    } finally {
      within(null);
      trade(driver, q.r);
      session.automatic = gearbox;
      Object.assign(q.n, take());
      give(mine);
      syncPlayer();
    }
  },
  // the end of a race between the two: the finish panel with coop's words; nothing goes to the server
  stop(title, text) {
    state = 'end';
    keys.clear();
    keyboard.reset();
    audioUpdate();
    $('overlay').style.display = 'grid';
    write('title', title);
    $('resume').style.display = 'none';
    $('result').textContent = text;
  }
});
// A link can open a mode directly, past the menu: ?mode=practice.
if (query.get('mode')) startMode(query.get('mode'));
// ... or a built place: ?place=maple-descent
openFromLink();
