// Original procedural finishes for Three.js WebGLRenderer. No imports or external textures.
// Local coordinates for parts, world XZ for the road. Set scale in pattern repeats per metre.
const finishes = {
  pearl:    [0x16667b, .32, .25, 1, .105, 220],
  metallic: [0xcc4123, .64, .29, .89, .14, 220],
  carbon:   [0x393844, .36, .34, .72, .19, 110],
  brushed:  [0xe5c195, .85, .32, .2, .22, 370],
  titanium: [0xd4d0c8, .83, .263, .14, .2, 1],
  asphalt:  [0x54505a, 0, .87, 0, .3, 1]
};
export const driftFinishes = Object.freeze(Object.keys(finishes));
const common = `
uniform float driftAmount, driftScale, driftTime, driftRain, driftEnd;
uniform vec3 driftTint;
float dkHash(vec3 v) {
  v=fract(v*vec3(.1031,.11369,.13787));
  v+=dot(v,v.yzx+19.19);
  return fract((v.x+v.y)*v.z);
}
float dkNoise(vec2 p) {
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(dkHash(vec3(i,0.)),dkHash(vec3(i+vec2(1.,0.),0.)),f.x),
             mix(dkHash(vec3(i+vec2(0.,1.),0.)),dkHash(vec3(i+1.,0.)),f.x),f.y);
}
float dkWeave(vec2 uv) {
  vec2 p=mat2(.866,.5,-.5,.866)*uv;
  vec2 tile=floor(p);
  float over=step(2.,mod(tile.x-tile.y,4.));
  float u=mix(p.x,p.y,over);
  float strand=sin(fract(u)*3.141593);
  float yarn=.76+.24*cos(u*18.84956);
  return (.16+strand*yarn)*mix(.62,1.36,over);
}
vec2 dkRings(vec2 p) {
  vec2 id=floor(p);
  float phase=fract(driftTime*1.35+dkHash(vec3(id,6.)));
  vec2 v=fract(p)-.5-.24*(vec2(dkHash(vec3(id,3.)),dkHash(vec3(id,9.)))-.5);
  float r=length(v);
  float d=r-.337*phase;
  float mask=(1.-smoothstep(.005,.084,abs(d)))*(1.-phase)*smoothstep(0.,.066,phase);
  return v/max(.0001,r)*sin(108.*d)*mask;
}
`;
const flakes = `
  vec3 cell=driftP*driftScale;
  float closeUp=1.-smoothstep(.46,1.51,length(fwidth(cell)));
  float flake=dkHash(floor(cell));
  float chip=smoothstep(.84,1.,flake)*driftAmount*closeUp;
  diffuseColor.rgb*=1.+(flake-.5)*.136*closeUp*driftAmount;
  diffuseColor.rgb+=vec3(.16,.129,.091)*chip;
  roughnessFactor=max(.096,roughnessFactor-.119*chip);
`;
const effects = {
  metallic: flakes,
  pearl: flakes+`
    float facing=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    float edge=pow(1.-facing,1.64);
    diffuseColor.rgb=mix(diffuseColor.rgb,driftTint,driftAmount*edge);
  `,
  carbon: `
    vec3 p=driftP*driftScale;
    vec3 w=pow(abs(normalize(driftN)),vec3(6.));
    w/=max(dot(w,vec3(1.)),.001);
    float weave=dot(w,vec3(dkWeave(p.zy),dkWeave(p.xz),dkWeave(p.xy)));
    float fade=driftAmount*(1.-smoothstep(.33,1.48,length(fwidth(p))));
    diffuseColor.rgb*=mix(1.,.11+1.23*weave,fade);
    roughnessFactor=clamp(roughnessFactor+(.56-weave)*.157*fade,.1,1.);
  `,
  brushed: `
    float r=length(driftP.yz)*driftScale;
    float lathe=sin(r*6.283185+.64*sin(r*.73));
    float fade=driftAmount*(1.-smoothstep(.19,.81,fwidth(r)));
    diffuseColor.rgb*=1.+.135*lathe*fade;
    roughnessFactor=clamp(roughnessFactor+.085*lathe*fade,.09,.94);
  `,
  titanium: `
    float z=(driftP.z-.469*driftP.y)/driftEnd;
    float t=smoothstep(.96-.45*driftAmount,1.,z);
    vec3 c=mix(vec3(1.),vec3(1.,.55,.18),smoothstep(.0,.28,t));
    c=mix(c,vec3(.52,.105,.415),smoothstep(.27,.59,t));
    c=mix(c,vec3(.084,.235,.98),smoothstep(.53,.87,t));
    c=mix(c,vec3(.22,.82,.955),smoothstep(.87,1.,t));
    diffuseColor.rgb*=mix(vec3(1.),c,smoothstep(.0,.24,driftAmount));
  `,
  asphalt: `
    vec2 p=driftP.xz*driftScale;
    float basin=.62*dkNoise(p*.59)+.255*dkNoise(p*1.87)+.125*dkNoise(p*6.8);
    float wet=driftAmount;
    float water=wet*smoothstep(.848-.403*wet,.914-.403*wet,basin);
    vec2 g=p*149.;
    float grain=(dkHash(vec3(floor(g),13.))-.5)*(1.-smoothstep(.2,2.,length(fwidth(g))));
    diffuseColor.rgb*=(.9+.19*basin+.36*grain)*(1.-.33*wet-.31*water);
    roughnessFactor=mix(roughnessFactor-.34*wet+.11*grain,.102,water);
    vec2 dx=dFdx(p),dy=dFdy(p);
    float det=dx.x*dy.y-dx.y*dy.x;
    vec2 slope=(dFdx(basin)*vec2(dy.y,-dy.x)+dFdy(basin)*vec2(-dx.y,dx.x))*sign(det)/max(abs(det),.0000001);
    if(driftRain>0.) {
      vec2 ripple=dkRings(p*3.1)+dkRings(p*4.4+5.23);
      float fade=1.-smoothstep(.009,.058,length(fwidth(p)));
      normal=normalize(normal+mat3(viewMatrix)*vec3(ripple.x,0.,ripple.y)*(.088*driftRain*water*fade));
    }
    normal=normalize(normal+mat3(viewMatrix)*vec3(slope.x,0.,slope.y)*.019*(1.-water));
  `
};
const sat = x => Math.min(1,Math.max(0,x));
export function createDriftMaterial(THREE, kind, options={}) {
  if(!driftFinishes.includes(kind)) throw new RangeError('Unknown drift finish '+kind);
  const [color,metalness,roughness,clearcoat,clearcoatRoughness,scale]=finishes[kind];
  const mat=new THREE.MeshPhysicalMaterial({
    name:options.name ?? (kind==='pearl'||kind==='metallic'?'paint':kind),
    color:options.color ?? color, metalness, roughness, clearcoat, clearcoatRoughness,
    vertexColors:options.vertexColors ?? false, map:options.map ?? null
  });
  const u={
    driftAmount:{value:sat(options.amount??.9)},
    driftScale:{value:Math.max(.001,options.scale??scale)},
    driftTime:{value:0}, driftRain:{value:sat(options.rain??0)},
    driftTint:{value:new THREE.Color(options.tint??0xf79060)},
    driftEnd:{value:Math.max(.001,options.end??.263)}
  };
  mat.userData.drift=u;
  mat.customProgramCacheKey=()=> 'drift-v1-'+kind;
  mat.onBeforeCompile=shader=>{
    const vertex='#include <project_vertex>',fragment='#include <normal_fragment_maps>';
    if(!shader.vertexShader.includes(vertex)||!shader.fragmentShader.includes(fragment)){
      console.warn('Static PBR fallback for '+kind);
      return;
    }
    Object.assign(shader.uniforms,u);
    const vary='varying vec3 driftP; varying vec3 driftN;\n';
    const pos=kind==='asphalt'?`
      vec4 dkPosition=vec4(transformed,1.);
      #ifdef USE_BATCHING
        dkPosition=batchingMatrix*dkPosition;
      #endif
      #ifdef USE_INSTANCING
        dkPosition=instanceMatrix*dkPosition;
      #endif
      driftP=(modelMatrix*dkPosition).xyz;
    `:'driftP=position;';
    shader.vertexShader=vary+shader.vertexShader.replace(vertex,vertex+'\n'+pos+'\ndriftN=normal;\n');
    shader.fragmentShader=vary+common+shader.fragmentShader.replace(fragment,fragment+'\n{\n'+effects[kind]+'\n}\n');
  };
  return mat;
}
// Update the shared uniform values directly. No recompile is needed.
export function updateDriftMaterial(mat,{time,amount,rain,color,tint}={}) {
  const u=mat.userData.drift;
  if(time!==undefined)u.driftTime.value=time;
  if(amount!==undefined)u.driftAmount.value=sat(amount);
  if(rain!==undefined)u.driftRain.value=sat(rain);
  if(color!==undefined)mat.color.set(color);
  if(tint!==undefined)u.driftTint.value.set(tint);
  return mat;
}
