import type {GameEvent} from '../shared/simulation'
import type {Vec} from '../core/math'
export class FieldAudio{
  private ctx?:AudioContext;private master?:GainNode;private wind?:GainNode;private noise?:AudioBuffer;private lastFoot=0;private lastBreath=0
  async activate(){if(!this.ctx){
    this.ctx=new AudioContext();const a=this.ctx,m=this.master=a.createGain();m.gain.value=.4;m.connect(a.destination)
    const b=this.noise=a.createBuffer(1,a.sampleRate*3,a.sampleRate),arr=b.getChannelData(0);let last=0
    for(let i=0;i<arr.length;i++){last=(last+(Math.random()*2-1)*.025)/1.021;arr[i]=last*4}
    const src=a.createBufferSource();src.buffer=b;src.loop=true;const filt=a.createBiquadFilter();filt.type='lowpass';filt.frequency.value=620;this.wind=a.createGain();this.wind.gain.value=.08;src.connect(filt).connect(this.wind).connect(m);src.start()
  }if(this.ctx.state==='suspended')await this.ctx.resume()}
  frame(pos:Vec,yaw:number,storm:number,volume:number,moving:boolean,run:boolean,exposure:number){
    const c=this.ctx;if(!c)return;this.master!.gain.setTargetAtTime(volume,c.currentTime,.12);this.wind!.gain.setTargetAtTime(.10+storm*.34+exposure*.04,c.currentTime,.7)
    const l=c.listener;if(l.positionX){l.positionX.value=pos[0];l.positionY.value=pos[1]+1.7;l.positionZ.value=pos[2];l.forwardX.value=Math.sin(yaw);l.forwardY.value=0;l.forwardZ.value=Math.cos(yaw);l.upY.value=1}
    if(exposure>.19&&c.currentTime-this.lastBreath>2.65-exposure){this.lastBreath=c.currentTime;this.pulse([pos[0],pos[1]+1.7,pos[2]],530+exposure*520,.46,.10+exposure*.31)}
    if(moving&&c.currentTime-this.lastFoot>(run?.35:.49)){this.lastFoot=c.currentTime;this.pulse(pos,210,.085,.24)}
  }
  private pulse(pos:Vec,freq:number,length:number,gain:number){const c=this.ctx;if(!c||!this.noise)return
    const src=c.createBufferSource(),filter=c.createBiquadFilter(),amp=c.createGain(),p=c.createPanner()
    p.panningModel='equalpower';p.refDistance=2;p.positionX.value=pos[0];p.positionY.value=pos[1];p.positionZ.value=pos[2]
    filter.type='lowpass';filter.frequency.value=freq;amp.gain.setValueAtTime(gain,c.currentTime);amp.gain.exponentialRampToValueAtTime(.001,c.currentTime+length)
    src.buffer=this.noise;src.connect(filter).connect(amp).connect(p).connect(this.master!);src.start(0,Math.random());src.stop(c.currentTime+length);src.onended=()=>{src.disconnect();filter.disconnect();amp.disconnect();p.disconnect()}}
  event(e:GameEvent){const timbre:Record<GameEvent['type'],[number,number,number]>={hit:[1360,.14,.8],fall:[330,.8,1.3],pickup:[1900,.07,.29],drop:[450,.12,.6],build:[860,.22,.74],damage:[260,.34,.31],death:[130,.88,.36]};this.pulse(e.pos,...timbre[e.type])}
}

