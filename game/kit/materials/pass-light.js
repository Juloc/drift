// A world-locked sky, distant ridges and image-based lighting.
// WebGLRenderer, no downloaded maps. Bake the radiance once, not every frame.
export function createPassLight(T,renderer,scene,{azimuth=-.68,height=.186,haze=.006,shadows=true}={}){
 const previous={fog:scene.fog,background:scene.background,environment:scene.environment,environmentIntensity:scene.environmentIntensity};
 const sunDir=new T.Vector3(Math.cos(azimuth),height,Math.sin(azimuth)).normalize();
 const sky=new T.Mesh(new T.SphereGeometry(10,48,20),new T.ShaderMaterial({
   name:'sakura_horizon',side:T.BackSide,depthWrite:false,depthTest:false,
   uniforms:{sunVector:{value:sunDir}},
   vertexShader:`
    varying vec3 ray;
    void main(){
      ray=position;
      vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      gl_Position=clip.xyww;
    }`,
   fragmentShader:`
    uniform vec3 sunVector;
    varying vec3 ray;
    float hash(vec2 p){
      vec3 q=fract(vec3(p.xyx)*vec3(.103,.109,.114));
      q+=dot(q,q.yzx+31.7);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p){
      vec2 i=floor(p),a=fract(p);a=a*a*(3.-2.*a);
      return mix(mix(hash(i),hash(i+vec2(1.,0.)),a.x),
                 mix(hash(i+vec2(0.,1.)),hash(i+1.),a.x),a.y);
    }
    float peak(vec2 v,float i){
      return .032+.08*noise(v*4.+i)+.055*noise(v*10.+i)+.019*noise(v*21.+i)+.006*noise(v*55.);
    }
    void main(){
      vec3 d=normalize(ray);float y=d.y;
      float sun=max(0.,dot(d,sunVector)),dist=length(d-sunVector);
      vec3 sky=mix(vec3(1.48,.63,.319),vec3(.379,.279,.528),smoothstep(.0,.44,y));
      sky=mix(sky,vec3(.047,.085,.219),smoothstep(.25,.97,y));
      sky+=vec3(2.71,1.12,.25)*pow(sun,16.);
      vec2 uv=d.xz/max(y+.085,.02)*vec2(.78,1.56);
      float vapour=noise(uv)+.38*noise(uv*2.7)+.095*noise(uv*7.);
      float clouds=smoothstep(.715,.832,vapour)*smoothstep(.055,.185,y);
      vec3 cloud=mix(vec3(1.73,.866,.488),vec3(.48,.255,.349),smoothstep(.77,1.12,vapour));
      sky=mix(sky,cloud,clouds*.82);
      sky+=vec3(9.,6.5,2.52)*(1.-smoothstep(.039,.042,dist))*(1.-clouds*.52);
      sky+=vec3(1.62,.76,.213)*exp(-dist*13.);
      vec2 v=normalize(d.xz+vec2(.00001));
      for(int layer=0;layer<4;layer++){
        float j=float(layer);
        float ridge=peak(v,17.4+j*44.)-.044*j+.017*sin(j*9.+v.x*6.);
        float mist=clamp(7.5*(ridge-y),0.,1.);
        vec3 rock=mix(vec3(.498,.213,.245),vec3(.076,.056,.117),j/3.);
        rock+=vec3(.25,.126,.107)*mist+vec3(.84,.298,.083)*pow(sun,9.)*(1.-.24*j);
        rock*=.9+.08*noise(v*26.+y*4.);
        sky=mix(sky,rock,1.-smoothstep(ridge-.0017,ridge+.0017,y));
      }
      sky=mix(sky,vec3(.072,.048,.075),1.-smoothstep(-.26,-.026,y));
      gl_FragColor=vec4(sky,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
 }));
 sky.frustumCulled=false;sky.renderOrder=-9999;
 const capture=new T.Scene();capture.add(sky);
 const gen=new T.PMREMGenerator(renderer);
 const radiance=gen.fromScene(capture,.012,.05,30);gen.dispose();
 const sun=new T.DirectionalLight(0xffc48a,3.8);
 const bounce=new T.HemisphereLight(0xffe6cd,0x8977a7,.84);
 sun.castShadow=shadows;sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.018;
 Object.assign(sun.shadow.camera,{left:-14,right:14,top:14,bottom:-14,near:.25,far:90});sun.shadow.camera.updateProjectionMatrix();
 scene.add(sky,sun,sun.target,bounce);
 const fog=new T.FogExp2(0xd69c98,haze);
 scene.background=null;scene.fog=fog;scene.environment=radiance.texture;scene.environmentIntensity=.73;
 function follow(point){sun.target.position.copy(point);sun.position.copy(point).addScaledVector(sunDir,44)}
 follow(new T.Vector3());
 function dispose(){
   scene.remove(sky,sun,sun.target,bounce);
   if(scene.environment===radiance.texture)Object.assign(scene,previous);
   sky.geometry.dispose();sky.material.dispose();radiance.dispose();sun.shadow.dispose()
 }
 return {sun,sky,follow,dispose}
}

// Grounded vegetation. sample returns an outer verge point and an outward horizontal normal.
// Use one stretch at a time for useful frustum culling. Input trees are unmodified.
export function plantVerge(T,scene,models,sample,{length=160,seed=8}={}){
 const root=new T.Group();root.name='pass_verge';
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const placements={pine:[],sakura:[],rock:[],bush:[]};
 const q=new T.Quaternion(),up=new T.Vector3(0,1,0);
 for(const side of [-1,1])for(let s=0;s<length;s+=1.2+random()*2.9){
   const kind=random()<.36?'bush':random()<.58?'rock':random()<.8?'pine':'sakura';
   const tree=kind==='pine'||kind==='sakura';
   const offset=tree?3.9+random()*8:1.04+random()*2.3;
   const hit=sample(s,side,offset);
   if(!hit)continue;
   const size=(.6+random()*.65)*(tree?1:.75);
   const p=new T.Vector3(hit.x,hit.y-(tree?.035:.067),hit.z);
   q.setFromAxisAngle(up,random()*6.283);
   placements[kind].push(new T.Matrix4().compose(p,q,new T.Vector3(size,size*(.77+.37*random()),size)))
 }
 const own=[];
 for(let [kind,list] of Object.entries(placements)){
   if(!list.length)continue;
   let model=models[kind];
   if(!model&&(kind==='rock'||kind==='bush')){
     const stone=kind==='rock';
     const geometry=new T.IcosahedronGeometry(1,stone?0:1).scale(.84,stone?.53:.63,.65).translate(0,.27,0);
     const material=new T.MeshStandardMaterial({color:stone?0x827583:0x758248,roughness:.91,flatShading:true});
     own.push(geometry,material);model=new T.Mesh(geometry,material)
   }
   if(!model)continue;
   model.updateWorldMatrix(true,true);
   const inverse=model.matrixWorld.clone().invert();
   model.traverse(o=>{
     if(!o.isMesh)return;
     const batch=new T.InstancedMesh(o.geometry,o.material,list.length);
     const local=inverse.clone().multiply(o.matrixWorld);
     list.forEach((m,i)=>{
       batch.setMatrixAt(i,m.clone().multiply(local));
       const light=.78+.33*random();
       batch.setColorAt(i,new T.Color(light,light*(.91+.13*random()),light*.91))
     });
     batch.castShadow=kind==='pine'||kind==='sakura';batch.receiveShadow=true;
     batch.name=kind;batch.computeBoundingSphere();root.add(batch)
   })
 }
 scene.add(root);
 return {root,dispose(){root.removeFromParent();root.children.forEach(o=>{if(o.isInstancedMesh)o.dispose()});own.forEach(o=>o.dispose())}}
}
