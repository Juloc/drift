import {fairings} from './fairings.js';
import {profiles} from './profiles.js';
export {profiles};
export const slots = {
  rim: ['black-five','triple-split','gt-sweep','five','six','multi','mesh','deep','turbine'],
  brake: ['disc','normal','large'],
  exhaust: ['stock','large','twin','heatcut','oval','quad','trapezoid','upturn'],
  wing: ['flush','ducktail','sport','bridge','gt','swan'],
  lip: ['street','club','track'], skirt:['street','club','track'], rear:['street','club','track'],
  diffuser:['street','club','track'], flare:['street','club','track']
};
const lengths={stock:.187,large:.255,twin:.225,heatcut:.263,oval:.212,quad:.204,trapezoid:.183,upturn:.302};
const rises={stock:.032,large:.064,twin:.043,heatcut:.058,oval:.043,quad:.033,trapezoid:.043,upturn:.033};
const fileName=(k,v)=>v==='street'?k:k+'-'+v;
export const partNames=Object.keys(slots).flatMap(k=>slots[k].map(v=>fileName(k,v)));
export async function loadParts(loader,base=new URL('../parts/',import.meta.url)){
  const lib={};
  await Promise.all(partNames.map(async k=>{
    const file=new URL(k+'.glb',base);
    lib[k]=(await loader.loadAsync(file.href)).scene;
  }));
  return lib;
}

// Build a temporary index for the display copy where a stock wing is combined with the body.
// No original vertex, index buffer or material is edited.
function deckCopy(T,mesh,car,profile){
 const src=mesh.geometry,p=src.getAttribute('position');
 if(!p||src.groups.length||mesh.isSkinnedMesh)return;
 const m=car.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
 const v=new T.Vector3(),above=new Uint8Array(p.count),[z,y]=profile.mask;
 let any=false;
 for(let i=0;i<p.count;i++){
   v.fromBufferAttribute(p,i).applyMatrix4(m);
   if(v.z*profile.turn>z&&v.y>y){above[i]=1;any=true}
 }
 if(!any)return;
 const ix=src.index?.array,kept=[];
 for(let i=0;i<(ix?.length??p.count);i+=3){
   let a=ix?ix[i]:i,b=ix?ix[i+1]:i+1,c=ix?ix[i+2]:i+2;
   if(above[a]||above[b]||above[c])continue;
   kept.push(a,b,c)
 }
 if(kept.length===(ix?.length??p.count))return;
 if(!kept.length)return null;
 const geometry=new T.BufferGeometry();
 for(const [name,attr] of Object.entries(src.attributes))geometry.setAttribute(name,attr);
 geometry.setIndex(kept);
 return geometry
}

function tyre(T,outer,width,bore){
 const w=width/2;
 const path=[[bore,-w*.94],[outer-.028,-w],[outer-.009,-w*.88],[outer,-w*.75]];
 for(const k of [-.47,0,.47]){
  let s=k*w;path.push([outer,s-.005],[outer-.005,s-.003],[outer-.005,s+.003],[outer,s+.005])
 }
 path.push([outer,w*.75],[outer-.009,w*.88],[outer-.028,w],[bore,w*.94],[bore,-w*.94]);
 return new T.LatheGeometry(path.map(a=>new T.Vector2(...a)),44).rotateZ(-Math.PI/2)
}

// Bind one loaded, unmodified GLTF scene. Use an outer group to orient/scale the car.
// The caller owns the template scenes and any externally supplied paint materials.
export function createWorkshop(T,car,id,lib,{wheelMeshes,paint,caliper}={}){
 const p=profiles[id];
 if(!Object.hasOwn(profiles,id))throw new Error('Unsupported vehicle '+id);
 const factory=[],hidden=new Map(),swaps=new Map(),deck=new Map(),owned=new Set();
 const struts={},rounds={},mats=new Set();
 const graphite=new T.MeshStandardMaterial({color:0x302d38,roughness:.48,metalness:.22});mats.add(graphite);
 
 const rubber=new T.MeshStandardMaterial({name:'tyre',color:0x211f27,roughness:.86});
 const defaultPaint=paint??new T.MeshStandardMaterial({name:'paint',color:0xd9d3c3,metalness:.36,roughness:.29});
 const red=caliper??new T.MeshStandardMaterial({name:'caliper',color:0xe24321,metalness:.29,roughness:.4});
 if(!paint)mats.add(defaultPaint);
 if(!caliper)mats.add(red);
 mats.add(rubber);
 const wheels=new Set(wheelMeshes??[]);
 car.updateWorldMatrix(true,true);
 car.traverse(o=>{
  if(!o.isMesh)return;
  factory.push(o);
  if(/^wheel_(fl|fr|rl|rr)(_|$)/i.test(o.name))wheels.add(o);
 });
 const group=new T.Group();group.name='drift_parts';if(p.turn<0)group.rotation.y=Math.PI;car.add(group);const panels=fairings(T,group,owned);
 const drop=o=>{if(!hidden.has(o))hidden.set(o,o.visible);o.visible=false};
 let state={},closed=false;
 function reset(){
   group.clear();
   for(const [o,v] of hidden)o.visible=v;
   for(const [o,g] of swaps)o.geometry=g;
   for(const g of owned)g.dispose();
   hidden.clear();swaps.clear();owned.clear();
   for(let k in rounds){delete rounds[k];delete struts[k]}
 }
 function put(k,parent,x,y,z,sx=1,sy=sx,sz=sy){
   const part=lib[k].clone(true);part.name=k;
   part.position.set(x,y,z);part.scale.set(sx,sy,sz);
   part.traverse(o=>{
    if(o.material?.name==='paint')o.material=defaultPaint;
    if(o.material?.name==='caliper')o.material=red;
   });
   parent.add(part);return part
 }
 function apply(config={}){
   if(closed)throw Error('Closed workshop');
   const c={};
   for(const [k,v] of Object.entries(config)){
     if(v===false||v==null||v==='')continue;
     if(!Object.hasOwn(slots,k)||!slots[k].includes(v))throw new Error('Invalid slot '+k+' / '+v);
     c[k]=v;
     const name=fileName(k,v);
     if(!lib[name]?.isObject3D)throw Error('Missing part '+name);
   }
   if(c.brake&&!lib['brake-disc'])throw Error('Missing brake-disc');
   if(c.rim&&!wheels.size)throw Error('Pass the four original wheel meshes in wheelMeshes');
   reset();
   if(c.rim)for(const o of wheels)drop(o);
   else if(c.brake)for(const o of wheels)if(/brake|disc|caliper/i.test(o.name))drop(o);
   for(const [key,[x,y,z,r,w]] of Object.entries(p.wheel)){
     const sign=Math.sign(x),a=z<0?0:1;
     const arch=p.arch[a],track=c.flare&&c.rim?sign*Math.min(.081,Math.max(0,arch+({street:.026,club:.05,track:.073})[c.flare]-Math.abs(x)-w*.5)):0;
     if(c.rim||c.brake){
       const pivot=new T.Group(),roll=new T.Group();
       pivot.name='steer_'+key;roll.name='roll_'+key;
       pivot.position.set(x+track,y,z);pivot.add(roll);group.add(pivot);
       struts[key]=pivot;rounds[key]=roll;
       const d=r*1.516,depth=Math.min(w*.93,d*.473);
       const center=sign*((w-depth)*.5+.003);
       if(c.rim){
         const g=tyre(T,r,w,d*.487);owned.add(g);
         const t=new T.Mesh(g,rubber);t.name='rubber_'+key;roll.add(t);
         put('rim-'+c.rim,roll,center,0,0,sign*depth/.45,d,d);
       }
       if(c.brake){
         const size=d*.63,off=center-sign*.049;
         put('brake-disc',roll,off,0,0,sign*size,size,size);
         if(c.brake!=='disc')put('brake-'+c.brake,pivot,off,0,0,sign*size,size,size*(a?-1:1))
       }
     }
     if(c.flare){
       const dia=(r+.014)/.404;
       const part=put(fileName('flare',c.flare),group,sign*(arch-.003),y,z,sign,dia,dia);
       part.traverse(o=>{
         if(!o.isMesh)return;
         const g=o.geometry.clone(),attr=g.attributes.position;owned.add(g);
         for(let j=0;j<attr.count;j++){
           let xx=attr.getX(j),yy=attr.getY(j);
           attr.setX(j,xx+.007*Math.max(0,1-Math.abs(yy)/.42))
         }
         g.computeBoundingBox();g.computeBoundingSphere();o.geometry=g
       })
     }
   }
   if(c.skirt)for(let s of [-1,1]){
     const f=p.wheel[s<0?'fl':'fr'],r=p.wheel[s<0?'rl':'rr'];
     const start=f[2]+f[3]+.042,end=r[2]-r[3]-.042;
     panels.sill(s*p.skirt[0],p.skirt[1],start,end,defaultPaint);
     put(fileName('skirt',c.skirt),group,s*p.skirt[0],p.skirt[1],(end+start)/2,s,1,end-start)
   }
   if(c.lip){
     const [z,y,w]=p.lip;panels.front(z,y,w,defaultPaint);put(fileName('lip',c.lip),group,0,y,z,w,1,1.14)
   }
   if(c.wing){
     if(p.mask)for(const o of factory){
       if(wheels.has(o))continue;
       if(!deck.has(o))deck.set(o,deckCopy(T,o,car,p));
       const g=deck.get(o);
       if(g===null)drop(o);
       else if(g){swaps.set(o,o.geometry);o.geometry=g}
     }
     const [z,y,w]=p.wing,duck=['ducktail','flush'].includes(c.wing);
     put('wing-'+c.wing,group,0,y-.007,z,duck?w*.92:w,duck?1.38:w,duck?1.04:w*.86)
   }
   const outlets=[];
   if(c.exhaust){
     for(const o of factory)if(p.hide&&o.name===p.hide)drop(o);
     const [x,y,z]=p.exhaust;
     for(let xx of (p.paired&&c.exhaust!=='quad'?[x,-x]:[x])){
       outlets.push([xx,({quad:.162,twin:.102,trapezoid:.09,upturn:.08,oval:.085})[c.exhaust]??rises[c.exhaust]]);
       put('exhaust-'+c.exhaust,group,xx,y,z-lengths[c.exhaust]+(c.exhaust==='upturn'?.06:0))
     }
   }
   if(c.rear){
     const [z,y,w]=p.diffuser;
     const piece=put(fileName('rear',c.rear),group,0,y+.028,z-.094,w*1.11,1.34,1.35);
     piece.traverse(o=>{
       if(!o.isMesh)return;
       const g=o.geometry.clone(),attr=g.attributes.position;owned.add(g);
       for(let j=0;j<attr.count;j++){
         const x=attr.getX(j)*piece.scale.x;
         for(const [center,radius] of outlets){
           const blend=Math.max(0,Math.min(1,(radius+.079-Math.abs(x-center))/.066));
           attr.setZ(j,attr.getZ(j)-blend*.136);
         }
       }
       g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere();o.geometry=g
     })
   }
   if(c.diffuser){
     const [z,y,w]=p.diffuser;
     const top=c.exhaust?p.exhaust[1]-rises[c.exhaust]-.032:y;
     const level=Math.min(y,top);
     panels.rear(z-.052,level,w,graphite,outlets);
     put(fileName('diffuser',c.diffuser),group,0,level,z-.052,w*.951,Math.min(1,(level-.048)/.08),.89)
   }
   group.updateWorldMatrix(true,true);state=c;
   return {...state}
 }
 function pose(key,{steer=0,spin=0,travel=0,camber=0}={}){
   const pivot=struts[key];if(!pivot)return;
   pivot.position.y=p.wheel[key][1]+travel;pivot.rotation.set(0,steer,camber,'YXZ');
   rounds[key].rotation.x=spin
 }
 function dispose(){
   reset();group.removeFromParent();mats.forEach(m=>m.dispose());deck.forEach(g=>g?.dispose());deck.clear();closed=true
 }
 return {group,apply,pose,dispose,get config(){return {...state}},set:(slot,value)=>apply({...state,[slot]:value})}
}
