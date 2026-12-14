// The cars' materials in three.js: what a car mirrors (one small cube of surroundings per place, made in code),
// and the paint, glass, lamp, metal and rubber materials built from the figures of carlook.js.
// A car's materials never use the scene's environment: the world is lit as before.
import { T, V, renderer, scene } from './world.js';
import { bearing } from './dome.js';
import { recipes, lamps, figures, paintColour, edgeColour, paints, finishes } from './carlook.js';
import { createDriftMaterial } from './materials/drift-materials.js';

// What a car mirrors is not the sky picture: a mirror needs light and dark where a body has its shape. The
// pass: dark road and hills below, a bright band of evening sky over the ridge (warm towards the sun, cool
// away from it), a dim high sky, the sun as one hot spot. The hall: a dark roof with strips of warm light, dim
// walls, the bright door.
const places = {
  pass: `float h=d.y,to=.5+.5*dot(normalize(d.xz+1e-5),sun.xz);
 float a=atan(d.x,d.z),ridge=.035+.02*sin(a*5.)+.012*sin(a*11.+1.3)+.008*sin(a*23.);
 vec3 ground=mix(vec3(.018,.017,.022),vec3(.075,.062,.066),smoothstep(-.7,-.03,h));
 vec3 hills=mix(vec3(.03,.032,.045),vec3(.05,.04,.05),to);
 vec3 band=mix(vec3(.95,1.02,1.3),vec3(2.5,1.9,1.42),to*to);
 vec3 high=mix(vec3(.42,.44,.66),vec3(.13,.14,.26),smoothstep(.15,.9,h));
 vec3 sky=mix(band,high,smoothstep(ridge,ridge+.42,h));
 vec3 c=mix(ground,hills,smoothstep(-.03,.0,h));
 c=mix(c,sky,smoothstep(ridge-.008,ridge+.012,h));
 float s=max(dot(d,normalize(sun+vec3(0.,.1,0.))),0.);
 c+=vec3(14.,9.,5.)*pow(s,220.)+vec3(1.3,.7,.36)*pow(s,10.);`,
  room: `float h=d.y;
 vec3 c=mix(vec3(.05,.045,.045),vec3(.16,.13,.115),smoothstep(-.9,-.05,h));
 vec3 wall=mix(vec3(.3,.24,.2),vec3(.1,.085,.08),smoothstep(.0,.5,h));
 c=mix(c,wall,smoothstep(-.04,.02,h));
 c=mix(c,vec3(.035,.032,.034),smoothstep(.42,.6,h));
 if(h>.3){vec2 p=d.xz/h;float along=smoothstep(2.3,1.9,abs(p.y));
  float strips=smoothstep(.2,.13,abs(p.x-.75))+smoothstep(.2,.13,abs(p.x+.75))+smoothstep(.14,.08,abs(p.x));
  c+=vec3(7.5,6.6,5.3)*strips*along;}
 float door=smoothstep(.5,.4,abs(d.x/max(d.z,.001)))*step(0.,d.z)*smoothstep(.36,.3,h)*smoothstep(-.05,.0,h);
 c=mix(c,vec3(1.9,1.25,.9),door);`
};
const made = new Map();
/** The cube of surroundings of a place ('pass' or 'room'), made once. */
export function surroundings(name) {
  if (made.has(name)) return made.get(name);
  const room = new T.Scene(),
    around = new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { sun: { value: new V(Math.sin(bearing), 0.064, -Math.cos(bearing)).normalize() } },
      vertexShader: `varying vec3 ray;
 void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 ray;uniform vec3 sun;
 void main(){vec3 d=normalize(ray);
 ${places[name]}
 gl_FragColor=vec4(c,1.);}`
    }),
    ball = new T.Mesh(new T.SphereGeometry(40, 48, 24), around);
  room.add(ball);
  const maker = new T.PMREMGenerator(renderer),
    cube = maker.fromScene(room, 0, 0.1, 100).texture;
  maker.dispose();
  ball.geometry.dispose();
  around.dispose();
  made.set(name, cube);
  return cube;
}

// Every material of a car is kept here with its own share, so that a place can change what all cars mirror.
const tended = new Map();
let now = null;
function current() {
  return (now ??= { env: scene.environment || surroundings('pass'), level: 1 });
}
function tend(material, share) {
  const { env, level } = current();
  tended.set(material, share);
  material.envMap = env;
  material.envMapIntensity = share * level;
  return material;
}
/**
 * The place the cars stand in: 'pass', 'room', or the place's own cube: ambience({ env, level }).
 * `env` is a cube texture from PMREMGenerator; `level` scales how strongly the cars mirror it (1 for the pass).
 * A place that lights the whole scene (scene.environment) is taken as it is; the cubes made here stand in until then.
 */
export function ambience(place = 'pass') {
  now = typeof place === 'string' ? { env: scene.environment || surroundings(place), level: place === 'room' ? 0.9 : 1 } : { env: place.env, level: place.level ?? 1 };
  for (const [material, share] of tended) {
    material.envMap = now.env;
    material.envMapIntensity = share * now.level;
  }
}

const linear = (c) => [c.r, c.g, c.b];
// Glass and lenses: what lies behind is dimmed by the pane, and the pane's own gloss is laid over it in full
// (plain transparency would dim the reflection with the pane).
function pane(material, opacity) {
  Object.assign(material, { transparent: true, opacity, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  if ('transmission' in material) material.transmission = 0; // light through glass would draw the whole world a second time in every frame
  return material;
}

/**
 * A car's paint in its own colour, from the owner's paint module: one material for the whole car, which the
 * tuning parts take as well (car.paint). `detail` false gives the stand-in for the cars one does not drive.
 * Never clone it: a clone loses the module's shader.
 */
export function paint(key, colour, detail = true, from = null) {
  const which = paints[key] || 'pearl',
    r = recipes[which],
    tint = new T.Color().setRGB(...paintColour(which, linear(colour))),
    side = from ? from.side : T.DoubleSide,
    name = from?.name || 'paint';
  const material = detail
    ? createDriftMaterial(T, which, { color: tint, tint: new T.Color().setRGB(...edgeColour(which, linear(colour))), amount: r.amount, name })
    : new T.MeshStandardMaterial({ color: tint, metalness: r.far.metalness, roughness: r.far.roughness, name });
  material.side = side;
  // race.js and the workshop room hand every paint the sun's direction (the old paint shader needed it): kept, unused.
  material.uniforms = { sun: { value: new V() } };
  return tend(material, r.env);
}
/**
 * A finish of the paint module for a tuning part or a rim: finish('carbon'), finish('brushed', { color }),
 * finish('titanium', { end }), finish('metallic', { color }). It mirrors what the cars mirror. One per look; never clone it.
 */
export function finish(kind, options = {}) {
  if (!finishes.includes(kind)) throw new RangeError('Unknown finish ' + kind);
  return tend(createDriftMaterial(T, kind, options), options.env ?? 1);
}
/** A window of its own (the packed cars, and panes cut out of a shared black). */
export function glass(opacity = 0.78, side = T.DoubleSide) {
  const r = recipes.glass;
  return tend(pane(new T.MeshStandardMaterial({ color: new T.Color().setRGB(...r.tint), metalness: 0, roughness: r.roughness, side }), opacity), r.env);
}

/**
 * Treats one material of a whole model as its kind (carlook.js) and returns it: the file's material with new
 * figures, or the car's paint. `car` collects what the game drives: car.shiny (paints), car.lamps (tail lamps).
 */
export function dress(src, role, key, car, detail = true) {
  if (role === 'paint' && !src.map) {
    const made = paint(key, src.color, detail, src);
    car.shiny.push(made);
    return made;
  }
  const f = figures(role === 'paint' ? 'trim' : role, { roughness: src.roughness, opacity: src.opacity }); // a paint with a picture keeps the picture
  if (f) {
    if (f.roughness !== undefined) src.roughness = f.roughness;
    if (f.metalness !== undefined) src.metalness = f.metalness;
    if (role === 'glass') {
      src.color.setRGB(...recipes.glass.tint);
      src.metalness = 0;
      pane(src, f.opacity);
    } else if (role === 'lens') pane(src, f.opacity);
    else if (src.transmission) pane(src, Math.max(0.3, src.opacity));
    return tend(src, f.env);
  }
  const rear = role.startsWith('lamp_rear'),
    l = rear ? lamps.rear : lamps.front;
  if (role === 'marker') {
    src.emissiveIntensity = lamps.marker.idle;
    return tend(src, 1);
  }
  if (role.endsWith('_inner')) {
    // what sits behind the lens: it is lit
    src.emissiveMap ??= src.map;
    src.emissive.setRGB(...l.colour);
    if (rear) car.lamps.push(src);
    else src.emissiveIntensity = l.inner;
    return tend(src, 1.1);
  }
  // the lens: glossy glass over the lamp, glowing in its own picture or in the lamp's colour
  src.roughness = l.roughness;
  src.metalness = Math.min(src.metalness, 0.1);
  src.emissiveMap ??= src.map;
  const clear = src.transparent || src.transmission;
  if (clear) {
    if (!src.map) src.color.setRGB(...(rear && Math.max(src.color.r, src.color.g, src.color.b) < 0.05 ? [0.03, 0.004, 0.004] : rear ? l.lens : l.lens));
    pane(src, Math.min(l.opacity[1], Math.max(l.opacity[0], src.opacity)));
  }
  if (src.emissiveMap) src.emissive.setRGB(1, 1, 1);
  else src.emissive.setRGB(...l.colour).multiplyScalar(rear ? 0.5 : 1);
  if (rear) car.lamps.push(src);
  else src.emissiveIntensity = src.emissiveMap ? 0.55 : l.idle;
  return tend(src, l.env);
}

// ---- the car on the ground: shadows, and its lamps' light on the road ----

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}
let underTex, spotTex, poolTex;
// The dark under a car: a soft-edged box, darkest along the middle (drawn as the blurred shadow of a box off the canvas).
const under = () =>
  (underTex ??= canvasTexture(64, 128, (g) => {
    g.shadowColor = '#000';
    g.shadowBlur = 16;
    g.shadowOffsetX = 200;
    g.fillStyle = '#000';
    for (let pass = 0; pass < 2; pass++) g.fillRect(16 - 200, 20, 32, 88);
  }));
const spot = () =>
  (spotTex ??= canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, '#fff');
    r.addColorStop(0.35, '#ffffff8c');
    r.addColorStop(1, '#fff0');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  }));
// The pool of a pair of head lamps on the road: two long lobes, brightest a little ahead of the car.
const pool = () =>
  (poolTex ??= canvasTexture(128, 256, (g) => {
    g.globalCompositeOperation = 'lighter';
    for (const x of [50, 78]) {
      g.save();
      g.translate(x, 150);
      g.scale(0.5, 1.3);
      const r = g.createRadialGradient(0, 14, 0, 0, 0, 80);
      r.addColorStop(0, '#ffffffc0');
      r.addColorStop(0.3, '#ffffff60');
      r.addColorStop(1, '#fff0');
      g.fillStyle = r;
      g.fillRect(-128, -128, 256, 256);
      g.restore();
    }
  }));
function flat(parent, map, w, l, x, y, z, more) {
  const mesh = new T.Mesh(new T.PlaneGeometry(w, l), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, ...more }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set(x, y, z);
  mesh.renderOrder = 1;
  parent.add(mesh);
  return mesh;
}
/**
 * Sets a car on the ground: its meshes cast and take the sun's shadow, a dark lies right under the body and under
 * each tyre, and the tail lamps shine on the road behind (brighter with the brake: the plane is one of car.lights).
 * car: { hull, body, shadows, wheels, lights };  size: [to the nose, to the tail, half width] from cars.js.
 */
export function settle(car, [nose, tail, half]) {
  for (const group of [car.hull, ...car.wheels.map((w) => w.pivot)])
    group.traverse((o) => {
      if (!o.isMesh || o.isSprite) return;
      o.castShadow = true;
      o.receiveShadow = ![o.material].flat().some((m) => m.transparent);
    });
  const track = Math.max(...car.wheels.map((w) => Math.abs(w.x0)));
  const dark = flat(car.shadows, under(), (track + 0.34) * 2 * 1.45, (nose + tail) * 1.3, 0, 0.03, (tail - nose) / 2, { opacity: 0.78 });
  dark.userData.alpha = 0.78;
  for (const w of car.wheels) {
    const patch = flat(car.shadows, spot(), 0.52, w.y0 * 2.7, w.x0, 0.034, w.z0, { color: 0x000000, opacity: 0.85 });
    patch.userData.alpha = 0.85;
  }
  const red = flat(car.shadows, spot(), half * 3.6, 2.6, 0, 0.036, tail + 0.75, { color: new T.Color().setRGB(0.5, 0.02, 0.012), blending: T.AdditiveBlending, opacity: 0.38 });
  car.lights.push(red);
  return car;
}

/**
 * The head lamps at night: headlights(car, true) gives the car two visible cones, a pool of light on the road and,
 * for the car one drives (`real`), one spot light that truly lights road, rail and trees. headlights(car, false) puts
 * them out. Made at the first call; the spot light stays in the scene afterwards (dark), so nothing is compiled twice.
 */
export function headlights(car, on = true, real = true) {
  if (!car.beams) {
    if (!on) return;
    const size = car.size || [2.1, 2.2, 0.9],
      x = size[2] * 0.66,
      y = 0.62,
      z = -size[0] + 0.12,
      group = new T.Group();
    car.hull.add(group);
    const cone = new T.ConeGeometry(1, 1, 20, 1, true);
    cone.translate(0, -0.5, 0);
    cone.rotateX(Math.PI / 2); // the tip at the lamp, opening towards -z
    const fade = [];
    for (let i = 0; i < cone.attributes.position.count; i++) fade.push(...Array(3).fill(Math.max(0, 1 + cone.attributes.position.getZ(i)) ** 2));
    cone.setAttribute('color', new T.Float32BufferAttribute(fade, 3));
    const haze = new T.MeshBasicMaterial({ color: new T.Color().setRGB(1, 0.86, 0.62), vertexColors: true, transparent: true, opacity: 0.085, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide });
    for (const side of [-1, 1]) {
      const beam = new T.Mesh(cone, haze);
      beam.position.set(side * x, y, z);
      beam.scale.set(1.5, 0.75, 9);
      beam.rotation.x = -0.035;
      group.add(beam);
      const core = new T.Sprite(new T.SpriteMaterial({ map: spot(), color: new T.Color().setRGB(1, 0.9, 0.72), blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0.9 }));
      core.position.set(side * x, y, z - 0.04);
      core.scale.setScalar(0.55);
      group.add(core);
    }
    const lit = flat(car.shadows, pool(), 7.5, 17, 0, 0.04, -size[0] - 8.2, { color: new T.Color().setRGB(1, 0.84, 0.6), blending: T.AdditiveBlending, opacity: 0.3 });
    let lamp = null;
    if (real) {
      lamp = new T.SpotLight(new T.Color().setRGB(1, 0.86, 0.66), 0, 55, 0.5, 0.75, 1.1);
      lamp.position.set(0, y + 0.1, z);
      lamp.target.position.set(0, -0.6, z - 14);
      car.hull.add(lamp, lamp.target);
    }
    car.beams = { group, lit, lamp };
  }
  const { group, lit, lamp } = car.beams;
  group.visible = lit.visible = on;
  if (lamp) lamp.intensity = on ? 260 : 0;
}
