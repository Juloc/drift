// Adapter for the first entry in the local, quantized legacy car pack.
// No vehicle data is embedded. The remaining vehicles are deliberately ignored.
export function readAE86(T,pack){
 const c=Array.isArray(pack)?pack[0]:pack;
 if(!c?.data||c.tires?.length!==4||Math.abs(c.tires[0][2]+1.195)>.01)throw Error('AE86-Daten fehlen');
 const root=new T.Group();root.name='ae86';
 const decode=(v,t)=>new t(Uint8Array.from(atob(v),c=>c.charCodeAt(0)).buffer);
 const colors=[0xbba79a,0xffeee0,0x191922,0xb7b5be,0x8c715e,0x49454c,0x44404a,0x918c96,0x494653,0xffcd6a,0x362b35,0xfb9025,0xffe6ce,0xe52329,0xc50015,0x26232e,0xc1bdba,0xb8a7b9,0x202029,0x191e29,0xd4cdc0,0x181621,0xd8bc80,0xaaa2a0,0x201f25,0xe9aa59];
 for(let [k,j,f,b,p,n,u,idx] of c.data){
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute(Float32Array.from(decode(p,Int16Array),x=>x/11000),3));
   g.setAttribute('normal',new T.BufferAttribute(decode(n,Int8Array),3,true));
   if(u)g.setAttribute('uv',new T.BufferAttribute(decode(u,Float32Array),2));
   g.setIndex(new T.BufferAttribute(decode(idx,b?Uint32Array:Uint16Array),1));
   const paint=k===2||k===18;
   let m=new T.MeshStandardMaterial({name:paint?'paint__ae86':'base_'+k,color:colors[k]??0x282736,side:T.DoubleSide,roughness:paint||k===19?.23:.55,metalness:paint?.32:.12});
   if(u&&c.maps?.[k]&&!paint&&k!==19&&k!==24){
     const tex=new T.TextureLoader().load('data:image/webp;base64,'+c.maps[k]);
     tex.flipY=false;tex.colorSpace=T.SRGBColorSpace;tex.wrapS=tex.wrapT=T.RepeatWrapping;m.map=tex
   }
   const o=new T.Mesh(g,m);o.name='body_'+k;
   if(j>=0&&j<4){
     const [x,y,z]=c.tires[j];o.position.set(x,y,z);
     o.name='wheel_'+(z<0?'f':'r')+(x<0?'l':'r')+'_'+(f?'brake_':'')+k
   }
   root.add(o)
 }
 return root
}
