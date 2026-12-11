@fragment fn sky(f:Full)->@location(0) vec4f{
  let uv=f.uv*vec2f(2,-2)+vec2f(-1,1);
  let ray=normalize(g.forward.xyz+g.right.xyz*uv.x*g.right.w+g.up.xyz*uv.y*g.up.w);
  let h=max(0.,ray.y);let day=g.sun.w;
  let hcol=horizon();
  let zenith=mix(vec3f(.042,.073,.102)*g.control.y,mix(vec3f(.299,.304,.306),vec3f(.40,.328,.271),g.air.z),day);
  var col=mix(hcol,zenith,smoothstep(-.04,.87,h));
  let sheet=ray.xz/(.12+h)*2.1;let vapour=fb(sheet*vec2f(.65,1.9)+vec2f(g.eye.w*.0017,0));
  let wisps=fb(sheet*vec2f(1.2,5.4)+vapour*2.6);
  col+=vec3f(.103,.091,.076)*(vapour*1.15+wisps*.75-.92)*smoothstep(.01,.21,h)*(.3+.7*day);
  let sun=normalize(g.sun.xyz);let glare=max(0.,dot(ray,sun));
  col+=day*vec3f(.26,.19,.105)*pow(glare,19.)*(1.-g.air.z*.55);
  let disk=smoothstep(.99934,.99963,glare);col+=vec3f(.39,.33,.23)*disk*(.32+.68*day)*(1.-vapour*.65)*(1.-g.air.y);
  let stars=step(.9988,hash2(floor(ray.xz/(.3+h)*710.)))*smoothstep(.08,.55,h);
  col+=stars*.14*(1.-day)*(1.-g.air.y);
  return vec4f(col,1);
}
@vertex fn dustVert(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Full{
  let k=f32(i);let wind=g.eye.w*(.14+g.air.z*3.5);
  let drift=vec3f(wind,sin(g.eye.w*.32+k)*.45,-wind*.24);
  let cell=vec3f(hash2(vec2f(k,2)),hash2(vec2f(k,4)),hash2(vec2f(k,6)))*26.;
  var p=g.eye.xyz+fract((cell+drift-g.eye.xyz)/26.+.5)*26.-13.;
  let uv=vec2f(f32((v<<1u)&2u),f32(v&2u));
  var diameter=.009+.032*g.air.z;
  if(i>=1024u){
    let colony=g.colonies[(i-1024u)/96u];let phase=fract(g.eye.w*.12+hash2(vec2f(k,7)));
    p=colony.xyz+vec3f((cell.x/26.-.5)*phase*3.+phase*1.4,2.1+phase*.85+(cell.y/26.-.5)*1.3,(cell.z/26.-.5)*phase*3.)*colony.w;
    diameter=.021*sin(phase*3.14159)*colony.w;
  }
  let d=(uv-.5)*diameter;
  return Full(project(p+g.right.xyz*d.x*(1.+g.air.z*3.)+g.up.xyz*d.y),uv);
}
@fragment fn dust(f:Full)->@location(0) vec4f{
  let a=max(0.,1.-length(f.uv-.5)*2.);
  return vec4f(mix(horizon(),vec3f(.77,.7,.5),.3),a*(.18+.36*g.air.z));
}

