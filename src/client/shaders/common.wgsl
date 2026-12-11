struct Frame {
  eye: vec4f, right: vec4f, up: vec4f, forward: vec4f,
  sun: vec4f, air: vec4f, optics: vec4f, film: vec4f,
  control: vec4f, torch: vec4f, shadowCenter: vec4f, detail: vec4f,
  lights: array<vec4f, 6>, colonies: array<vec4f, 2>,
}
@group(0) @binding(0) var<uniform> g:Frame;
fn hash2(p:vec2f)->f32{
  var h=fract(vec3f(p.xyx)*vec3f(.1031,.1030,.0973));
  h+=dot(h,h.yzx+33.33);return fract((h.x+h.y)*h.z);
}
fn noise(p:vec2f)->f32{
  let i=floor(p);let f=fract(p);let u=f*f*(3.-2.*f);
  return mix(mix(hash2(i),hash2(i+vec2f(1,0)),u.x),mix(hash2(i+vec2f(0,1)),hash2(i+1.),u.x),u.y);
}
fn fb(p:vec2f)->f32{return noise(p)*.52+noise(p*2.13+13.4)*.27+noise(p*4.29-4.)*.14+noise(p*8.6+22.)*.07;}
fn project(p:vec3f)->vec4f{
  let d=p-g.eye.xyz;let z=dot(d,g.forward.xyz);
  return vec4f(dot(d,g.right.xyz)/g.right.w,dot(d,g.up.xyz)/g.up.w,z*1.000075-.075,z);
}
fn lightClip(p:vec3f)->vec4f{
  let l=normalize(g.sun.xyz);let u=normalize(cross(vec3f(0,1,0),l));let v=cross(l,u);let d=p-g.shadowCenter.xyz;
  return vec4f(dot(d,u)/74.,dot(d,v)/74.,.5-dot(d,l)/230.,1.);
}
fn horizon()->vec3f{
  var day=mix(vec3f(.72,.585,.438),vec3f(.60,.58,.395),g.air.x);
  day=mix(day,vec3f(.73,.385,.227),g.air.z*.84);
  return mix(vec3f(.115,.17,.19)*g.control.y,day,g.sun.w);
}
struct Full { @builtin(position) pos:vec4f, @location(0) uv:vec2f }
@vertex fn full(@builtin(vertex_index) n:u32)->Full{
  let uv=vec2f(f32((n<<1u)&2u),f32(n&2u));
  return Full(vec4f(uv*vec2f(2,-2)+vec2f(-1,1),.99999,1),uv);
}

