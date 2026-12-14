// Short infill pieces. The last row extends into the stock shell.
export function fairings(T,group,owned){
 function panel(name,mat,path){
   path.reverse();const points=[];
   for(let i=1;i<path.length;i++){
     let a=path[i-1],b=path[i];
     for(let j=0;j<a.length;j++){
       let k=(j+1)%a.length;
       points.push(...a[j],...b[j],...b[k],...a[j],...b[k],...a[k])
     }
   }
   for(let [row,back] of [[path[0],true],[path.at(-1),false]]){
    for(let i=1;i<row.length-1;i++)points.push(...row[0],...row[back?i+1:i],...row[back?i:i+1]);
   }
   const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
   geo.computeVertexNormals();owned.add(geo);
   const item=new T.Mesh(geo,mat);item.name=name;group.add(item)
 }
 return {
   front(z,y,w,mat){
     const rows=[];
     for(let j=-10;j<=10;j++){
       const q=Math.abs(j)/10,x=j*.046*w;
       const t=z-.126+.103*q**2.7;
       rows.push([[x,y-.009,t],[x,y+.044,t+.028],[x*.96,y+.113,t+.113],[x*.94,y+.095,z+.273],[x*.97,y-.009,z+.126]])
     }
     panel('front_transition',mat,rows)
   },
   rear(z,y,w,mat,holes){
     const rows=[];
     for(let i=-16;i<=16;i++){
       let s=i/16,x=s*w*.5,e=z+.145-.153*s**4;
       // Undertray vanishes into the bumper around each tailpipe.
       const d=holes.reduce((a,[cx,r])=>Math.max(a,Math.max(0,Math.min(1,(r+.053-Math.abs(x-cx))/.054))),0);
       e-=d*.115;
       rows.push([[x,y+.007,z-.28],[x*.94,y+.259,z-.304],[x*.983,y+.243,e-.124],[x,y+.063,e-.006],[x,y+.018,e+.021]]);
     }
     panel('rear_transition',mat,rows)
   },
   sill(x,y,from,to,mat){
     const rows=[];
     for(let z of [from,from+.093,to-.093,to]){
       const end=z===from||z===to;
       const edge=x+Math.sign(x)*(end?.021:.033);
       rows.push([[x*.86,y-.047,z],[edge,y-.043,z],[edge,y+.016,z],[x*.966,y+(end?.134:.093),z],[x*.86,y+.073,z]])
     }
     panel('sill_transition',mat,x<0?rows.reverse():rows)
   }
 }
}
