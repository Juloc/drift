// Hafenring • Three.js WebGLRenderer, one opaque draw, world-space waves.
export function createWater(T, { width, length, level = 0, quality = 'high' }) {
  if (![width,length,level].every(Number.isFinite) || width <= 0 || length <= 0)
    throw new RangeError('Water needs positive width and length in metres.');
  if (quality !== 'high' && quality !== 'low') throw new RangeError('Expected high or low.');
  const low = quality === 'low';
  const divisions = metres => Math.min(low ? 40 : 112, Math.ceil(metres/(low ? 3 : 1.65)));
  const nx = divisions(width), nz = divisions(length);
  const geometry = new T.PlaneGeometry(width,length,nx,nz).rotateX(-Math.PI/2);
  geometry.computeBoundingBox();
  geometry.boundingBox.expandByVector(new T.Vector3(0,.1,0));
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius += .1;
  const u = {
    ...T.UniformsUtils.clone(T.UniformsLib.fog),
    uSky: {value:new T.Color(0x736990)}, uHorizon: {value:new T.Color(0xffad86)},
    uDeep: {value:new T.Color(0x154458)}, uSun: {value:new T.Color(0xffc073)},
    uDirection: {value:new T.Vector3(.36,.14,-1).normalize()},
    uWind: {value:.46}, uTime:{value:0},
    uSwell: {value:Math.min(1, 3.2/Math.max(width/nx,length/nz))}
  };
  const shared = `
    uniform float uTime, uWind;
    varying vec3 harbourPoint;
    varying vec2 harbourEdge;
    // Two crossed swells. The shorter one bends with the long swell.
    vec2 phaseAt(vec2 p) {
      float a=dot(p,vec2(.31,.77))-uTime*1.41;
      float b=dot(p,vec2(-1.07,1.97))+uTime*1.87+.83*sin(a);
      return vec2(a,b);
    }
  `;
  const material = new T.ShaderMaterial({
    name:'harbour_water', fog:true, toneMapped:true, uniforms:u,
    defines:low?{MOBILE_WATER:1}:{},
    vertexShader:`
      #include <common>
      #include <fog_pars_vertex>
      #include <logdepthbuf_pars_vertex>
      ${shared}
      uniform float uSwell;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vec2 phase=phaseAt(world.xz);
        float offset=dot(sin(phase),vec2(.045,.018));
        float distanceXZ=length(world.xz-cameraPosition.xz);
        world.y+=offset*(.24+.76*uWind)*uSwell*(1.-smoothstep(42.,148.,distanceXZ));
        harbourPoint=world.xyz;
        harbourEdge=uv*2.-1.;
        vec4 mvPosition=viewMatrix*world;
        gl_Position=projectionMatrix*mvPosition;
        #include <logdepthbuf_vertex>
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      #include <common>
      #include <fog_pars_fragment>
      #include <logdepthbuf_pars_fragment>
      ${shared}
      uniform vec3 uSky,uHorizon,uDeep,uSun,uDirection;
      // Suppress unresolved waves before they hit the specular response.
      float filtered(float phase){
        return cos(phase)*(1.-smoothstep(.42,2.52,fwidth(phase)));
      }
      #ifndef MOBILE_WATER
      float grain(vec2 p){
        vec3 v=fract(p.xyx*vec3(.113,.097,.119));
        v+=dot(v,v.yzx+17.77);
        return fract((v.x+v.z)*v.y);
      }
      float warp(vec2 p) {
        vec2 i=floor(p),q=fract(p);
        q=q*q*(3.-2.*q);
        return mix(mix(grain(i),grain(i+vec2(1.,0.)),q.x),
                   mix(grain(i+vec2(0.,1.)),grain(i+1.),q.x),q.y)-.5;
      }
      #endif
      void main(){
        #include <logdepthbuf_fragment>
        vec3 delta=cameraPosition-harbourPoint;
        float range=length(delta);
        vec3 eye=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):delta/max(range,.001);
        vec2 p=harbourPoint.xz;
        #ifndef MOBILE_WATER
          float w=warp(p*.29+uTime*vec2(.078,-.12));
          float v=warp(p*.87+uTime*vec2(-.063,.17));
          p+=vec2(2.1*w+.26*v,.96*w+.28*v);
        #endif
        vec2 phase=phaseAt(p);
        float fade=1.-smoothstep(48.,240.,range);
        float a=filtered(phase.x),b=filtered(phase.y);
        vec2 slope=vec2(.022,.061)*a+vec2(-.031,.055)*b;
        #ifndef MOBILE_WATER
          float c=dot(p,vec2(1.37,4.87))-uTime*2.7+1.12*sin(phase.y);
          float d=dot(p,vec2(-3.1,7.77))+uTime*3.13+1.7*sin(phase.x);
          float e=dot(p,vec2(4.4,14.4))-uTime*4.05+1.32*sin(c);
          float f=dot(p,vec2(-6.19,26.8))+uTime*5.26+sin(d);
          slope+=vec2(.021,.051)*filtered(c)+vec2(-.024,.039)*filtered(d);
          slope+=vec2(.026,.043)*filtered(e)+vec2(-.018,.027)*filtered(f);
        #endif
        #ifndef MOBILE_WATER
          slope+=vec2(v,w)*.098*(1.-smoothstep(.15,1.5,length(fwidth(p))));
        #endif
        slope*=mix(.32,1.22,uWind)*fade;
        vec3 N=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 R=reflect(-eye,N);
        float facing=clamp(dot(eye,N),0.,1.);
        float fresnel=.025+.975*pow(1.-facing,5.);
        float skyWeight=smoothstep(.018,.85,max(R.y,0.));
        vec3 reflected=mix(uHorizon,uSky,skyWeight);
        vec3 base=uDeep*(.94+.14*a*fade+.5*slope.y)+uSky*.042;
        vec3 col=mix(base,reflected,.108+.854*fresnel);
        // Long, broken reflection with a soft core and anti-aliased glints.
        float alignment=max(0.,dot(R,uDirection));
        float across=length(R.xz-uDirection.xz);
        float error=length(R-uDirection);
        float blur=min(.18,.37*fwidth(error));
        float spread=.026+.032*uWind;
        float sigma=spread+blur;
        float glitter=exp(-error*error/(sigma*sigma))*spread*spread/(sigma*sigma);
        float path=exp(-across*across/(.003+.011*uWind))*exp(-abs(R.y-uDirection.y)*4.8);
        float above=smoothstep(-.06,.025,uDirection.y);
        col+=uSun*above*(8.1*glitter+path*.64+.21*pow(alignment,14.));
        float edge=max(abs(harbourEdge.x),abs(harbourEdge.y));
        float mist=max(smoothstep(.84,1.,edge)*smoothstep(15.,90.,range),1.-smoothstep(.001,.015,eye.y));
        col=mix(col,uHorizon,mist);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
        #ifdef USE_FOG
          // At grazing angles converge in output space, like Three's fog.
          float haze=(1.-smoothstep(.004,.064,eye.y))*smoothstep(16.,65.,range);
          gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,haze);
        #endif
      }
    `
  });
  const mesh = new T.Mesh(geometry,material);
  mesh.name='Hafenring_Water';
  mesh.position.y=level;
  let disposed=false;
  function setMood({sky,horizon,deep,sunColor,sunDirection,wind}={}) {
    if(sky) u.uSky.value.copy(sky);
    if(horizon) u.uHorizon.value.copy(horizon);
    if(deep) u.uDeep.value.copy(deep);
    if(sunColor) u.uSun.value.copy(sunColor);
    if(sunDirection?.lengthSq()>0) u.uDirection.value.copy(sunDirection).normalize();
    if(Number.isFinite(wind)) u.uWind.value=T.MathUtils.clamp(wind,0,1);
  }
  function update(seconds) {
    if(Number.isFinite(seconds)) u.uTime.value=seconds;
  }
  function dispose() {
    if(disposed)return;
    disposed=true;
    mesh.removeFromParent();
    geometry.dispose();
    material.dispose();
  }
  return {mesh,update,setMood,dispose};
}
