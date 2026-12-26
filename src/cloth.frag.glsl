#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 size; uniform float dpr, s, T, rows; uniform vec3 hand, other, gilt; uniform ivec2 grid;
uniform sampler2D W, F, O;   // warp colour + "warp on top" bit, weft colour, thread offsets and cuts
out vec4 outc;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
ivec2 cl(int i,int j){return clamp(ivec2(i,j),ivec2(0),grid-1);}
float top(int i,int j){return step(.5,texelFetch(W,cl(i,j),0).a);}
float yarn(float d,float a,float id){
  return 1.+.13*sin(6.283*(a/s*1.7+d*.55+id*.37))+.22*(noise(vec2(a*.9,d*3.+id*17.))-.5)+.16*(noise(vec2(a*.035,id*9.))-.5);}
// Where a point lies on a cut thread. x: 1 in the gap. y: 1 on the gold that mends it.
// z: how far the loose end bends aside.
vec3 snip(float cut,float along,float id){
  if(cut==0.) return vec3(0);
  float d=abs(along-(abs(cut)-1.)), gap=4.6+1.6*hash(vec2(id,floor(along*7.)))+hash(vec2(id,2.));
  if(cut<0.) return vec3(0,step(d,5.),0);
  return vec3(step(d,gap),0,(hash(vec2(id,5.))-.5)*3.4*exp(-max(0.,d-gap)*.55));}
void main(){
  vec2 p=vec2(gl_FragCoord.x,size.y*dpr-gl_FragCoord.y)/dpr;
  vec2 v=p-hand.xy; float R=s*11.;
  float m=1.-hand.z*exp(-dot(v,v)/(R*R));
  vec2 q=hand.xy+v*m;
  // a second hand, when two people play
  vec2 w=p-other.xy; float m2=1.-other.z*exp(-dot(w,w)/(R*R));
  q-=w*(1.-m2); m*=m2;
  float r=s*.475;
  int ci=int(floor(q.x/s))+1, cj=int(floor(q.y/s))+1, wi=0, fj=0;
  float dw=9., df=9.;
  float hole=0.; bool giltW=false, giltF=false;
  float gx=q.x/s+.5, gy=q.y/s+.5;
  float pinX=sin(3.1416*clamp(q.y/size.y,0.,1.)), pinY=sin(3.1416*clamp(q.x/size.x,0.,1.));
  for(int k=-2;k<=2;k++){
    int i=clamp(ci+k,0,grid.x-1), j=clamp(cj+k,0,grid.y-1);
    float reach=(T-hash(vec2(i,3))*.5)/.8*size.y;
    vec4 o=texelFetch(O,ivec2(i,0),0);
    vec3 c=snip(o.b,gy,float(i));
    float a=((q.x-(float(i)-.5)*s)/m-o.r*pinX)/r+c.z;
    if(c.x>0.) hole=max(hole,smoothstep(1.7,.6,abs(a)));
    else if(abs(a)<abs(dw)&&q.y<reach){dw=a;wi=i;giltW=c.y>0.;}
    float run=(T-.8-(rows-float(j))*3./rows)/.5*size.x;
    float x=(j&1)==0?q.x:size.x-q.x;
    o=texelFetch(O,ivec2(j,0),0);
    c=snip(o.a,gx,float(j)+.5);
    float b=((q.y-(float(j)-.5)*s)/m-o.g*pinY)/r+c.z;
    if(c.x>0.) hole=max(hole,smoothstep(1.7,.6,abs(b)));
    else if(abs(b)<abs(df)&&x<run){df=b;fj=j;giltF=c.y>0.;}
  }
  bool hw=abs(dw)<1., hf=abs(df)<1.;
  vec3 L=normalize(vec3(-.5,-.6,.75)), col=vec3(.075,.03,.05);
  float sx=smoothstep(0.,1.,fract(gx)), sy=smoothstep(0.,1.,fract(gy));
  int i0=int(floor(gx)), j0=int(floor(gy));
  float zw=sqrt(max(0.,1.-dw*dw)), zf=sqrt(max(0.,1.-df*df));
  float a0=top(wi,j0),a1=top(wi,j0+1),b0=1.-top(i0,fj),b1=1.-top(i0+1,fj);
  float ew=mix(a0,a1,sy), ef=mix(b0,b1,sx);
  // gold thread lies over the cloth, in slanting stitches
  if(giltW) ew=mix(ew,1.,.8); if(giltF) ef=mix(ef,1.,.8);
  bool warp=hw&&(!hf||ew+.4*zw>ef+.4*zf);
  if(warp){
    vec3 c=mix(texelFetch(W,cl(wi,j0),0).rgb,texelFetch(W,cl(wi,j0+1),0).rgb,sy);
    if(giltW) c=gilt*(.72+.4*smoothstep(-.3,.5,sin(6.283*(gy*.9+dw*.22))));
    vec3 n=normalize(vec3(dw,-(a1-a0)*.8*sin(3.1416*sy),zw+.35));
    col=c*(.42+.72*max(0.,dot(n,L)))*mix(.62,1.,ew)*yarn(dw,q.y,float(wi));
  }else if(hf){
    vec3 c=mix(texelFetch(F,cl(i0,fj),0).rgb,texelFetch(F,cl(i0+1,fj),0).rgb,sx);
    if(giltF) c=gilt*(.72+.4*smoothstep(-.3,.5,sin(6.283*(gx*.9+df*.22))));
    vec3 n=normalize(vec3(-(b1-b0)*.8*sin(3.1416*sx),df,zf+.35));
    col=c*(.42+.72*max(0.,dot(n,L)))*mix(.62,1.,ef)*yarn(df,q.x,float(fj)+.5);
  }
  col*=1.-.5*hole;
  // slow folds, so the cloth hangs instead of lying flat
  float fold=noise(vec2(p.x*.0052+p.y*.0012,p.y*.0009+4.));
  col*=.8+.46*smoothstep(.15,.85,fold);
  outc=vec4(col,1.);
}
