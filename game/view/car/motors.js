import { T, V, PI, sin, cos, abs, max, mix, color, scene, glow, N } from '../world.js';
import { part, shadowTex } from '../parts.js';
import { packedKind, lamps as lampFigures } from './carlook.js';
import { paint, glass, settle, head } from './carshine.js';
// Static geometry is converted from both supplied glTF scenes at build time.

function decode(s, Type) {
  let bin = atob(s),
    a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Type(a.buffer);
}
// The study's own paint shader. The cars are painted by carshine.js now; this stays for whoever still asks for it.
function enamel(tint, glass = false) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: glass,
    depthWrite: !glass,
    uniforms: {
      tint: { value: color(tint).convertLinearToSRGB() },
      glass: { value: glass },
      sun: { value: new V(0.6, 0.32, -0.75) }
    },
    vertexShader: `varying vec3 n,v,loc;
 void main(){vec4 p=modelViewMatrix*vec4(position,1.);loc=position;n=normalMatrix*normal;v=-p.xyz;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec3 n,v,loc;uniform vec3 tint,sun;uniform bool glass;
 void main(){vec3 N=normalize(n),V=normalize(v);if(dot(N,V)<0.)N=-N;
 vec3 R=reflect(-V,N),L=normalize(sun);
 float h=R.y,light=max(dot(N,L),0.),f=pow(1.-abs(dot(N,V)),3.);
 float ridges=.035+.018*sin(12.*R.x)+.05*cos(10.*R.z)+.018*sin(24.*R.x+14.*R.z);
 vec3 env=mix(vec3(.135,.078,.147),vec3(.44,.237,.34),smoothstep(-.76,-.17,h));
 env=mix(env,vec3(.20,.139,.26),smoothstep(-.125,-.066,h));
 env=mix(env,vec3(1.,.559,.338),smoothstep(ridges-.025,ridges+.02,h));
 env=mix(env,vec3(.843,.378,.543),smoothstep(.064,.38,h));
 env=mix(env,vec3(.388,.362,.61),smoothstep(.24,.94,h));
 float spec=pow(max(0.,dot(R,L)),29.);
 vec3 c=tint*(vec3(.45,.34,.48)+vec3(.48,.39,.31)*smoothstep(-.1,.88,N.y)+vec3(.36,.22,.11)*light);
 c+=env*(.185+.26*f+.16*max(N.y,0.))*(1.12-.69*tint);
 c+=vec3(1.,.68,.37)*(spec*.9+.24*pow(light,6.));
 c+=vec3(.082,.045,.093)*smoothstep(.3,.84,loc.y);
 c*=.64+.36*smoothstep(.03,.52,loc.y);
 if(glass)c=vec3(.04,.045,.11)+env*(.28+f*.42)+vec3(.88,.52,.33)*spec*.67;
 gl_FragColor=vec4(c,glass?.61+f*.25:1.);
 }`
  });
}
function importVehicle(model, data) {
  const bm = !!model,
    root = new T.Group(),
    body = new T.Group(),
    hull = new T.Group(),
    wheels = [],
    lights = [],
    lamps = [],
    heads = { heads: [] },
    shiny = [];
  scene.add(root);
  root.add(body);
  const shadows = new T.Group(),
    steeringWheel = new T.Group();
  const cabin = new T.Group();
  body.add(hull, shadows, cabin);
  cabin.add(steeringWheel);
  steeringWheel.position.copy(bm ? new V(-0.357, 0.837, -0.162) : new V(0.3668, 0.759, -0.3));
  let cache = {},
    maps = {};
  for (let [n, src] of Object.entries(data.maps)) {
    let t = new T.TextureLoader().load('data:image/webp;base64,' + src, () => {
      window.dispatchEvent(new Event('resize'));
    });
    t.colorSpace = T.SRGBColorSpace;
    t.flipY = false;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    maps[n] = t;
  }
  let colors = bm
    ? [
        0xb3a5ab, 0x362d40, 0x45baff, 0x514550, 0xe4dfee, 0xcac0d2, 0x26202e, 0x25365a, 0x222633, 0xd5849b, 0x988b97, 0xff3f46,
        0x191420, 0x544d65, 0xffffff, 0xfc1839, 0xc7adb4, 0xffffff, 0xe3e0ce, 0xffffed, 0x383344, 0xe11327, 0xfb062b, 0x272342,
        0x1e1a2e, 0xd6cacc, 0xc0adbd, 0xfff9f4, 0xf1edff
      ]
    : [
        0xb2a0a9, 0xffffff, 0x16121a, 0xc4b7c0, 0x837179, 0x484145, 0x433742, 0x8c7c88, 0x776a6d, 0xffc674, 0x322635, 0xff8a15,
        0xffebce, 0xff1433, 0xda001c, 0x27202a, 0xdfd5c9, 0xb4a4b9, 0x1d1922, 0x352537, 0xf0e3db, 0x1c151d, 0xfde19d, 0xa08583,
        0x908592, 0xe2ad5c
      ];
  function material(i) {
    if (cache[i]) return cache[i];
    let m;
    // which number is paint, window or tail lamp: carlook.js; the paint and the glass are the ones of all cars (carshine.js)
    const role = packedKind('ae-black', i),
      lamp = role === 'lamp_rear';
    if (role === 'paint') {
      m = paint('ae-black', new T.Color(colors[i]));
      shiny.push(m);
    } else if (role === 'glass') m = glass();
    else {
      const decal = bm ? i === 14 : [9, 10].includes(i);
      const lens = bm ? i === 28 : i === 1;
      m = new T.MeshPhongMaterial({
        color: colors[i],
        map: maps[i] || null,
        side: T.DoubleSide,
        shininess: lamp ? 58 : 32,
        specular: lamp ? 0xffcac7 : 0x544350
      });
      if (decal) {
        m.alphaTest = 0.26;
        m.polygonOffset = true;
        m.polygonOffsetFactor = -1.2;
        m.polygonOffsetUnits = -2;
        m.specular.set(0x16141b);
      }
      if (lens) {
        m.transparent = true;
        m.opacity = 0.27;
        m.depthWrite = false;
      }
      if (lamp) {
        m.emissive.set(0xff0022);
        m.emissiveIntensity = 0.33;
        lamps.push(m);
      }
      if ((bm && i === 19) || (!bm && i === 0)) {
        // the head lamp: a faint glow by day (carlook.js headGlow), not a white blob
        m.emissive.set(bm ? 0xffdcb8 : 0xb37951);
        head(heads, m, 'inner', 1 / lampFigures.front.inner);
      }
      if (i === (bm ? 26 : 24)) m.specular.set(0x18131a);
    }
    return (cache[i] = m);
  }
  for (let [x0, y0, z0] of data.tires) {
    let pivot = new T.Group(),
      spin = new T.Group();
    body.add(pivot);
    pivot.add(spin);
    pivot.position.set(x0, y0, z0);
    wheels.push({ pivot, spin, front: z0 < 0, side: Math.sign(x0), x0, y0, z0 });
  }
  for (let [i, j, fix, large, p, n, u, ind] of data.data) {
    let geom = new T.BufferGeometry(),
      pos = Float32Array.from(decode(p, Int16Array), (q) => q / 11000);
    geom.setAttribute('position', new T.BufferAttribute(pos, 3));
    geom.setAttribute('normal', new T.BufferAttribute(decode(n, Int8Array), 3, true));
    if (u) geom.setAttribute('uv', new T.BufferAttribute(decode(u, Float32Array), 2));
    geom.setIndex(new T.BufferAttribute(decode(ind, large ? Uint32Array : Uint16Array), 1));
    if (j === 4) {
      let p = steeringWheel.position;
      geom.translate(-p.x, -p.y, -p.z);
    }
    let mesh = part(j < 0 ? hull : j === 4 ? steeringWheel : fix ? wheels[j].pivot : wheels[j].spin, geom, material(i));
    if (j >= 0 && j < 4 && i === (bm ? 10 : 23)) {
      mesh.material = mesh.material.clone();
      wheels[j].rotor = mesh.material;
    }
    if ((bm && i === 14) || (!bm && i === 9)) mesh.renderOrder = 2;
  }
  for (let side of [-1, 1]) {
    let x = side * (bm ? 0.584 : 0.516),
      y = bm ? 0.786 : 0.691,
      z = bm ? 2.225 : 2.12;
    let a = glow(hull, new V(x, y, z), 0.86, 0xff153c, 0.66);
    a.scale.y = 0.57;
    lights.push(a);
    let strip = glow(hull, new V(x, y, z + 0.01), 0.9, 0xff253c, 0.62);
    strip.scale.y = 0.19;
    lights.push(strip);
    let front = glow(hull, new V(side * (bm ? 0.603 : 0.486), bm ? 0.607 : 0.696, bm ? -1.98 : -1.996), 0.86, 0xffdea6, 0.61);
    front.scale.y = 0.46;
    const contact = part(
      shadows,
      new T.PlaneGeometry(0.61, 1.05),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.78, depthWrite: false }),
      side * (bm ? 0.84 : 0.71),
      0.018,
      bm ? 1.38 : 1.19
    );
    contact.rotation.x = -PI / 2;
  }
  for (let k of [0, 1]) {
    let shadow = part(
      shadows,
      new T.PlaneGeometry((bm ? 3.05 : 2.74) + k * 1.18, 5.64 + k * 1.56),
      new T.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: k ? 0.4 : 0.5, depthWrite: false }),
      -k * 0.18,
      0.022 + k * 0.004,
      k * 0.14
    );
    shadow.rotation.x = -PI / 2;
    shadow.userData.alpha = shadow.material.opacity;
  }
  // cast shadows, the dark under body and tyres, the tail lamps' light on the road: as for every car (carshine.js)
  settle({ hull, body, shadows, wheels, lights }, bm ? [2.28, 2.47, 1.01] : [2.06, 2.15, 0.88]);
  root.visible = false;
  return { root, body, hull, wheels, lights, lamps, heads: heads.heads, shiny, size: bm ? [2.28, 2.47, 1.01] : [2.06, 2.15, 0.88], paint: shiny[0] || null, model, shadows, steeringWheel, cabin };
}

export { enamel, importVehicle };
