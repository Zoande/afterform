export const defaults={resolution:480,pixel:false,haze:.72,heightFog:.65,mist:.48,grade:.85,exposure:1.04,contrast:1.08,grain:.40,dither:.2,painter:.55,vignette:.64,night:1.28,beam:38,power:1.15,fov:63,sensitivity:2.4,debug:0,volume:.45,quality:1}
export type Settings=typeof defaults
export const presets={
  'Original direction':{...defaults},
  'Oxide storm':{...defaults,haze:.97,heightFog:.9,mist:.78,grade:1.05,contrast:1.02},
  'Sickly daylight':{...defaults,haze:.77,heightFog:.87,mist:.88,grade:.91,exposure:1.08},
  'Cold night':{...defaults,haze:.8,exposure:1.16,night:1.65,contrast:1.02,grain:.31}
}
export const ranges:Partial<Record<keyof Settings,[number,number,number]>>={resolution:[320,960,80],haze:[.2,1.3,.01],heightFog:[0,1.5,.01],mist:[0,1.5,.01],grade:[0,1.6,.01],exposure:[.5,1.8,.01],contrast:[.65,1.5,.01],grain:[0,1,.01],dither:[0,1,.01],painter:[0,1,.01],vignette:[0,1.5,.01],night:[.7,2.4,.01],beam:[12,65,1],power:[.3,2,.01],fov:[45,90,1],sensitivity:[.5,6,.1],volume:[0,1,.01],quality:[0,2,1],debug:[0,5,1]}
export function readSettings(value:unknown):Settings{
  const result={...defaults};if(!value||typeof value!=='object')return result
  for(const [k,r] of Object.entries(ranges)){const n=(value as Record<string,unknown>)[k];if(typeof n==='number'&&Number.isFinite(n))Object.assign(result,{[k]:Math.min(r[1],Math.max(r[0],n))})}
  result.pixel=(value as Settings).pixel===true;return result
}

