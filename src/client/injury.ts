import {stream} from '../core/math'
const NS='http://www.w3.org/2000/svg'
function splash(seed:number,size:number){
  const rand=stream(seed),g=document.createElementNS(NS,'g'),left=rand()>.5
  const x=left?30+rand()*169:810+rand()*160,y=rand()*560,dir=left?1:-1
  for(let i=0;i<17;i++){
    const r=(i?1.2+rand()**2*9:18+rand()*22)*size,dx=i?dir*rand()**1.5*147:0,dy=i?(rand()-.5)*143:0
    const pts=Array.from({length:16},(_,j)=>{const t=j/16*Math.PI*2,l=r*(.55+rand()*.65+(j===4?rand()*.85:0));return [x+dx+Math.cos(t)*l,y+dy+Math.sin(t)*l*(1.15+size*.22)]})
    const path=document.createElementNS(NS,'path');let d='M '+(pts[15][0]+pts[0][0])/2+' '+(pts[15][1]+pts[0][1])/2
    pts.forEach((v,j)=>{const n=pts[(j+1)%16];d+=' Q '+v.join(' ')+' '+(v[0]+n[0])/2+' '+(v[1]+n[1])/2})
    path.setAttribute('d',d+'Z');path.setAttribute('fill',i%3?'#3b110e':'#672018');path.setAttribute('opacity',String(.48+rand()*.44));g.append(path)
  }return g
}
export class Injury{
  private last=-1;private serial=0
  constructor(private svg:SVGSVGElement){}
  set(hp:number,reduced:boolean){const n=Math.ceil((100-hp)/9)*(reduced?.5:1),count=Math.ceil(n)
    if(this.last===count)return;this.last=count;this.svg.replaceChildren();for(let i=0;i<count;i++)this.svg.append(splash(71+i*37,.54+i*.045))
    this.svg.style.opacity=reduced?'.48':'.86'
  }
  hit(reduced:boolean){const g=splash(951+ ++this.serial,reduced?.45:.9);this.svg.append(g);const a=g.animate([{opacity:1},{opacity:.63,offset:.3},{opacity:0}],{duration:4200+this.serial%3*500});a.onfinish=()=>g.remove()}
}

