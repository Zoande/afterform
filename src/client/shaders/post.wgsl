@group(0) @binding(1) var scene:texture_2d<f32>;
@group(0) @binding(2) var optical:sampler;
@fragment fn finish(f:Full)->@location(0) vec4f{
  let u=f.uv;let px=1./vec2f(textureDimensions(scene));var c=textureSample(scene,optical,u).rgb;
  let glow=max(vec3f(0),textureSample(scene,optical,u+px*2.).rgb-.65)+max(vec3f(0),textureSample(scene,optical,u-px*2.).rgb-.65);
  c+=glow*.085;
  let lum=dot(c,vec3f(.299,.587,.114));c=mix(vec3f(lum),c,g.detail.x);
  c=(c-.36)*g.film.y+.36;c*=g.optics.z;
  let corner=dot(u-.5,u-.5);c*=1.-corner*g.film.w;
  let grain=hash2(floor(f.pos.xy*.7)+floor(g.eye.w*12.));
  c+=(grain-.5)*g.film.x*.043+(hash2(floor(u/px))-.5)*g.detail.y*.019;
  return vec4f(clamp(c,vec3f(0),vec3f(1)),1);
}

