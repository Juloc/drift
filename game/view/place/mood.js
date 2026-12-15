// The mood on the screen: time of day and weather laid over whatever place the game shows (the pass, the meeting
// place, the practice ground or a built place). The numbers come from mood-plan.mjs. The pass's own look (sunset,
// clear) is the default and is not touched at all: every change here is made when a mood is set and taken back
// when it is plain again.
//
//   setMood({ time: 'night', weather: 'rain' })   // or a place file's `mood`
//   setMood(null)                                 // back to what the page's link asked for (or the pass's own)
//   moodFrame(driver)                             // once a picture, after the camera and the sun are set (race.js)
//
// A link can ask for a mood on any place: index.html?time=night|day|sunset|overcast|morning&weather=clear|fog|rain
import { T, V, scene, camera, renderer, sunlight, fill, pavement, radial, $ } from '../world.js';
import { bearing, environment } from '../dome.js';
import { asset } from '../../data/resources.js';
import { plan, rgb } from '../../sim/place/mood-plan.mjs';
import { shadowTex } from '../parts.js';
import { createPassLight } from '../../kit/materials/pass-light.js';

const hemi = scene.children.find((o) => o.isHemisphereLight);
// What the pass looks like untouched, to put back.
const fog0 = scene.fog; // the world's own fog (the evening light brings one of its own while it is on)
const own = {
  fog: scene.fog.color.clone(),
  density: scene.fog.density,
  sky: hemi.color.clone(),
  ground: hemi.groundColor.clone(),
  hemi: hemi.intensity,
  sun: sunlight.color.clone(),
  power: sunlight.intensity,
  fill: fill.color.clone(),
  side: fill.intensity,
  road: pavement.fragmentShader
};
const vec = (c) => new V(...rgb(c));

// The road's own shader with the mood's colours as numbers it can be given: the fog, the low sun's glare, how
// dark and how wet the surface is, and the pool of the headlights. The pass's shader is the same text with the
// sunset's numbers written in.
const road = `varying vec2 u;varying vec3 view;uniform sampler2D tex;
 uniform vec3 mFog;uniform float mDensity;uniform vec3 mGlare;uniform vec3 mTint;uniform float mWet;uniform vec3 mSky;
 uniform vec3 mLampAt;uniform vec3 mLampTo;uniform float mLamp;uniform float mRow;
 void main(){
 vec3 base=pow(texture2D(tex,u).rgb,vec3(.4545));
 float dist=length(view);
 if(abs(u.x-.5)<.0048)base=mix(vec3(.334,.268,.347),base,smoothstep(8.,16.,dist));
 float f=1.-exp(-mDensity*mDensity*dist*dist);
 float stripe=smoothstep(.04,.20,min(u.x,1.-u.x));
 float side=view.x/dist;
 float glare=exp(-pow(abs(side-.336)*3.1,2.))*(.18+.82*smoothstep(3.,23.,dist));
 float waves=sin(u.x*15.+u.y*.45)*.34+sin(u.x*53.)*.11;
 float seams=1.-smoothstep(.0,.017,abs(fract(u.y*2.)-.5));base*=1.-.145*seams;
 vec3 c=base*vec3(1.04,.95,1.025)*(.835+.165*stripe+.052*waves);
 c*=mTint*(1.-.5*mWet);
 vec3 d=view-mLampAt;float along=dot(d,mLampTo);float off=length(d-along*mLampTo);
 float pool=mLamp*smoothstep(.2,2.6,along)*exp(-along*.024)*exp(-(off*off)/((2.3+along*.3)*(2.3+along*.3)));
 c+=(base*2.6+.42)*vec3(1.,.93,.76)*pool*(1.+.5*mWet);
 // the lamps on the rail light the road under them: a pool every eight metres along both edges
 float e0=min(u.x,1.-u.x);float under=pow(.5+.5*cos((u.y*18.-5.)*.7853982),3.);
 c+=mRow*mLamp*vec3(1.,.62,.26)*under*exp(-e0*e0*26.)*(.2+.5*base);
 c+=mGlare*glare*(.94+.17*waves);
 // a wet road mirrors: the sky at a flat angle, the lamps along the rail as streaks, the car's own tail lights
 float graze=smoothstep(3.,40.,dist);
 float ripple=.75+.25*sin(u.y*61.+u.x*9.)*sin(u.x*83.+u.y*7.);
 c+=mSky*mWet*(.07+.42*graze)*ripple;
 float e=min(u.x,1.-u.x);
 float row=pow(.5+.5*cos((u.y*18.-5.)*.7853982),10.);
 c+=mRow*mWet*vec3(1.,.58,.2)*row*exp(-e*4.2)*(.8+.7*ripple);
 float bx=(along+3.4)/1.5;float by=off/1.5;float back=exp(-bx*bx-by*by);
 c+=vec3(.75,.04,.06)*back*(.14*mLamp+.75*mWet)*ripple;
 c+=vec3(.045,.03,.046)*smoothstep(3.,19.,dist)*mTint;
 c=mix(c,mFog,f);
 gl_FragColor=vec4(c,1.);
 }`;
const roadNumbers = {
  mFog: { value: new V() },
  mDensity: { value: 0.0102 },
  mGlare: { value: new V() },
  mTint: { value: new V(1, 1, 1) },
  mWet: { value: 0 },
  mSky: { value: new V() },
  mLampAt: { value: new V() },
  mLampTo: { value: new V(0, 0, -1) },
  mLamp: { value: 0 },
  mRow: { value: 1 } // the pass's lamps on the rail, mirrored in a wet road; a place without them sets 0
};
/** A road material in the mood: another place's own road takes the same numbers (place/scene.js). */
export function moodRoad(material) {
  Object.assign(material.uniforms, roadNumbers);
  material.fragmentShader = road;
  material.needsUpdate = true;
  return material;
}

// The sky of a mood: one of the painted skies (game/assets/sky/sky-*.png, the whole sky as one picture with the
// horizon at half height and the sun or moon SUN_U of the way across; only the one that is needed is loaded), and
// until it has arrived two colours from the horizon up with stars and a disc. It is drawn over the pass's painted
// sunset, whole or as a veil (fog at sunset keeps some of the painting).
const SUN_U = 0.682;
// The pass's mountains and its lake are painted into the sunset (assets/sky/sakura.png); the other skies are sky and
// clouds only. So every mood keeps the same landscape: the painted land is laid over the mood's sky in the mood's
// colours, its dark sides in `hill` and its haze and water in `far`. RIDGE is the line where the painting's land
// ends, traced by hand: across the picture (of 1983) and down from its top (of 793).
const RIDGE = [[0, 352], [60, 348], [130, 345], [195, 330], [250, 348], [370, 326], [430, 345], [455, 337], [520, 347], [600, 340], [715, 300], [800, 335], [860, 360], [930, 350], [1000, 372], [1060, 385], [1190, 360], [1260, 385], [1330, 398], [1400, 400], [1470, 378], [1540, 385], [1700, 347], [1760, 362], [1860, 342], [1935, 323], [1983, 333]];
const ridge = (() => {
  const n = 128,
    data = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * 1983;
    while (k < RIDGE.length - 2 && RIDGE[k + 1][0] < x) k++;
    const [x0, y0] = RIDGE[k],
      [x1, y1] = RIDGE[k + 1],
      y = y0 + ((y1 - y0) * Math.min(1, Math.max(0, (x - x0) / (x1 - x0))));
    data[i] = Math.round((1 - (y + 1) / 793) * 255);
  }
  const t = new T.DataTexture(data, n, 1, T.RedFormat);
  t.magFilter = t.minFilter = T.LinearFilter;
  t.needsUpdate = true;
  return t;
})();
const painted = scene.children.find((o) => o.material?.uniforms?.sky)?.material.uniforms.sky; // dome.js's sunset
const dome = new T.Mesh(
  new T.SphereGeometry(190, 32, 16),
  new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    depthTest: false,
    // mixed over the painted sky, but drawn with the solid things, before the world (a see-through thing would come last)
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    uniforms: { paint: painted || { value: null }, ridge: { value: ridge }, land: { value: 0 }, landTurn: { value: bearing }, hill: { value: new V() }, far: { value: new V() }, sea: { value: 0 }, map: { value: null }, has: { value: 0 }, shade: { value: 1 }, haze: { value: 0 }, turn: { value: bearing }, top: { value: new V() }, low: { value: new V() }, veil: { value: 1 }, stars: { value: 0 }, disc: { value: 0 }, sun: { value: new V(0, 1, 0) }, glow: { value: new V(1, 1, 1) } },
    vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 ray;uniform sampler2D paint;uniform sampler2D ridge;uniform float land;uniform float landTurn;uniform vec3 hill;uniform vec3 far;uniform float sea;uniform sampler2D map;uniform float has;uniform float shade;uniform float haze;uniform float turn;uniform vec3 top;uniform vec3 low;uniform float veil;uniform float stars;uniform float disc;uniform vec3 sun;uniform vec3 glow;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 void main(){
 vec3 d=normalize(ray);
 vec3 c=mix(low,top,smoothstep(-.02,.55,d.y));
 c=mix(c,low*.82,smoothstep(.0,-.3,d.y));
 vec2 g=vec2(atan(d.x,d.z)*40.,d.y*64.);vec2 cell=floor(g);
 float star=step(.985,hash(cell))*smoothstep(.35,.0,length(fract(g)-.5))*smoothstep(.03,.25,d.y);
 c+=stars*star*vec3(.9,.92,1.)*(.4+.6*hash(cell+7.));
 float near=max(dot(d,sun),0.);
 c+=disc*glow*(smoothstep(.9992,.9996,near)+.35*pow(near,40.)+.12*pow(near,6.));
 if(has>.5){vec3 p=texture2D(map,vec2(${SUN_U}+(atan(d.x,-d.z)-turn)/6.2831853,.5+asin(clamp(d.y,-1.,1.))/3.14159265)).rgb*shade;
 c=mix(p,low,haze*smoothstep(.7,.0,d.y));}
 float h=asin(clamp(d.y,-1.,1.));
 if(land>.01){
 // the same two looks into the painting as dome.js: the view towards the sun, and its left half round the rest
 float a=atan(d.x,-d.z)-landTurn;a=atan(sin(a),cos(a));
 float u1=clamp(.695+a/1.26,.001,.999);float v1=.572+(h-.064)/.505;
 float phase=fract(a*2./3.14159265+.137);float u2=.015+.543*(1.-abs(phase*2.-1.));
 float v2=.572+(h-.056+.012*sin(a*3.)+.007*cos(a*5.))/.56;
 float e=max(smoothstep(.27,.38,a),smoothstep(.72,.875,-a));
 vec3 p=mix(texture2D(paint,vec2(u1,clamp(v1,.002,.998))).rgb,texture2D(paint,vec2(u2,clamp(v2,.002,.998))).rgb,e);
 float m=mix(1.-smoothstep(-.012,.006,v1-texture2D(ridge,vec2(u1,.5)).r),1.-smoothstep(-.012,.006,v2-texture2D(ridge,vec2(u2,.5)).r),e);
 float lum=dot(p,vec3(.3,.5,.2));
 vec3 g=mix(hill,far,smoothstep(.34,.68,lum));
 g=mix(g,hill*.85,smoothstep(.13,.36,-h));
 g+=disc*glow*.5*m*(1.-m)*4.*pow(near,3.);
 c=mix(c,g,m*land);
 }
 // a place by the water: the sea to the horizon
 if(sea>.01){
 vec3 water=mix(mix(hill,low,.45),hill*.8,smoothstep(.0,-.22,h));
 c=mix(c,water,sea*smoothstep(.003,-.003,h));
 // far out: ships and cranes as dark shapes on the sea line, one to a slice of the round
 float az=atan(d.x,-d.z)/.085;float id=floor(az);float x=fract(az)-.5;float r=hash(vec2(id,3.));float sil=0.;
 if(r>.62){float len=.2+.25*hash(vec2(id,5.));
 sil=step(abs(x),len)*step(h,.0055)*step(-.001,h);
 sil=max(sil,step(abs(x-len*.6),len*.22)*step(h,.011)*step(0.,h));
 sil=max(sil,step(abs(x+len*.2),.012)*step(h,.016)*step(0.,h));}
 else if(r<.2){sil=step(abs(abs(x)-.1),.012)*step(h,.03)*step(0.,h);
 sil=max(sil,step(abs(h-.03),.0022)*step(abs(x+.08),.3));
 sil=max(sil,step(abs(h-.021),.0016)*step(abs(x),.11));}
 c=mix(c,mix(hill,low,.35),sil*sea*.8);
 }
 gl_FragColor=vec4(c,veil);
 }`
  })
);
dome.renderOrder = -998; // straight after the pass's painted sky
dome.frustumCulled = false;
dome.visible = false;
scene.add(dome);

// A phone gets the cheap shadows: a map of 512 instead of 1024, and the own car alone casts (see shadows()).
const PHONE = globalThis.matchMedia?.('(pointer: coarse)').matches ?? false;
if (PHONE) sunlight.shadow.mapSize.set(512, 512);
// Real shadows on the road: the road's own shader knows no lights, so every piece of road is drawn a second time
// with a material that shows nothing but the shadows cast on it (the sun's, the moon's). The cars cast them too.
const shadeMaterial = new T.ShadowMaterial({ opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
/** Lays the shadows over a piece of road (a mesh with the road's shader). */
export function shadeRoad(mesh) {
  if (mesh.userData.shade) return;
  const shade = new T.Mesh(mesh.geometry, shadeMaterial);
  shade.receiveShadow = true;
  shade.renderOrder = 1;
  mesh.userData.shade = shade;
  mesh.add(shade);
}
// The pass's own pieces of road come and go with the drive, and cars are loaded late: looked for now and then.
function shadows(own) {
  const roads = [],
    discs = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.material === pavement && !o.userData.shade) roads.push(o);
    else if (!PHONE && o.material?.isMeshStandardMaterial && !o.isInstancedMesh && !o.castShadow && !o.material.transparent) o.castShadow = true;
    // the painted disc under a car (fleet.js, motors.js) stands in for the cast shadow: never both at once
    else if (o.material?.map === shadowTex) discs.push(o);
  });
  // a phone: the own car alone casts a shadow
  if (PHONE) own?.traverse((o) => o.isMesh && o.material?.isMeshStandardMaterial && !o.material.transparent && (o.castShadow = true));
  const cast = renderer.shadowMap.enabled && sunlight.castShadow;
  for (const disc of discs) {
    let top = disc;
    while (top && top !== own) top = top.parent;
    disc.visible = !cast || (PHONE && !top); // on a phone only the own car casts
  }
  roads.forEach(shadeRoad);
}

// Headlights: one light for everything that is lit (the hills, the rail, the cars), and the pool on the road in
// the road's shader.
const lamp = new T.SpotLight(0xfff0d0, 0, 70, 0.62, 0.8, 0.9);
lamp.visible = false;
scene.add(lamp, lamp.target);

// Rain: short streaks in a box that goes with the camera; the fall is worked out on the graphics card.
const DROPS = 900,
  BOX = [34, 16, 34];
const rain = (() => {
  const at = new Float32Array(DROPS * 6),
    end = new Float32Array(DROPS * 2);
  let seed = 9173;
  const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < DROPS; i++) {
    const x = rnd() * BOX[0],
      y = rnd() * BOX[1],
      z = rnd() * BOX[2];
    at.set([x, y, z, x, y, z], i * 6);
    end[i * 2 + 1] = 1;
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(at, 3));
  g.setAttribute('end', new T.BufferAttribute(end, 1));
  const lines = new T.LineSegments(
    g,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, eye: { value: new V() }, box: { value: new V(...BOX) }, ink: { value: new V(0.8, 0.84, 0.95) } },
      vertexShader: `attribute float end;uniform float time;uniform vec3 eye;uniform vec3 box;varying float a;
 void main(){vec3 p=position;p.y-=time*17.;p.x+=time*2.2;
 p=mod(p-eye,box)-box*.5;p.y+=end*.55;p.x-=end*.07;
 vec4 v=viewMatrix*vec4(p+eye,1.);a=smoothstep(17.,9.,length(p.xz))*(.25+.2*end);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying float a;uniform vec3 ink;void main(){gl_FragColor=vec4(ink,a);}`
    })
  );
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 5;
  scene.add(lines);
  return lines;
})();

// The painted skies, each loaded when first asked for, and the small cube of reflections made from each for the
// cars' materials (as dome.js makes one from the sunset).
const skies = new Map(),
  cubes = new Map(),
  swapped = new Map(); // material -> the pass's own reflections
let sunsetCube = null;
environment().then((cube) => (sunsetCube = cube));
function sky(p) {
  const u = dome.material.uniforms;
  u.has.value = 0;
  if (!p.image) return reflect(null);
  if (!skies.has(p.image))
    skies.set(
      p.image,
      new T.TextureLoader().load(asset(`assets/sky/sky-${p.image}.png`), (t) => {
        t.wrapS = T.RepeatWrapping;
        t.needsUpdate = true;
        t.ready = true;
        if (now.image === p.image) sky(now);
      })
    );
  const t = skies.get(p.image);
  if (!t.ready) return;
  u.map.value = t;
  u.has.value = 1;
  const key = [p.image, p.shade, p.haze, p.hill, p.far, horizon.kind, horizon.turn].join();
  if (!cubes.has(key)) {
    const room = new T.Scene(),
      around = dome.material.clone();
    Object.assign(around, { blending: T.NormalBlending, depthTest: true });
    for (const k in u) around.uniforms[k].value = u[k].value;
    around.fragmentShader = around.fragmentShader.replace('gl_FragColor=vec4(c,veil);', 'gl_FragColor=vec4(pow(c,vec3(2.2)),1.);');
    const ball = new T.Mesh(new T.SphereGeometry(40, 48, 24), around);
    room.add(ball);
    const maker = new T.PMREMGenerator(renderer);
    cubes.set(key, maker.fromScene(room, 0.02, 0.1, 100).texture);
    maker.dispose();
    ball.geometry.dispose();
    around.dispose();
  }
  reflect(cubes.get(key));
}
// Every material that mirrors the sunset mirrors the mood's sky instead (null: the sunset again).
let mirror = null;
function reflect(cube = mirror) {
  mirror = cube;
  if (!cube) {
    for (const [m, old] of swapped) m.envMap = old;
    swapped.clear();
    return;
  }
  scene.traverse((o) => {
    for (const m of o.material ? [o.material].flat() : [])
      if (m.envMap && m.envMap !== cube && (m.envMap === sunsetCube || swapped.has(m))) {
        if (!swapped.has(m)) swapped.set(m, m.envMap);
        m.envMap = cube;
      }
  });
}

// The cars' front lamps (materials named lamp_front or light_front, fleet.js) glow brightly while headlights are on.
const fronts = new Map(); // material -> its own glow
function headlamps(on) {
  if (!on) {
    for (const [m, old] of fronts) m.emissiveIntensity = old;
    fronts.clear();
    return;
  }
  scene.traverse((o) => {
    for (const m of o.material ? [o.material].flat() : [])
      if (!fronts.has(m) && /^(lamp|light)_front/.test(m.name || '')) {
        fronts.set(m, m.emissiveIntensity);
        m.emissiveIntensity = 2.6;
      }
  });
}

let horizon = { kind: 'ranges' }; // what stands at the horizon: the pass's ranges (turned by `turn`), the sea, or nothing
let asked = null, // what the page's link asks for on every place
  now = plan({}),
  grip = () => {},
  smoke = () => {},
  sunTo = null;

// The evening light of the graphics pack (materials/pass-light.js, unchanged): its sky with the mountain ranges, fixed
// to the world, its sun with shadows, its soft light from sky and ground, its reflections for every lit material and
// its haze. `?light=pack` shows the sunset with it; without the word the painted sunset stays (see docs/MAPS.md for why). While it is on, the painted sky, the
// world's own sun and sky light and the page's sun glare are off, and colours go through the film curve the pack
// was made for (ACES, exposure 1.055).
const paintedSky = scene.children.find((o) => o.material?.uniforms?.sky);
let evening = null,
  eveningWanted = false;
function eveningLight(on) {
  if (on === !!evening) return;
  if (on) {
    evening = createPassLight(T, renderer, scene, { azimuth: bearing - Math.PI / 2, height: 0.141, haze: 0.006 });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = Number(new URLSearchParams(location.search).get('exposure')) || 1.055; // ?exposure= for tuning
  } else {
    evening.dispose();
    evening = null;
    renderer.toneMapping = T.NoToneMapping;
    renderer.toneMappingExposure = 1;
  }
  if (paintedSky) paintedSky.visible = !on;
  $('game').classList.toggle('evening', on);
}

function show(p) {
  now = p;
  const plain = p.plain;
  eveningLight(plain && eveningWanted);
  $('game').classList.toggle('mood', !plain);
  fog0.color.copy(plain ? own.fog : new T.Color(p.fog));
  fog0.density = plain ? own.density : p.density;
  hemi.color.copy(plain ? own.sky : new T.Color(p.sky));
  hemi.groundColor.copy(plain ? own.ground : new T.Color(p.ground));
  hemi.intensity = plain ? own.hemi : p.hemi;
  sunlight.color.copy(plain ? own.sun : new T.Color(p.sun));
  sunlight.intensity = plain ? own.power : p.power;
  fill.color.copy(plain ? own.fill : new T.Color(p.fill));
  fill.intensity = plain ? own.side : p.side;
  if (evening) hemi.intensity = sunlight.intensity = 0; // the evening light has its own sun and sky light
  sunlight.castShadow = !evening;
  shadeMaterial.opacity = p.time === 'night' ? 0.5 : p.rain > 0 || p.time === 'overcast' ? 0.25 : 0.5;
  // The pass's road keeps its own shader while the mood is plain; a built place's road always has the mood's.
  if (plain) {
    if (pavement.fragmentShader !== own.road) {
      pavement.fragmentShader = own.road;
      pavement.needsUpdate = true;
    }
  } else if (pavement.fragmentShader !== road) moodRoad(pavement);
  const n = roadNumbers,
    dark = p.time === 'night' ? 0.36 : p.time === 'overcast' ? 0.9 : 1;
  n.mFog.value.copy(plain ? new V(0.916, 0.639, 0.706) : vec(p.fog));
  n.mDensity.value = plain ? 0.0102 : p.density * 0.93;
  n.mGlare.value.set(...p.glare);
  n.mTint.value.set(dark, dark, p.time === 'night' ? dark * 1.25 : dark);
  n.mWet.value = p.wet;
  n.mSky.value.copy(vec(p.low)).multiplyScalar(p.time === 'night' ? 1.6 : 0.75);
  n.mLamp.value = p.lamps;
  const u = dome.material.uniforms,
    kept = p.time === 'sunset'; // the painted sunset stays under a veil
  dome.visible = !plain;
  u.top.value.copy(vec(p.top));
  u.low.value.copy(vec(p.low));
  u.veil.value = kept && !p.image ? p.veil : 1;
  u.stars.value = p.stars;
  u.disc.value = kept ? 0 : p.disc;
  u.glow.value.copy(vec(p.sun));
  sunTo = kept && !p.image ? null : new V(Math.sin(bearing), p.lift, -Math.cos(bearing)).normalize();
  if (sunTo) u.sun.value.copy(sunTo);
  u.hill.value.copy(vec(p.hill));
  u.far.value.copy(vec(p.far));
  u.land.value = horizon.kind === 'ranges' && u.veil.value === 1 && u.paint.value ? 1 : 0;
  u.sea.value = horizon.kind === 'sea' ? 1 : 0;
  u.landTurn.value = horizon.turn ?? bearing;
  u.shade.value = p.shade;
  u.haze.value = p.haze;
  sky(p);
  lamp.visible = p.lamps > 0;
  lamp.intensity = 60 * p.lamps;
  headlamps(p.lamps > 0);
  rain.visible = p.rain > 0;
  grip(p.grip);
  smoke(plain ? 1 : p.smoke);
  return p;
}

/** What the page's link asks for (`time`, `weather`, `season`), and the hooks: `grip` tells the physics (dynamics' setGrip), `smoke` how bright tyre smoke is. */
export function startMood(query, hooks = {}) {
  grip = hooks.grip || grip;
  smoke = hooks.smoke || smoke;
  const time = query.get('time'),
    weather = query.get('weather'),
    season = query.get('season');
  asked = time || weather || season ? { time, weather, season } : null;
  eveningWanted = query.get('light') === 'pack';
  return show(plan(asked || {}));
}
/**
 * Sets a mood; what the link asked for wins over a place's own, word by word. Null: back to the link's (or the pass's
 * own). `far`: what stands at the horizon of the place, { kind: 'ranges' | 'sea' | 'none', turn } (the pass's ranges
 * where they are when it is left out).
 */
export function setMood(mood, far = { kind: 'ranges' }) {
  const m = { ...(mood || {}) };
  for (const k in asked || {}) if (asked[k]) m[k] = asked[k];
  horizon = far;
  return show(plan(m));
}
/** The numbers of the mood that is shown. */
export const mood = () => now;
// ?stats=1: the last picture's draw calls and triangles, where a test can read them
if (new URLSearchParams(location.search).get('stats')) globalThis.moodProbe = () => ({ mood: now, draw: renderer.info.render.calls + ' calls, ' + renderer.info.render.triangles + ' triangles, ' + probe.ms.toFixed(1) + ' ms a picture' });
const probe = { on: !!new URLSearchParams(location.search).get('stats'), ms: 0, last: 0 };
/** Thinner fog than the mood's, for a look from far away (the road's own fog too); the next setMood() puts it back. */
export function thin(density) {
  fog0.density = Math.min(fog0.density, density);
  roadNumbers.mDensity.value = Math.min(roadNumbers.mDensity.value, density);
}
/** Whether the road mirrors a row of lamps on the rail when it is wet (the pass has one; 0 for a place without). */
export const lampRow = (k) => (roadNumbers.mRow.value = k);

/** Once a picture, after the camera and the pass's sun are set: the sky, the sun's height, the headlights, the rain. */
let tick = 0;
const keepShadows = !!new URLSearchParams(location.search).get('shadows');
export function moodFrame(car) {
  if (tick % 90 === 0) shadows(car?.car?.root);
  // ?shadows=1 keeps the shadows on where the game would switch them off for a slow machine (race.js does after 90
  // slow pictures): for a test picture on a machine that draws without a graphics card.
  if (keepShadows && !renderer.shadowMap.enabled) {
    renderer.shadowMap.enabled = true;
    scene.traverse((o) => { for (const m of o.material ? [o.material].flat() : []) m.needsUpdate = true; });
  }
  if (probe.on) {
    const t = performance.now();
    if (probe.last) probe.ms += (t - probe.last - probe.ms) * 0.1;
    probe.last = t;
  }
  if (evening && car) evening.follow(car.pos);
  if (now.plain) return void tick++;
  if (++tick % 90 === 0) {
    if (mirror) reflect(); // a car that was loaded since mirrors the mood's sky too
    if (now.lamps) headlamps(true);
  }
  dome.position.copy(camera.position);
  if (sunTo) {
    sunlight.position.copy(sunlight.target.position).addScaledVector(sunTo, 60);
    $('light').hidden = true;
  }
  if ((now.lamps || now.wet) && car) {
    const sn = Math.sin(car.heading),
      cs = Math.cos(car.heading);
    lamp.position.set(car.pos.x + sn * 1.2, car.pos.y + 0.75, car.pos.z - cs * 1.2);
    lamp.target.position.set(car.pos.x + sn * 16, car.pos.y - 0.4, car.pos.z - cs * 16);
    lamp.target.updateMatrixWorld();
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    roadNumbers.mLampAt.value.copy(lamp.position).applyMatrix4(camera.matrixWorldInverse);
    roadNumbers.mLampTo.value.set(sn, 0, -cs).transformDirection(camera.matrixWorldInverse);
  }
  if (now.rain) {
    const u = rain.material.uniforms;
    u.time.value = (performance.now() / 1000) % 1000;
    u.eye.value.copy(camera.position);
  }
}
