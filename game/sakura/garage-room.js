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
//
// The picture is in garage-parts.js, the numbers of the camera in garage-view.js. The room stands
// high above the pass, out of the camera's reach from the road, so neither place is ever drawn
// in the other. Nothing here touches a car's model or its materials: the car is only set down,
// and its paint is told where the sun is, as on the road.
import { T, V, PI, sin, cos, min, max, clamp, scene, camera, renderer, sunlight, fill, $ } from './world.js';
import { horizon, environment, bearing } from './dome.js';
import { hall, reach, lens, freePart, fitDistance, extent, needs, looks, direction, place, ease, easeAngle } from './garage-view.js';
import { buildHall } from './garage-parts.js';

const HEIGHT = 300, // metres above the pass's origin
  SUN = hall.sun.right,
  { bay, deep: D, door, window: pane } = hall,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let root = null,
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
  root.rotation.y = -(bearing - SUN);
  root.visible = false;
  scene.add(root);
  // Bare metal (rims on the rack, tools, the engine) mirrors the pass's sky, as the cars' own metal does.
  const steel = new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide, metalness: 0.85, roughness: 0.34 });
  environment().then((sky) => {
    steel.envMap = sky;
    steel.needsUpdate = true;
  });
  hallParts = buildHall(root, steel);
  // Three lamps light the room besides the sun: the work lamp over the lift, the neon sign, the bench.
  for (const [tint, power, at, far] of [
    [0xffc48a, 48, [0.6, 3.4, 0.1], 15],
    [0xff5fa0, 22, [-3.5, 2.7, 4.0], 11],
    [0xffb86a, 17, [2.3, 2.6, 3.2], 10]
  ]) {
    const lamp = new T.PointLight(tint, power, far, 2);
    lamp.position.set(...at);
    root.add(lamp);
  }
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
      uniforms: { picture: { value: picture }, size: { value: new T.Vector2(1, 1) }, lane: { value: new T.Vector4(bay.x, bay.z, sin(bay.yaw), -cos(bay.yaw)) } },
      vertexShader: `varying vec3 world;varying vec2 at;
 void main(){at=position.xz;vec4 p=modelMatrix*vec4(position,1.);world=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`,
      fragmentShader: `varying vec3 world;varying vec2 at;uniform sampler2D picture;uniform vec2 size;uniform vec4 lane;
 void main(){
 vec2 u=gl_FragCoord.xy/size;u.x=1.-u.x;
 vec2 o=5./size;
 vec3 c=texture2D(picture,u).rgb*.28+(texture2D(picture,u+vec2(o.x,o.y)).rgb+texture2D(picture,u+vec2(-o.x,o.y)).rgb+texture2D(picture,u+vec2(o.x,-o.y)).rgb+texture2D(picture,u-vec2(o.x,o.y)).rgb)*.18;
 float flat_=pow(1.-max(normalize(cameraPosition-world).y,0.),2.6);
 float worn=.5+.5*sin(at.x*1.7+sin(at.y*2.3)*1.3)*cos(at.y*1.3+at.x*.6);
 vec2 off=at-lane.xy;float rolled=exp(-pow((off.x*lane.w-off.y*lane.z)/1.9,2.));
 float a=(.09+.56*flat_)*(.5+.3*worn+.3*rolled)+.05*rolled;
 gl_FragColor=vec4(c,clamp(a,0.,.8));
 }`
    })
  );
  layer.position.y = 0.006;
  layer.renderOrder = -1;
  root.add(layer);
  root.updateMatrixWorld(true);
  inside.copy(root.matrixWorld).invert();
  listen();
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
  car = next;
  const front = next.wheels.filter((w) => w.front),
    rear = next.wheels.filter((w) => !w.front),
    mean = (list, key) => list.reduce((sum, w) => sum + Math.abs(w[key]), 0) / list.length,
    base = mean(rear, 'z0') + mean(front, 'z0'),
    track = 2 * mean(next.wheels, 'x0');
  size = { base, track, radius: mean(next.wheels, 'y0'), length: base * 1.72, width: track + 0.32, height: 1.28 };
  views = looks(size);
}

export function enter(next) {
  build();
  if (next) measureCar(next);
  if (on) return;
  on = true;
  root.visible = true;
  $('game').classList.add('room'); // pass.css thins the sky's pink veil over the room
  const cam = sunlight.shadow.camera;
  kept = { sun: sunlight.intensity, hemi: hemi.intensity, sky: hemi.color.getHex(), ground: hemi.groundColor.getHex(), fill: fill.intensity, auto: renderer.shadowMap.autoUpdate, box: [cam.left, cam.right, cam.top, cam.bottom] };
  // Inside, the sky lights less; the sun comes through the door and the skylights only, so its
  // shadow is drawn tightly round the hall, and once: nothing that casts one moves.
  hemi.intensity = 0.34;
  hemi.color.set(0xdcc6ff);
  hemi.groundColor.set(0x86609e);
  fill.intensity = 0.16;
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
  hallParts.low.visible = layer.visible = false;
  renderer.setViewport(0, 0, w / ratio, h / ratio);
  renderer.render(scene, mirror);
  renderer.copyFramebufferToTexture(picture, corner);
  renderer.setViewport(0, 0, buffer.x / ratio, buffer.y / ratio);
  hallParts.low.visible = layer.visible = true;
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
  if (frames++ % 20 === 0) free = measure();
  // The lift and the car on it, level on the floor whatever slope it was parked on.
  raised = ease(raised, goal.lift || 0, 1.7, dt);
  const up = max(0, raised - 0.08);
  hallParts.lift.set(raised);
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
  const turn = now.turn + sway * 0.17 * sin(time * 0.23),
    rise = now.rise + sway * 0.03 * sin(time * 0.31 + 1),
    from = place(now.at, bay, up),
    dir = direction(turn, rise, bay.yaw),
    whole = fitDistance(size, turn, rise, fov, aspect, free),
    // Never inside the car: at least this far out from what is looked at.
    least = 0.75 + (Math.abs(sin(turn)) * size.width + Math.abs(cos(turn)) * size.length) * 0.5 - Math.hypot(now.at[0], now.at[2]) * 0.8,
    want = max(least, whole * now.near * now.zoom),
    far = reach(from, dir, want),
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
  const s = [sin(SUN), 0.064, -cos(SUN)],
    c = eye.applyMatrix4(inside),
    t = (-D - c.z) / s[2],
    x = c.x + s[0] * t,
    y = c.y + s[1] * t,
    seen = t > 0 && ((x > door.from && x < door.to && y < door.top) || (x > pane.from && x < pane.to && y > pane.sill && y < pane.top));
  if (!seen) $('light').hidden = true;
  ray.copy(sunlight.position).sub(sunlight.target.position).transformDirection(camera.matrixWorldInverse);
  for (const paint of car.shiny) paint.uniforms.sun.value.copy(ray);
  // The low quality step has no shadows: the sun would shine through the walls, so it is dimmed
  // there, and that step does without the floor's mirror too.
  const shadows = renderer.shadowMap.enabled;
  if (shadows !== shaded) fresh = 4;
  shaded = shadows;
  sunlight.intensity = kept.sun * (shadows ? 1 : 0.3);
  if (fresh > 0 && fresh--) renderer.shadowMap.needsUpdate = true;
  layer.visible = shadows;
  if (layer.visible) reflect();
}
