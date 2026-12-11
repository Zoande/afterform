import {add,sub,mul,cross,norm,dot,mix,hash,stream,type Vec} from '../core/math'
import {CHUNK,elevation,type GenConfig,type Kind} from '../generation/world'
export type Model=Kind|'stump'|'log'|'wall'|'floor'|'roof'|'lamp'|'cutter'
export type Mesh={vertices:Float32Array<ArrayBuffer>; indices:Uint32Array<ArrayBuffer>}
const TAU=Math.PI*2
export const MAT={ground:0,shale:1,bone:2,bark:3,vein:4,sac:5,lumen:6,metal:7,cloth:8,amber:9}
class Builder {
  v:number[]=[];i:number[]=[]
  vertex(p:Vec,n:Vec,m:number,tint=1){this.v.push(...p,...n,m,tint);return this.v.length/8-1}
  finish():Mesh{return {vertices:new Float32Array(this.v),indices:new Uint32Array(this.i)}}
  quad(a:number,b:number,c:number,d:number){this.i.push(a,b,c,a,c,d)}
  tube(path:Vec[],radii:number[],sides:number,mat:number,rough=.08,stretch=1,seed=1){
    const base=this.v.length/8,ring:Vec[][]=[],centres:Vec[]=path
    let ux:Vec=[1,0,0]
    for(let k=0;k<path.length;k++){
      const tangent=norm(sub(path[Math.min(k+1,path.length-1)],path[Math.max(0,k-1)]))
      if(Math.abs(dot(tangent,ux))>.96)ux=[0,0,1]
      ux=norm(sub(ux,mul(tangent,dot(ux,tangent))))
      const uy=cross(tangent,ux),points:Vec[]=[]
      for(let j=0;j<sides;j++){
        const a=TAU*j/sides, r=radii[k]*(1+rough*(Math.sin(a*3+seed+k*.16)*.45+Math.sin(a*7-seed)*.32+(hash(j,k,seed)-.5)*.8))
        points.push(add(path[k],add(mul(ux,Math.cos(a)*r),mul(uy,Math.sin(a)*r*stretch))))
      } ring.push(points)
    }
    for(let k=0;k<path.length;k++)for(let j=0;j<sides;j++){
      const a=ring[k][j],around=sub(ring[k][(j+1)%sides],ring[k][(j+sides-1)%sides])
      const along=sub(ring[Math.min(path.length-1,k+1)][j],ring[Math.max(0,k-1)][j])
      let n=norm(cross(around,along));if(dot(n,sub(a,centres[k]))<0)n=mul(n,-1)
      this.vertex(a,n,mat,.96+.08*hash(j,k,seed))
      if(k<path.length-1){const ix=base+k*sides+j,nx=base+k*sides+(j+1)%sides;this.quad(ix,nx,nx+sides,ix+sides)}
    }
    for(const k of [0,path.length-1]){const n=norm(sub(path[k],path[k===0?1:k-1])),cap=this.vertex(path[k],n,mat)
      for(let j=0;j<sides;j++)this.i.push(cap,base+k*sides+j,base+k*sides+(j+1)%sides)}
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,mat:number){
    const p:Vec[]=[];for(let i=0;i<8;i++)p.push([x+(i&1?w:-w)/2,y+(i&2?h:-h)/2,z+(i&4?d:-d)/2])
    for(const [a,b,c,e] of [[0,2,3,1],[4,5,7,6],[0,4,6,2],[1,3,7,5],[2,6,7,3],[0,1,5,4]]){
      const n=norm(sub(mul(add(add(p[a],p[b]),add(p[c],p[e])),.25),[x,y,z]))
      const v=[a,b,c,e].map(i=>this.vertex(p[i],n,mat));this.quad(v[0],v[1],v[2],v[3])
    }
  }
}
function sweep(b:Builder,count:number,sides:number,mat:number,fn:(t:number)=>Vec,radius:(t:number)=>number,rough=.08,stretch=1,seed=1){
  const pts=Array.from({length:count+1},(_,i)=>fn(i/count))
  b.tube(pts,pts.map((_,i)=>Math.max(.009,radius(i/count))),sides,mat,rough,stretch,seed)
}
export function geometry(kind:Model,variant=0,low=false):Mesh{
  const b=new Builder(),rng=stream(variant*703+kind.charCodeAt(0)),m=MAT,S=low?7:13,V=variant
  const stalk=(t:number):Vec=>[Math.sin(t*3.1+V)*t*1.25,t*(5.7+V*.55),Math.sin(t*4.3)*t*.8]
  if(kind==='tree'||kind==='stump'){
    const end=kind==='stump'?.105:1
    sweep(b,low?7:17,S,m.bark,t=>stalk(t*end),t=>(.08+.43*(1-t*end)**1.4+.22*Math.exp(-t*end*18)),.28)
    for(let i=0;i<(low?4:7);i++){
      const a=i*2.399+V,L=1.15+rng()*1.8
      sweep(b,7,low?4:7,m.bark,t=>[Math.cos(a+t*.35)*L*t,.74*(1-t)**2-.22*t,Math.sin(a+t*.35)*L*t],t=>.31*(1-t)+.025,.23)
    }
    if(kind==='tree'){
      for(let i=0;i<5+V;i++){
        const t0=.32+i*.075, at=stalk(t0),a=i*2.399+V*.9,L=1.6+rng()*1.4
        const branch=(t:number):Vec=>add(at,[Math.cos(a+t*.52)*Math.sin(t*1.62)*L,t*t*2.5+t*.20,Math.sin(a+t*.52)*Math.sin(t*1.62)*L])
        sweep(b,9,low?5:9,m.bone,branch,t=>.24*(1-t)**.8+.012,.14)
        if(!low)for(let j=0;j<2;j++){const v=branch(.45+j*.24);sweep(b,6,5,m.bark,t=>add(v,[Math.cos(a+.9)*t*.7,t*(1+t)*.62,Math.sin(a+.9)*t*.7]),t=>.10*(1-t)+.009)}
      }
      if(!low)for(let j=0;j<6;j++){const a=j*TAU/6;sweep(b,16,5,m.vein,t=>{const r=.10+.48*(1-t)**1.4;return add(stalk(t),[Math.cos(a+t*3)*r,0,Math.sin(a+t*3)*r])},t=>.046*(1-t)+.012)}
    }
  }else if(kind==='spore'||kind==='sac'||kind==='lumen'){
    const count=kind==='lumen'?11:kind==='sac'?3:4
    for(let j=0;j<count;j++){
      const a=j*2.4,r=j===0?0:rng()*(kind==='lumen'?1.65:1),x=Math.cos(a)*r,z=Math.sin(a)*r
      const h=(kind==='lumen'?.55:kind==='sac'?2.15:4.7)*(.55+rng()*.7), width=h*(kind==='sac'?.37:.18)
      const curve=(t:number):Vec=>[x+t*t*Math.cos(a+.4)*h*.19,h*t-.10,z+t*t*Math.sin(a+.4)*h*.19]
      const radius=(t:number)=>width*(.12*(1-t)+.08+Math.max(0,Math.sin(Math.PI*Math.max(0,(t-.41)/.59)))**.78)
      sweep(b,14,S,kind==='lumen'?m.lumen:kind==='spore'?m.cloth:m.sac,curve,radius,.34,.81,V+j)
      if(!low)for(let k=0;k<7;k++){
        const theta=k*TAU/7
        sweep(b,10,4,kind==='lumen'?m.bone:m.vein,t=>{const u=.32+.67*t,p=curve(u),rad=radius(u);return add(p,[Math.cos(theta+t*.55)*rad,.015,Math.sin(theta+t*.55)*rad*.83])},t=>.018+.016*Math.sin(t*Math.PI))
      }
    }
  }else if(kind==='rib'){
    for(let i=0;i<11;i++)for(const sign of [-1,1]){
      const x=(i-5)*2.65,h=(9+9*Math.sin((i+1)/13*Math.PI))*(sign<0?.85:1),z=sign*(3.1+3.1*Math.sin(i*.3))
      sweep(b,18,S,m.bone,t=>[x+3.4*t*t+.48*Math.sin(t*4+i),-1+h*Math.sin(t*1.83),z+sign*(4*Math.sin(t*3.8)-4*t*t)],t=>(1.18-.96*t)*(.95+.08*Math.sin(t*29+i)),.19,.74,i)
    }
  }else if(kind==='arch'){
    // A broad eroded buttress carries an asymmetrical span; offset fins reveal its thickness.
    for(let j=0;j<5;j++)sweep(b,36,14,m.shale,t=>{
      const a=t*Math.PI;return [28*Math.cos(a)+4*Math.sin(a*2)+j*.66,-3+39*Math.sin(a)**.84+j*.55,Math.sin(a*2.5)*4+j*1.25]
    },t=>(1.2+5.9*Math.abs(Math.cos(t*Math.PI))**3)*(1+.18*Math.sin(t*37+j)),.29,.95,j)
    for(let j=0;j<8;j++){const side=j%2===0?-1:1,x=side*(21+rng()*13),h=8+rng()*17
      sweep(b,12,10,m.shale,t=>[x-side*t*2,-2+t*h,4+rng()*.36+j*.45],t=>(3.5*(1-t)**.6+.32)*(1+.09*Math.sin(t*37)),.38)}
  }else if(kind==='mesa'||kind==='rock'){
    const huge=kind==='mesa',count=huge?7:3
    for(let j=0;j<count;j++){
      const x=(rng()-.5)*(huge?31:1.55),z=(rng()-.5)*(huge?14:1.1),h=(huge?29:1.1)*(.48+rng()*1.28),w=(huge?8.2:1.1)*(.7+rng()*.8)
      sweep(b,huge?18:6,huge?13:8,m.shale,t=>[x+t*h*.13+Math.sin(t*5+V)*w*.15,t*h-h*.27,z+t*w*.21],t=>w*(1-.59*t)*(.96+.10*Math.sin(t*32+j))*(t>.91?mix(1,.38,(t-.91)/.09):1),.43,huge?.82:.7,j)
    }
  }else if(kind==='cave'){
    const rings=15,sides=23
    for(let k=0;k<rings;k++)for(let j=0;j<sides;j++){
      const z=-10+k*1.35,a=j/(sides-1)*Math.PI,r=5.45+.32*Math.sin(k*.8)+.22*Math.sin(j*1.73+k*.33)
      const p:Vec=[Math.cos(a)*r,Math.sin(a)*(r*.86)-.42,z+Math.sin(j*.77)*.51]
      const i=b.vertex(p,norm([-Math.cos(a),-Math.sin(a),.12*Math.cos(k)]),m.shale,.74+.16*hash(k,j,11))
      if(k<rings-1&&j<sides-1)b.quad(i,i+1,i+sides+1,i+sides)
    }
    b.box(0,2,-10.4,11,6,1,m.shale)
    for(let j=0;j<22;j++){const a=j/21*Math.PI,r=5.55,x=Math.cos(a)*r,y=Math.sin(a)*r*.86-.55
      sweep(b,7,9,m.shale,t=>[x+Math.cos(a)*t*.4,y+Math.sin(a)*t*.55,7+t*3.5],t=>.83+.24*Math.sin(t*5+j),.4)}
  }else if(kind==='relic'){
    for(const x of [-4,4]){b.box(x,6,0,1.3,13,1.6,m.metal);b.box(x,1,0,2.4,2,2.8,m.shale)}
    b.box(0,11,0,9.3,1.35,1.6,m.metal);for(let i=0;i<7;i++)b.box(-3+i,9.9,0,.14,1.4,.4,m.metal)
  }else if(kind==='log'||kind==='cutter'){
    const tool=kind==='cutter'
    sweep(b,8,9,tool?m.metal:m.bark,t=>[(t-.5)*(tool?.5:1.2),.12+.05*Math.sin(t*3),0],t=>tool?.06:.16+.03*Math.sin(t*4),.2)
    if(tool)b.box(.19,.16,0,.18,.17,.08,m.amber)
  }else if(kind==='wall'||kind==='floor'||kind==='roof'){
    const wall=kind==='wall'
    b.box(0,wall?1.35:.10,0,3.98,wall?2.7:.20,wall?.18:3.98,m.metal)
    for(let j=0;j<10;j++){const u=-1.85+j*.41;b.box(u,wall?1.35:.20,wall?0:0,.085,wall?2.64:.065,wall?.235:3.94,m.bone)}
    if(wall)for(const y of [.15,1.24,2.55])b.box(0,y,0,3.98,.12,.27,m.metal)
  }else if(kind==='lamp'){
    b.box(0,.1,0,.52,.2,.52,m.metal);b.box(0,.74,0,.13,1.3,.13,m.metal);b.box(0,1.46,0,.32,.4,.32,m.lumen);b.box(0,1.68,0,.42,.09,.42,m.metal)
  }
  return b.finish()
}
export function terrainMesh(cx:number,cz:number,step:number,c:GenConfig):Mesh{
  const b=new Builder(),n=CHUNK/step,edge=n+1
  const heights=new Float32Array((n+3)**2)
  for(let j=-1;j<=n+1;j++)for(let i=-1;i<=n+1;i++)heights[(j+1)*(n+3)+i+1]=elevation(cx*CHUNK+i*step,cz*CHUNK+j*step,c)
  const h=(i:number,j:number)=>heights[(j+1)*(n+3)+i+1]
  for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
    const ix=b.vertex([cx*CHUNK+i*step,h(i,j),cz*CHUNK+j*step],norm([h(i-1,j)-h(i+1,j),2*step,h(i,j-1)-h(i,j+1)]),MAT.ground)
    if(i<n&&j<n)b.quad(ix,ix+1,ix+edge+1,ix+edge)
  }
  for(const border of [Array.from({length:edge},(_,i)=>i),Array.from({length:edge},(_,i)=>n*edge+i),Array.from({length:edge},(_,j)=>j*edge),Array.from({length:edge},(_,j)=>j*edge+n)]){
    let prev=-1;for(let k=0;k<border.length;k++){const a=border[k],ix=a*8,v=b.vertex([b.v[ix],b.v[ix+1]-step*1.4,b.v[ix+2]],[0,1,0],MAT.ground);if(k)b.quad(border[k-1],a,v,prev);prev=v}
  }
  return b.finish()
}

