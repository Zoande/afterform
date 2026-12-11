@group(0) @binding(1) var shadowMap:texture_depth_2d;
@group(0) @binding(2) var shadowSampler:sampler_comparison;
struct Vertex {
  @location(0) p:vec3f,@location(1) n:vec3f,@location(2) mat:vec2f,
  @location(3) origin:vec4f,@location(4) pose:vec4f,
}
struct Surface {
  @builtin(position) clip:vec4f,@location(0) p:vec3f,@location(1) n:vec3f,
  @location(2) material:vec2f,@location(3) fx:f32,@location(4) local:vec3f,
}
fn rotate(p:vec3f,yaw:f32,tilt:f32)->vec3f{
  let q=vec3f(p.x,p.y*cos(tilt)-p.z*sin(tilt),p.y*sin(tilt)+p.z*cos(tilt));
  return vec3f(q.x*cos(yaw)+q.z*sin(yaw),q.y,-q.x*sin(yaw)+q.z*cos(yaw));
}
fn worldPos(v:Vertex)->vec3f{return rotate(v.p*v.origin.w,v.pose.x,v.pose.y)+v.origin.xyz;}
@vertex fn vert(v:Vertex)->Surface{
  let p=worldPos(v);return Surface(project(p),p,rotate(v.n,v.pose.x,v.pose.y),v.mat,v.pose.z,v.p);
}
@vertex fn shadowVert(v:Vertex)->@builtin(position) vec4f{return lightClip(worldPos(v));}
fn shadowAt(p:vec3f,n:vec3f)->f32{
  let clip=lightClip(p+n*.09);let uv=clip.xy*vec2f(.5,-.5)+.5;
  let s=textureSampleCompareLevel(shadowMap,shadowSampler,uv,clip.z-.001);
  return mix(1.,s,1.-smoothstep(.88,.995,max(abs(clip.x),abs(clip.y))));
}
@fragment fn shade(v:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f{
  let p=v.p;let mat=i32(v.material.x+.5);let dist=distance(p,g.eye.xyz);let day=g.sun.w;
  var n=normalize(v.n);let sun=normalize(g.sun.xyz);let view=normalize(g.eye.xyz-p);
  let planar=p.xz+vec2f(p.y*.54,p.y*.82);
  let broad=fb(planar*.19);let grit=noise(planar*6.8);
  let fine=noise(planar*22.);let mineral=fb(planar*.053+15.);
  let growth=smoothstep(64.,155.,p.x+19.*sin(p.z*.013));let trench=smoothstep(82.,161.,-p.x+10.*sin(p.z*.014));
  let stratum=p.y*2.3+p.x*.18+sin(p.z*.13)*1.25+broad*1.7;
  let lamina=smoothstep(.35,.91,sin(stratum*3.1))*.50+smoothstep(.85,1.,sin(stratum*9.))*.17;
  var albedo=vec3f(.39,.228,.155);var emissive=vec3f(0);var sheen=0.;
  if(mat==0){
    let silt=mix(vec3f(.275,.18,.143),vec3f(.55,.414,.304),smoothstep(.26,.75,mineral));
    albedo=mix(silt,vec3f(.39,.363,.203),growth*.76);
    albedo=mix(albedo,vec3f(.22,.255,.245),trench*.82);
    let seams=abs(fract(p.y*.97+p.x*.043+p.z*.019+broad*.49)-.5);
    albedo*=.76+.32*broad+.23*grit+.18*smoothstep(.02,.13,seams);
    albedo+=vec3f(.10,.08,.052)*smoothstep(.64,.8,mineral)*smoothstep(.45,.7,grit);
    let ripple=sin(p.x*3.4+p.z*1.6+broad*11.)*.5+.5;
    albedo*=1.-.085*(1.-smoothstep(.0,.13,seams))-.047*ripple*(1.-smoothstep(8.,40.,dist));
    n=normalize(n+vec3f((grit-.5)*.24,0,(fine-.5)*.2)*exp(-dist*.019));
  }else if(mat==1){
    albedo=mix(vec3f(.218,.159,.131),vec3f(.47,.35,.27),broad*.86+lamina*.36);
    albedo*=.82+.24*grit+.23*lamina;albedo=mix(albedo,vec3f(.23,.257,.256)*(.7+broad*.48),trench*.75);
  }else if(mat==2){
    albedo=mix(vec3f(.31,.212,.158),vec3f(.66,.546,.365),broad*.85+grit*.15);
    albedo*=.83+.18*sin(p.y*10.+broad*7.)*.5+.15*broad;
  }else if(mat==3){albedo=mix(vec3f(.153,.105,.093),vec3f(.36,.235,.156),broad);albedo*=.83+.22*grit;sheen=.13;
  }else if(mat==4){albedo=vec3f(.37,.154,.105)*(.66+.57*broad);sheen=.24;
  }else if(mat==5||mat==8){
    albedo=select(vec3f(.385,.19,.154),vec3f(.455,.382,.207),mat==8)*(.67+broad*.6);
    let vein=abs(sin(v.local.y*12.+broad*7.+v.local.x*5.));albedo*=.8+.2*smoothstep(.1,.6,vein);
    sheen=.3;albedo+=vec3f(.14,.059,.03)*pow(1.-abs(dot(n,view)),2.);
  }else if(mat==6){
    albedo=vec3f(.105,.32,.28);emissive=vec3f(.16,.60,.49)*(.42+.7*broad)*(.88+.12*sin(g.eye.w*.7+p.x));
  }else if(mat==7){albedo=mix(vec3f(.19,.20,.185),vec3f(.40,.27,.18),smoothstep(.43,.71,broad));sheen=.25;
  }else{albedo=vec3f(.65,.39,.15);}
  let cloud=.82+.18*noise(p.xz*.023+g.eye.w*.002);
  let direct=max(0.,dot(n,sun));let contact=shadowAt(p,n);
  let stepped=mix(direct,floor(direct*11.+.5)/11.,g.film.z);
  let skyLight=(.76+.24*n.y);
  let indoor=(1.-smoothstep(3.8,5.5,abs(p.x)))*(1.-smoothstep(-5.,1.,p.z))*smoothstep(-20.,-16.,p.z);
  let daylight=day*(1.-indoor*.91);
  let ambient=mix(vec3f(.25,.36,.41)*g.control.y,vec3f(.60,.55,.49),daylight)*skyLight;
  var color=albedo*(ambient+vec3f(1.0,.83,.62)*stepped*cloud*contact*daylight*.89)*v.material.y;
  color+=sheen*vec3f(.48,.37,.27)*pow(max(0.,dot(n,normalize(sun+view))),22.)*contact*daylight;
  color+=emissive;
  for(var i=0u;i<6u;i++){
    let light=g.lights[i];let delta=light.xyz-p;let d2=dot(delta,delta);
    color+=albedo*vec3f(.29,.83,.73)*light.w/(1.+d2*.44)*(.33+.67*max(0.,dot(normalize(delta+.0001),n)));
  }
  let beam=smoothstep(.79,.982,dot(-view,g.forward.xyz))*pow(max(0.,1.-dist/g.torch.y),1.55);
  color+=albedo*vec3f(1.,.91,.73)*beam*g.torch.x*g.torch.z*(.25+.75*max(dot(view,n),0.))*2.25;
  let density=(.0023+.0059*g.air.w+.0115*g.air.z);
  let mist=exp(-max(0.,p.y-g.eye.y+2.)*.19)*g.optics.y*(.55+.45*noise(p.xz*.023+g.eye.w*.004));
  let transmission=exp(-dist*(density*(.74+.44*g.optics.x)+mist*.004));
  color=mix(horizon(),color,transmission);
  if(v.fx>1.5){color=mix(color,vec3f(.93,.22,.11),.67);}else if(v.fx>.5){color=mix(color,vec3f(.28,.83,.62),.55);}
  if(g.control.x==1.){color=n*.5+.5;}if(g.control.x==2.){color=vec3f(1.-exp(-dist*.018));}
  if(g.control.x==3.){color=mix(vec3f(.12),vec3f(.9,.48,.12),1.-transmission);}
  if(g.control.x==4.){let grid=min(fract(p.xz/64.),1.-fract(p.xz/64.));color=mix(color,vec3f(.3,.9,.7),1.-smoothstep(.001,.008,min(grid.x,grid.y)));}
  if(g.control.x==5.){color=vec3f(stepped*contact*.8+.17);}
  return vec4f(color,1);
}

