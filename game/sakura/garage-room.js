// The workshop room of the Sakura pass: a small tuner's hall on the mountain in which the car
// stands on a lift, with the pass's sunset in the open door. This file is the room's whole
// interface for the game and for the workshop's screen:
//
//   build()          makes the room (once; `enter` does it by itself)
//   enter(car)       the room takes the light and the camera, the car stands on the lift
//   show(dt, car)    once a frame while it is open: the car's place, the lift, the camera, the light
//   leave()          gives back the light and the camera exactly as they were
//   focus(group)     the camera moves to a group of parts ('engine', 'boost', 'exhaust', 'drivetrain',
//                    'suspension', 'steering', 'brakes', 'tyres', 'wheels', 'weight', 'body'; 'car' is
//                    the whole car); the lift rises for what is under the car
//   orbit(turn, rise, zoom)   a step of the camera, for a stick or keys (radians, radians, factor)
//   cover(sides)     what the screen's panels hide, as parts of the screen ({ left, right, top,
//                    bottom }); without it the room measures the workshop's free stage itself
//   studio()         a promise of what a shiny thing mirrors in the hall (a PMREM texture for
//                    `envMap` or `scene.environment`): bright soft boxes above, the evening in
//                    the door, a dark floor. While the room is open it is the scene's environment.
//
// The hall is the model assets/garage/workshop.glb (on a phone the lighter assets/lod1/garage/
// workshop.glb; both the owner's own, docs/ASSETS.md) in front of the
// yard and the evening made here; the hall made in code (garage-parts.js) is shown while the file
// loads and when it does not come, and with `?hall=own` in the address for comparison
// (`?hall=far` shows the phone's model on any device).
// The picture is in garage-parts.js, the numbers of the camera in garage-view.js. The room stands
// high above the pass, out of the camera's reach from the road, so neither place is ever drawn
// in the other. Nothing here touches a car's model or its materials: the car is only set down,
// and its paint is told where the sun is, as on the road.
import { T, V, PI, sin, cos, min, max, clamp, scene, camera, renderer, sunlight, fill, $ } from './world.js';
import { horizon, environment, bearing } from './dome.js';
import { GLTFLoader } from '../../vendor/three/addons/loaders/GLTFLoader.js';
import { asset } from './resources.js';
import { hall, space, modelHall, modelSpace, postHides, reach, lens, freePart, fitDistance, extent, needs, looks, direction, place, ease, easeAngle } from './garage-view.js';
import { buildHall } from './garage-parts.js';

const HEIGHT = 300, // metres above the pass's origin
  D = hall.deep, // the door wall stands here in both halls
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  phone = matchMedia('(pointer: coarse)').matches,
  KEY = 7, // the model hall's key light hangs this high (above its roof, which it does not see)
  // The light of each hall. The hall made in code is dim, with the evening and three warm lamps
  // (over the lift, at the neon sign, at the bench), in the pass's own flat colours. The model is
  // lit as a real workshop: one warm key light from above the car that throws the shadows of the
  // car, the lift and everything in the hall on the floor; little light from all round (the sky's
  // and what the hall's own lamps give, `studio`), so the shadows stay dark; a weak cool light
  // from the door side; three warm lamps (at the sign, the bench, the tyres) that light what is
  // near them; the evening sun through the door, weaker than on the road; and filmic tone mapping
  // (ACES) with `tone` as exposure. Each lamp: colour, strength, reach, place in the room.
  lightOwn = {
    tone: 0,
    sun: 1,
    sky: [0.34, 0xdcc6ff, 0x86609e],
    fill: 0.16,
    yard: 2.7,
    gloss: 1,
    key: 0,
    wash: 0,
    mirrored: 0,
    glow: 1,
    lamps: [
      [0xffc48a, 48, 15, [0.6, 3.4, 0.1]],
      [0xff5fa0, 22, 11, [-3.5, 2.7, 4.0]],
      [0xffb86a, 17, 10, [2.3, 2.6, 3.2]]
    ]
  },
  lightModel = {
    tone: 1.08,
    sun: 0.4,
    sky: [0.22, 0xfff3e8, 0xa08478],
    fill: 0.08,
    yard: 3.4,
    gloss: 0.9,
    key: 4.2,
    wash: 0.3,
    mirrored: 0.4,
    glow: 1.5,
    lamps: [
      [0xffb4a0, 5, 4, [2.7, 2.7, 3.1]],
      [0xff9f58, 14, 4.6, [5.77, 2.27, 2.11]],
      [0xfc7f39, 13, 4.2, [-2.07, 2.67, 2.14]]
    ]
  },
  lamps = [],
  // What hides the post of the model's lift that stands between the eye and the car: three
  // walls of air round that post, and only what is inside all three is left out.
  cut = [new T.Plane(), new T.Plane(), new T.Plane()],
  // The same for that post's carriage and arms, up to the car's own flank.
  cutArms = [new T.Plane(), cut[1], cut[2]];
let plan = hall, // the hall that is shown: its door, its bay, its sun
  walls = space, // and where the camera may be in it
  { bay, door, window: pane } = hall,
  light = lightOwn,
  model = null, // { scene, lift, looks } once the file is there
  decided = null, // a promise: the model is in, or it did not come
  surround = null,
  root = null,
  key = null, // the model hall's key light
  wash = null, // and its cool light from the door side
  under = null, // the dark under the car
  casting = [], // the car's parts that throw a shadow only here
  counted = 0,
  blob = null, // the car's painted shadow of the road, and whether it was shown
  hallParts = null,
  layer = null,
  picture = null,
  on = false,
  kept = null,
  fresh = 0,
  shaded = true,
  time = 0,
  idle = 0,
  sway = 0,
  frames = 0,
  held = null, // what cover() was told
  free = freePart(),
  car = null,
  size = { length: 4.2, width: 1.75, height: 1.28, base: 2.5, track: 1.45, radius: 0.31 },
  views = looks(size),
  goal = { ...views.car },
  now = null, // the camera on its way to the goal
  zoom = 1,
  raised = 0;
const hemi = scene.children.find((o) => o.isHemisphereLight),
  mirror = new T.PerspectiveCamera(),
  flip = new T.Matrix4().makeScale(-1, 1, 1),
  across = new T.Matrix4(),
  inside = new T.Matrix4(), // from the world into the room
  one = new V(1, 1, 1),
  buffer = new T.Vector2(),
  corner = new T.Vector2(),
  pointers = new Map();

export function build() {
  if (root) return;
  root = new T.Group();
  root.position.set(0, HEIGHT, 0);
  // The door looks at the sunset: the sun a little right of its middle.
  root.rotation.y = -(bearing - plan.sun.right);
  root.visible = false;
  scene.add(root);
  // Bare metal (rims on the rack, tools, the engine) mirrors the pass's sky, as the cars' own metal does.
  const steel = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, metalness: 0.85, roughness: 0.34 });
  environment().then((sky) => {
    steel.envMap = sky;
    steel.needsUpdate = true;
  });
  hallParts = buildHall(root, steel);
  for (const [tint, power, far, at] of lightOwn.lamps) {
    const lamp = new T.PointLight(tint, power, far, 2);
    lamp.position.set(...at);
    lamps.push(lamp);
    root.add(lamp);
  }
  // The model hall's key light: a wide, soft cone from high up beside the car (the bench's side,
  // a little behind it), as strong at the floor as at the roof, so the car's shadow falls on the
  // floor beside its other flank and before its nose. The cone looks straight down, so its
  // shadow map can start level under the hall's roof and the roof does not stand in its way; the
  // map is drawn only when something moved (`fresh`).
  key = new T.SpotLight(0xffe6c6, 0, 0, 1.05, 1, 0);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(phone ? 1024 : 2048);
  Object.assign(key.shadow.camera, { near: KEY - 3.45, far: KEY + 0.4 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  key.shadow.radius = phone ? 2 : 3;
  // A weak cool light from the door side, without a shadow: what the key leaves dark keeps its form.
  wash = new T.DirectionalLight(0x9dbcec, 0);
  wash.position.set(-4, 2.5, -6);
  key.visible = wash.visible = false;
  root.add(key, key.target, wash, wash.target);
  // The dark under the car, where little light gets: deepest under the body and at the tyres,
  // fading out half a metre outside the car's outline; lighter and wider when the lift is up.
  under = new T.Mesh(
    new T.PlaneGeometry(1, 1).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: { span: { value: new T.Vector2(4, 7) }, body: { value: new T.Vector2(0.9, 2.1) }, axle: { value: new V(0.72, -1.3, 1.3) }, dark: { value: 0.72 }, soft: { value: 0 }, grip: { value: 1 } },
      vertexShader: `uniform vec2 span;varying vec2 at;
 void main(){at=position.xz*span;gl_Position=projectionMatrix*modelViewMatrix*vec4(at.x,0.,at.y,1.);}`,
      fragmentShader: `varying vec2 at;uniform vec2 body;uniform vec3 axle;uniform float dark,soft,grip;
 void main(){
 vec2 q=abs(at)-(body-.35);
 float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.35;
 float a=dark*pow(1.-smoothstep(-.18-soft,.5+soft*1.6,d),1.5);
 vec2 w=vec2((abs(at.x)-axle.x)*1.3,at.y-(at.y<(axle.y+axle.z)*.5?axle.y:axle.z));
 float tyre=grip*.85*(1.-smoothstep(.1,.5,length(w)));
 gl_FragColor=vec4(.03,.02,.035,1.-(1.-a)*(1.-tyre));
 }`
    })
  );
  under.frustumCulled = false;
  under.renderOrder = -2;
  under.position.set(bay.x, 0.004, bay.z);
  under.rotation.y = -bay.yaw;
  root.add(under);
  // The floor's shine: the room drawn once more from under the floor (see `reflect`), laid over
  // the concrete, stronger at a flat angle and where the cars have polished it.
  picture = new T.FramebufferTexture(4, 4);
  layer = new T.Mesh(
    new T.PlaneGeometry(2 * hall.half, 2 * D).rotateX(-PI / 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { picture: { value: picture }, gloss: { value: 1 }, size: { value: new T.Vector2(1, 1) }, lane: { value: new T.Vector4(bay.x, bay.z, sin(bay.yaw), -cos(bay.yaw)) } },
      vertexShader: `varying vec3 world;varying vec2 at;
 void main(){at=position.xz;vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `varying vec3 world;varying vec2 at;uniform sampler2D picture;uniform vec2 size;uniform vec4 lane;uniform float gloss;
 void main(){
 vec2 u=gl_FragCoord.xy/size;u.x=1.-u.x;
 vec2 o=3.2/size;
 vec3 c=texture2D(picture,u).rgb*.28+(texture2D(picture,u+vec2(o.x,o.y)).rgb+texture2D(picture,u+vec2(-o.x,o.y)).rgb+texture2D(picture,u+vec2(o.x,-o.y)).rgb+texture2D(picture,u-vec2(o.x,o.y)).rgb)*.18;
 float flat_=pow(1.-max(normalize(cameraPosition-world).y,0.),2.6);
 float worn=.5+.5*sin(at.x*1.7+sin(at.y*2.3)*1.3)*cos(at.y*1.3+at.x*.6);
 vec2 off=at-lane.xy;float rolled=exp(-pow((off.x*lane.w-off.y*lane.z)/1.9,2.));
 float a=(.09+.56*flat_)*(.5+.3*worn+.3*rolled)+.05*rolled;
 gl_FragColor=vec4(c,clamp(a*gloss,0.,.8));
 }`
    })
  );
  layer.position.y = 0.006;
  layer.renderOrder = -1;
  root.add(layer);
  root.updateMatrixWorld(true);
  inside.copy(root.matrixWorld).invert();
  listen();
  const asked = new URLSearchParams(location.search).get('hall'); // 'own' or 'far', to compare
  decided = asked === 'own' ? Promise.resolve() : loadHall(asked === 'far' || matchMedia('(pointer: coarse)').matches);
  // The model mirrors its own hall, not the open sky.
  studio().then((cube) => {
    for (const look of model ? model.looks : []) {
      look.envMap = cube;
      look.envMapIntensity = lightModel.mirrored;
      look.needsUpdate = true;
    }
  });
}

// ---- the hall's light as surroundings to mirror ----
// A small room of plain glowing faces, as large as the hall and turned as it stands in the world,
// seen from where the car is: four long soft boxes under the roof, the window bands, the evening
// in the door, dim walls and a dark floor. Made once, when it is known which hall is shown.
export function studio() {
  build();
  return (surround ??= decided.then(() => {
    const box = new T.Scene(),
      turned = new T.Group(),
      here = new T.Group(),
      own = plan === hall,
      [cx, cz] = own ? [0, 0] : plan.at.filter((v, i) => i !== 1),
      { half: W, deep: far } = plan,
      top = own ? 5 : 4,
      made = [],
      face = (w, h, d, x, y, z, r, g, b) => {
        const part = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(r, g, b), toneMapped: false }));
        part.position.set(x, y, z);
        made.push(part);
        here.add(part);
      };
    turned.rotation.y = root.rotation.y;
    here.position.set(-bay.x, -1, -bay.z);
    box.add(turned);
    turned.add(here);
    face(2 * W, 0.1, 2 * far, cx, -0.05, cz, 0.02, 0.017, 0.02);
    face(2 * W, 0.1, 2 * far, cx, top, cz, 0.04, 0.035, 0.038);
    for (const side of [-1, 1]) {
      face(0.1, top, 2 * far, cx + side * W, top / 2, cz, 0.18, 0.15, 0.13);
      face(0.05, 0.8, 1.4 * far, cx + side * (W - 0.12), 2.95, cz, 1.1, 0.9, 0.63);
    }
    face(2 * W, top, 0.1, cx, top / 2, cz + far, 0.16, 0.13, 0.12);
    face(2 * W, top, 0.1, cx, top / 2, cz - far, 0.14, 0.11, 0.1);
    face(door.to - door.from, door.top, 0.1, (door.from + door.to) / 2, door.top / 2, cz - far + 0.12, 1.9, 0.95, 0.5);
    for (const x of [-0.69, -0.23, 0.23, 0.69]) face(0.5, 0.05, 1.5 * far, cx + x * W, top - 0.5, cz, 3.2, 2.95, 2.6);
    const maker = new T.PMREMGenerator(renderer),
      cube = maker.fromScene(box, 0.03, 0.1, 100).texture;
    maker.dispose();
    for (const part of made) {
      part.geometry.dispose();
      part.material.dispose();
    }
    return cube;
  }));
}

// The hall as a model, by its path: a newer file of the same name takes its place. Its meshes,
// colours and pictures stay as they are in the file; the room only sets it in front of its door,
// lets it take and throw the sun's shadow, and gives its materials the hall's own light to mirror
// (`studio`; glTF materials are lit by an environment).
async function loadHall(light) {
  try {
    const loader = new GLTFLoader();
    // Pictures inside the file load as plain images, as the cars' do (fleet.js).
    loader.register((parser) => {
      parser.textureLoader = new T.TextureLoader(parser.options.manager);
      return { name: 'drift_plain_images' };
    });
    // A phone gets the lighter model of the same hall (35 040 triangles instead of 53 362).
    const path = light ? 'assets/lod1/garage/workshop.glb' : 'assets/garage/workshop.glb',
      file = await loader.loadAsync(asset(path)),
      body = file.scene,
      arms = body.getObjectByName('lift'),
      posts = ['lift_posts', 'tag', 'gantry_cables'].map((name) => body.getObjectByName(name)).filter(Boolean);
    if (!arms || !posts.length) throw new Error('the model has no lift');
    body.position.set(modelHall.at[0], 0, modelHall.at[2]);
    body.rotation.y = PI;
    body.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = o.receiveShadow = o.material.name !== 'lit';
      o.material.shadowSide = T.DoubleSide;
    });
    // The lift gets its own copies of the material, because only it is ever cut away.
    const own = (parts, planes) => {
      const copies = new Map();
      for (const part of parts)
        part.traverse((o) => {
          if (!o.isMesh) return;
          if (!copies.has(o.material)) {
            const copy = o.material.clone();
            copy.clippingPlanes = planes;
            copy.clipIntersection = true;
            copies.set(o.material, copy);
          }
          o.material = copies.get(o.material);
        });
    };
    own(posts, cut);
    own([arms], cutArms);
    renderer.localClippingEnabled = true;
    root.add(body);
    const looks = new Set();
    body.traverse((o) => o.isMesh && looks.add(o.material));
    // Its lamps, lanterns and signs glow a little more, to stay bright under the filmic curve.
    for (const look of looks) if (look.name === 'lit') look.emissiveIntensity = lightModel.glow;
    model = { scene: body, lift: arms, looks: [...looks] };
    lay(modelHall, modelSpace, lightModel);
  } catch (e) {
    console.warn('The workshop hall model did not load; the room made in code stays.', e);
  }
}

// Which hall is shown: its own parts, its light, the floor's shine and the side the sun comes from.
function lay(next, air, lit) {
  plan = next;
  walls = air;
  light = lit;
  ({ bay, door } = next);
  pane = next.window || null;
  const own = next === hall;
  hallParts.inner.visible = hallParts.deck.visible = own;
  if (model) model.scene.visible = !own;
  lamps.forEach((lamp, i) => {
    const [tint, power, far, at] = lit.lamps[i];
    lamp.color.set(tint);
    lamp.intensity = power;
    lamp.distance = far;
    lamp.position.set(...at);
  });
  key.visible = lit.key > 0;
  key.intensity = lit.key;
  key.position.set(bay.x + 3.4, KEY, bay.z + 1.6);
  key.target.position.set(bay.x + 3.4, 0, bay.z + 1.6);
  wash.visible = lit.wash > 0;
  wash.intensity = lit.wash;
  hallParts.daylight.color.setScalar(lit.yard);
  under.position.set(bay.x, own ? 0.004 : 0.014, bay.z);
  under.rotation.y = -bay.yaw;
  $('game').classList.toggle('plain', !own); // pass.css: no pink veil at all over the model hall
  layer.position.set(own ? 0 : next.at[0], own ? 0.006 : 0.02, own ? 0 : next.at[2]);
  layer.scale.set(next.half / hall.half, 1, next.deep / hall.deep);
  layer.material.uniforms.lane.value.set(own ? bay.x : 0, own ? bay.z : 0, sin(bay.yaw), -cos(bay.yaw));
  layer.material.uniforms.gloss.value = lit.gloss;
  root.rotation.y = -(bearing - next.sun.right);
  root.updateMatrixWorld(true);
  inside.copy(root.matrixWorld).invert();
  if (car) measureCar(car);
  if (on) {
    dim();
    goal = { ...views.car };
  }
  now = null; // the camera starts anew at its goal
  fresh = 4; // and the sun's shadow is drawn again
}
// Inside, the sky lights less than on the road (how much less is the hall's own matter).
function dim() {
  hemi.intensity = light.sky[0];
  hemi.color.set(light.sky[1]);
  hemi.groundColor.set(light.sky[2]);
  fill.intensity = light.fill;
  renderer.toneMapping = light.tone ? T.ACESFilmicToneMapping : kept.tone;
  renderer.toneMappingExposure = light.tone || kept.exposure;
}

// The car throws a real shadow in the hall (on the road a painted one lies under it, which is
// put away here). Only this flag of its opaque parts is set, and taken back on leaving; looked at
// again whenever the number of its parts changed, as when the workshop fits one.
function cast() {
  let parts = 0;
  car.root.traverse((o) => o.isMesh && parts++);
  if (parts === counted) return;
  counted = parts;
  const painted = new Set();
  if (car.shadows) car.shadows.traverse((o) => painted.add(o));
  car.root.traverse((o) => {
    if (!o.isMesh || o.castShadow || painted.has(o) || o.material.transparent) return;
    o.castShadow = true;
    casting.push(o);
  });
  fresh = 3;
}
function uncast() {
  for (const o of casting) o.castShadow = false;
  casting = [];
  counted = 0;
  if (blob) blob[0].visible = blob[1];
  blob = null;
}

// ---- the camera's hand: drag turns it, pinch and wheel move it nearer ----
function touched() {
  idle = 0;
}
export function orbit(turn = 0, rise = 0, near = 1) {
  goal.turn += turn;
  goal.rise = clamp(goal.rise + rise, -0.04, 0.95);
  zoom = clamp(zoom * near, 0.55, 1.45);
  touched();
}
function listen() {
  const canvas = renderer.domElement,
    spread = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
  canvas.addEventListener('pointerdown', (e) => {
    if (on) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!on || !p) return;
    const before = pointers.size === 2 ? spread() : 0,
      dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 2) orbit(0, 0, before / max(1, spread()));
    else orbit((-dx / canvas.clientWidth) * 4.4, (dy / canvas.clientHeight) * 1.9);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  canvas.addEventListener('wheel', (e) => on && orbit(0, 0, Math.exp(e.deltaY * 0.0011)), { passive: true });
  canvas.addEventListener('dblclick', () => on && focus('car'));
}

// The camera goes to a group of parts; an unknown name shows the whole car. A caller that only
// knows a side (`turn` as the pass's camera counts it, 0 behind the car, and a height) gets the
// whole car from there. Only while the room is open.
export function focus(group = 'car', turn, rise = 0) {
  if (!on) return; // the first look, on coming in, is always the whole car
  goal = { ...(views[group] || views.car) };
  // The same side as the pass's camera would show, mirrored: the room is laid out for the car's right.
  if (!views[group] && Number.isFinite(turn)) Object.assign(goal, { turn: PI - turn, rise: rise + 0.12 });
  // The shorter way round.
  if (now) goal.turn = now.turn + Math.atan2(sin(goal.turn - now.turn), cos(goal.turn - now.turn));
  zoom = 1;
  touched();
}
export function cover(sides) {
  held = sides || null;
  frames = 0;
}
// What the panel hides, measured from the page: a panel at the side or a sheet at the bottom.
function measure() {
  if (held) return freePart(held);
  const panel = $('shop'),
    w = innerWidth,
    h = innerHeight;
  if (!panel || panel.hidden) return freePart();
  // The workshop's screen keeps a stage free for the car; an older panel only covers a side.
  const stage = panel.querySelector('.ws-stage');
  if (stage) {
    const s = stage.getBoundingClientRect();
    if (s.width && s.height) return freePart({ left: s.left / w, right: 1 - s.right / w, top: s.top / h, bottom: 1 - s.bottom / h });
  }
  const r = panel.getBoundingClientRect();
  if (!r.width || !r.height) return freePart();
  if (r.width > 0.7 * w) return freePart({ bottom: clamp((h - r.top) / h, 0, 0.6) });
  return r.left + r.width / 2 < w / 2 ? freePart({ left: clamp(r.right / w, 0, 0.6) }) : freePart({ right: clamp((w - r.left) / w, 0, 0.6) });
}

function measureCar(next) {
  uncast();
  car = next;
  if (next.shadows) {
    blob = [next.shadows, next.shadows.visible];
    next.shadows.visible = false;
  }
  fresh = 4;
  const front = next.wheels.filter((w) => w.front),
    rear = next.wheels.filter((w) => !w.front),
    mean = (list, key) => list.reduce((sum, w) => sum + Math.abs(w[key]), 0) / list.length,
    base = mean(rear, 'z0') + mean(front, 'z0'),
    track = 2 * mean(next.wheels, 'x0');
  size = { base, track, radius: mean(next.wheels, 'y0'), length: base * 1.72, width: track + 0.32, height: 1.28 };
  const u = under.material.uniforms;
  u.body.value.set(size.width / 2, size.length / 2);
  u.span.value.set(size.width + 2.6, size.length + 2.6);
  u.axle.value.set(track / 2, -mean(front, 'z0'), mean(rear, 'z0'));
  views = looks(size);
  // A hall with little room beside the car has its own sides for the looks at the whole car.
  for (const [name, own] of Object.entries(plan.looks || {})) views[name] = { ...views[name], ...own };
}

export function enter(next) {
  build();
  if (on) return next && next !== car && measureCar(next);
  if (next) measureCar(next);
  on = true;
  root.visible = true;
  $('game').classList.add('room'); // pass.css thins the sky's pink veil over the room
  studio().then((cube) => {
    if (on) scene.environment = cube;
  });
  const cam = sunlight.shadow.camera;
  kept = { env: scene.environment, tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, sun: sunlight.intensity, hemi: hemi.intensity, sky: hemi.color.getHex(), ground: hemi.groundColor.getHex(), fill: fill.intensity, auto: renderer.shadowMap.autoUpdate, box: [cam.left, cam.right, cam.top, cam.bottom] };
  // The sun comes through the door and the skylights only, so its shadow is drawn tightly round
  // the hall, and once: nothing that casts one moves.
  dim();
  Object.assign(cam, { left: -14, right: 14, top: 14, bottom: -14 });
  cam.updateProjectionMatrix();
  renderer.shadowMap.autoUpdate = false;
  fresh = 4;
  goal = { ...views.car };
  now = null;
  zoom = 1;
  raised = 0;
  time = idle = sway = frames = 0;
  pointers.clear();
}

export function leave() {
  if (!on) return;
  on = false;
  root.visible = false;
  $('game').classList.remove('room');
  scene.environment = kept.env;
  renderer.toneMapping = kept.tone;
  renderer.toneMappingExposure = kept.exposure;
  uncast();
  hemi.intensity = kept.hemi;
  sunlight.intensity = kept.sun;
  hemi.color.set(kept.sky);
  hemi.groundColor.set(kept.ground);
  fill.intensity = kept.fill;
  const cam = sunlight.shadow.camera;
  [cam.left, cam.right, cam.top, cam.bottom] = kept.box;
  cam.updateProjectionMatrix();
  renderer.shadowMap.autoUpdate = kept.auto;
  renderer.shadowMap.needsUpdate = true;
  camera.clearViewOffset();
  car = null;
}
export const open = () => on;

// The room from under the floor, drawn small into the page's own picture and kept as a texture:
// what the floor mirrors. Mirrored left to right as well, so every face keeps its front.
function reflect() {
  renderer.getDrawingBufferSize(buffer);
  const w = buffer.x >> 1,
    h = buffer.y >> 1,
    ratio = renderer.getPixelRatio();
  if (picture.image.width !== w || picture.image.height !== h) {
    picture.dispose();
    picture = layer.material.uniforms.picture.value = new T.FramebufferTexture(w, h);
  }
  layer.material.uniforms.size.value.copy(buffer);
  across.makeScale(1, -1, 1).setPosition(0, 2 * HEIGHT, 0);
  mirror.matrixWorld.copy(across).multiply(camera.matrixWorld).multiply(flip);
  mirror.matrixWorld.decompose(mirror.position, mirror.quaternion, mirror.scale);
  mirror.scale.copy(one);
  mirror.projectionMatrix.copy(camera.projectionMatrix);
  mirror.projectionMatrix.elements[8] *= -1;
  mirror.projectionMatrixInverse.copy(mirror.projectionMatrix).invert();
  hallParts.low.visible = layer.visible = under.visible = false;
  renderer.setViewport(0, 0, w / ratio, h / ratio);
  renderer.render(scene, mirror);
  renderer.copyFramebufferToTexture(picture, corner);
  renderer.setViewport(0, 0, buffer.x / ratio, buffer.y / ratio);
  hallParts.low.visible = layer.visible = under.visible = true;
}

const spot = new V(),
  eye = new V(),
  ray = new V(),
  level = new T.Quaternion();
export function show(dt, next) {
  if (!on) return;
  if (next && next !== car) measureCar(next);
  if (!car) return;
  time += dt;
  idle += dt;
  if (frames % 30 === 0) cast();
  if (frames++ % 20 === 0) free = measure();
  // The lift and the car on it, level on the floor whatever slope it was parked on.
  raised = ease(raised, goal.lift || 0, 1.7, dt);
  const up = max(0, raised - 0.08);
  if (Math.abs(raised - (goal.lift || 0)) > 0.003) fresh = max(fresh, 2); // the shadows follow the lift
  hallParts.lift.set(raised);
  const dark = under.material.uniforms;
  dark.dark.value = 0.72 - 0.47 * clamp(up, 0, 1);
  dark.soft.value = 0.45 * clamp(up, 0, 1.4);
  dark.grip.value = clamp(1 - up / 0.05, 0, 1);
  if (model) {
    // The model's lift: its arms go up with the car, and they are drawn in to this car's sills,
    // so that their pads stand between the wheels and not in them.
    model.lift.position.y = up;
    model.lift.scale.z = clamp((size.base / 2 - size.radius - 0.05) / plan.pads, 0.55, 1);
  }
  car.root.position.set(bay.x, up, bay.z).applyMatrix4(root.matrixWorld);
  car.root.rotation.set(0, root.rotation.y - bay.yaw, 0);
  if (car.hull) car.root.quaternion.multiply(level.copy(car.hull.quaternion).invert());
  if (car.shadows) car.shadows.position.y -= up;
  // The camera: on its way to the goal, swaying a little when nobody holds it, never past a wall.
  const aspect = camera.aspect,
    fov = lens(aspect);
  if (!now) now = { ...goal, at: [...goal.at], zoom };
  const quick = pointers.size ? 16 : 3.2;
  now.turn = easeAngle(now.turn, goal.turn, quick, dt);
  now.rise = ease(now.rise, goal.rise, quick, dt);
  now.near = ease(now.near, goal.near, 3.2, dt);
  now.zoom = ease(now.zoom, zoom, 9, dt);
  for (let i = 0; i < 3; i++) now.at[i] = ease(now.at[i], goal.at[i], 3.2, dt);
  // Both stay within one turn, so the way between them stays the short one.
  const whole_ = 2 * PI * Math.round(now.turn / (2 * PI));
  now.turn -= whole_;
  goal.turn -= whole_;
  sway = ease(sway, !calm && idle > 2.5 && !pointers.size ? 1 : 0, 1.2, dt);
  const swing = sway * (plan.sway || 1),
    turn = now.turn + swing * 0.17 * sin(time * 0.23),
    rise = now.rise + swing * 0.03 * sin(time * 0.31 + 1),
    from = place(now.at, bay, up),
    dir = direction(turn, rise, bay.yaw),
    whole = fitDistance(size, turn, rise, fov, aspect, free),
    // Never inside the car: at least this far out from what is looked at.
    least = 0.75 + (Math.abs(sin(turn)) * size.width + Math.abs(cos(turn)) * size.length) * 0.5 - Math.hypot(now.at[0], now.at[2]) * 0.8,
    want = max(least, whole * now.near * now.zoom),
    far = reach(from, dir, want, walls),
    // Where a wall stops the camera short, the lens opens instead (by at most 45 %), and the
    // whole car is held in the middle of the free part, whichever end of it is nearer.
    tele = Math.tan((fov * PI) / 360),
    box = extent(size, turn, rise, far),
    all = clamp((now.near * now.zoom - 0.62) / 0.3, 0, 1),
    wide = clamp(max(want / far, all * (needs(box, aspect, free) / tele)), 1, 1.45),
    level_ = Math.hypot(dir[0], dir[2]) || 1,
    side = ((box.left + box.right) / 2) * far * all,
    high = ((box.down + box.up) / 2) * far * all;
  // The point looked at, moved along the camera's own right and up.
  spot
    .set(from[0] + (dir[2] / level_) * side - (dir[0] * dir[1] / level_) * high, from[1] + level_ * high, from[2] - (dir[0] / level_) * side - (dir[2] * dir[1] / level_) * high)
    .applyMatrix4(root.matrixWorld);
  eye.set(from[0] + dir[0] * far, from[1] + dir[1] * far, from[2] + dir[2] * far).applyMatrix4(root.matrixWorld);
  camera.fov = (360 / PI) * Math.atan(tele * wide);
  // The car sits in the middle of the part of the screen the panel leaves free.
  const w = renderer.domElement.clientWidth,
    h = renderer.domElement.clientHeight;
  camera.setViewOffset(w, h, w * (0.5 - free.x), h * (0.5 - free.y), w, h);
  camera.position.copy(eye);
  camera.up.set(0, 1, 0);
  camera.lookAt(spot);
  camera.updateMatrixWorld();
  // The pass's sky round the camera and its sun on the hall; the sun's glare only where the sun
  // is really seen, through the door or the window.
  horizon(spot.set(0, 0, -1.5).applyMatrix4(root.matrixWorld));
  const s = [sin(plan.sun.right), 0.064, -cos(plan.sun.right)],
    c = eye.applyMatrix4(inside),
    t = (-D - c.z) / s[2],
    x = c.x + s[0] * t,
    y = c.y + s[1] * t,
    seen = t > 0 && ((x > door.from && x < door.to && y < door.top) || (pane && x > pane.from && x < pane.to && y > pane.sill && y < pane.top));
  if (!seen) $('light').hidden = true;
  if (model) {
    // The post of the lift that would stand in front of the car is not drawn (garage-view.js).
    const offX = c.x - bay.x,
      offZ = c.z - bay.z,
      gone = plan.post && postHides(size, offX, offZ) ? Math.sign(offX) : 0;
    // Left out: beyond the car's flank on that side (far away when no post is in the way) ...
    cut[0].normal.set(-gone || 1, 0, 0);
    cut[0].constant = gone ? gone * (bay.x + gone * (plan.post - 0.2)) : 1e6;
    // ... and within a metre of the lift's line along the car.
    cut[1].normal.set(0, 0, 1);
    cut[1].constant = -(bay.z + 1);
    cut[2].normal.set(0, 0, -1);
    cut[2].constant = bay.z - 1;
    cutArms[0].normal.copy(cut[0].normal);
    cutArms[0].constant = gone ? gone * bay.x + size.width / 2 + 0.02 : 1e6;
    for (const wall of [...cut, cutArms[0]]) wall.applyMatrix4(root.matrixWorld);
  }
  ray.copy(sunlight.position).sub(sunlight.target.position).transformDirection(camera.matrixWorldInverse);
  for (const paint of car.shiny) paint.uniforms.sun.value.copy(ray);
  // The low quality step has no shadows: the sun would shine through the walls, so it is dimmed
  // there, and that step does without the floor's mirror too.
  const shadows = renderer.shadowMap.enabled;
  if (shadows !== shaded) fresh = 4;
  shaded = shadows;
  sunlight.intensity = kept.sun * (shadows ? light.sun : 0.3);
  if (fresh > 0 && fresh--) renderer.shadowMap.needsUpdate = true;
  layer.visible = shadows;
  if (layer.visible) reflect();
}
