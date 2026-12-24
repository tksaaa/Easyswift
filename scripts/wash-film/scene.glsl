#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform vec2 res, tile; uniform int seed; uniform float T, dirt, fIn, fOut, spray, water, joy, wet, gleam;
uniform vec3 camP, camT; uniform float camF, spinC, spinV; uniform vec2 shift;
uniform vec3 carP, vanP; uniform float vanA, steer; uniform vec3 J[16]; uniform vec3 noz, aim, hose[7]; uniform int showMan; uniform sampler2D decal,badge;
out vec4 O;
#define PI 3.14159265
uint rs; uint pcg(){ rs=rs*747796405u+2891336453u; uint w=((rs>>((rs>>28u)+4u))^rs)*277803737u; return (w>>22u)^w; }
float rnd(){ return float(pcg())/4294967296.; }
float dim(int k){ uint h=uint(gl_FragCoord.x)*73856093u^uint(gl_FragCoord.y)*19349663u^uint(k)*83492791u; h=(h^(h>>16u))*0x45d9f3bu; h=(h^(h>>16u))*0x45d9f3bu; h^=h>>16u; return fract(float(h>>8u)/16777216.+fract(float(seed)*pow(1.1127756842787,-float(k+1)))); }
int bnc=0; float r1(){ return bnc==0?dim(3):rnd(); } float r2(){ return bnc==0?dim(4):rnd(); }
float h13(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.5+vn(p*2.03+7.)*.27+vn(p*4.1+3.)*.15+vn(p*8.3)*.08; }
float smax(float a,float b,float k){ float h=max(k-abs(a-b),0.)/k; return max(a,b)+h*h*k*.25; }
float smin(float a,float b,float k){ return -smax(-a,-b,k); }
float box(vec3 p,vec3 b,float r){ vec3 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r; }
float box2(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float cap(vec3 p,vec3 a,vec3 b,float r1,float r2){ vec3 pa=p-a,ba=b-a; float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.); return length(pa-ba*h)-mix(r1,r2,h); }
float seg(vec2 p,vec2 a,vec2 b){ vec2 pa=p-a,ba=b-a; return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.)); }
/* half-plane through two outline points a→b, inside on the right of travel (clockwise outline) */
float hp(vec2 p,vec2 a,vec2 b){ vec2 d=normalize(b-a); return dot(p-a,vec2(-d.y,d.x)); }
void add(inout vec2 r,float d,float m){ if(d<r.x) r=vec2(d,m); }
vec2 rot(vec2 p,float a){ float c=cos(a),s=sin(a); return vec2(c*p.x-s*p.y,s*p.x+c*p.y); }

void wheel(inout vec2 r,vec3 p,float R,float a,float hw){ // p relative to the wheel centre, +y outwards
  float l=length(p.xz), bd=max(l-R,abs(p.y)-hw); if(bd>.12){ add(r,bd,6.); return; }
  float ri=R*.70; vec2 q=vec2(l-(R+ri)*.5,p.y); float ty=box2(q,vec2((R-ri)*.5,hw),.045);
  float an=atan(p.z,p.x)+a; ty+=.004*smoothstep(.3,.6,abs(fract(an*50./(2.*PI))-.5)*2.)*smoothstep(R-.05,R-.02,l);
  ty+=.0025*smoothstep(.004,.0,abs(l-(R-.045))); add(r,ty,6.);
  if(l<ri+.03){ float rim=box2(vec2(l-ri+.008,p.y-.005),vec2(.012,hw*.92),.006); add(r,rim,5.);
    float k=2.*PI/5.; float b=mod(an+k*.5,k)-k*.5; vec2 s=l*vec2(cos(b),abs(sin(b))); float dish=hw*.52+.05*smoothstep(0.,ri,l);
    float sp=max(abs(s.y-.035-.10*s.x)-mix(.017,.012,s.x/ri),abs(p.y-dish)-.022); sp=max(sp,l-ri); add(r,sp*.8,5.);
    add(r,box2(vec2(l,p.y-hw*.58),vec2(.055,.035),.012),5.); add(r,box2(vec2(l,p.y-hw*.80),vec2(.030,.008),.004),3.);
    add(r,box2(vec2(l,p.y-.02),vec2(ri*.70,.010),.003),4.); add(r,max(l-ri,abs(p.y+.04)-.01),12.); }
}
/* ── the customer's car: a generic boxy off-roader, front = +x ── */
float suvBody(vec3 p){ // p.y already mirrored
  vec2 s=p.xz; float k=.07;
  float top=p.x>0.?max(hp(p.xy,vec2(1.0,.955),vec2(2.02,.925)),smax(hp(p.xy,vec2(2.02,.925),vec2(2.27,.78)),p.x-2.335+.10*p.y*p.y,.12)):smax(p.y-.955,smax(hp(p.yx*vec2(1,-1),vec2(.72,2.30),vec2(.90,2.18)),-p.x-2.30,.1),.1);
  float side=max(p.y-.955,max(dot(p.yz-vec2(.945,.62),normalize(vec2(1.,-.22))),dot(p.yz-vec2(.952,1.02),normalize(vec2(1.,.16)))));
  float L=smax(smax(top,side,k),smax(max(dot(s-vec2(1.28,1.195),normalize(vec2(.085,1.))),dot(s-vec2(2.27,1.11),normalize(vec2(1.,1.1)))),.36-p.z,.05),k);
  L=smax(L,dot(s-vec2(2.20,.40),normalize(vec2(1.,-1.6))),.05);
  float G=smax(smax(dot(s-vec2(1.26,1.19),normalize(vec2(.61,.545))),dot(p.yz-vec2(.905,1.18),normalize(vec2(1.,.24))),.08),smax(smax(p.z-1.86+.012*p.x*p.x*.5,dot(s-vec2(-2.26,1.16),normalize(vec2(-1.,.17))),.10),1.0-p.z,.02),.09);
  return smin(L,G,.035);
}
vec2 suv(vec3 p0,bool full){
  vec3 p=p0; float sgn=sign(p.y); p.y=abs(p.y); float bb=box(p-vec3(0,0,.95),vec3(2.42,1.25,1.0),0.); if(bb>.35) return vec2(bb+.02,0.);
  float d=suvBody(p); vec2 w=vec2(p.x>0.?p.x-1.42:p.x+1.42,p.z-.40); float wl=length(w);
  float dc=max(d,-max(wl-.475,.52-p.y)); vec2 s=p.xz; float mt=1.;
  if(dc<.06&&full){ float g=1.;
    if(p.z>1.19&&p.y>.70){ // side glass
      float a=max(max(1.235-s.y,s.y-1.735),max(dot(s-vec2(1.03,1.235),normalize(vec2(.5,.41))),.055-s.x)), b=max(max(1.235-s.y,s.y-1.735),max(s.x+.015,-.98-s.x)), c=max(max(1.235-s.y,s.y-1.73),max(s.x+1.07,dot(s-vec2(-2.03,1.3),normalize(vec2(-1.,.22))))); float wdw=min(a,min(b,c));
      if(wdw<0.) mt=2.; g=min(g,abs(wdw)); if(wdw>0.&&wdw<.028) mt=3.; }
    if(s.x>.60&&p.z>1.215){ float ws=max(max(p.y-.80+.26*(p.z-1.2),p.z-1.775),1.23-p.z); if(ws<0.&&p.y<.82) mt=2.; if(p.y<.80) g=min(g,abs(ws)); }
    if(s.x<-2.0&&p.z>1.24){ float ws=max(max(p.y-.70,p.z-1.72),1.27-p.z); if(ws<0.) mt=2.; g=min(g,abs(ws)); }
    if(p.y>.80&&p.z<1.80&&p.z>.44){ float sm=min(min(seg(s,vec2(1.12,1.18),vec2(1.10,.66)),seg(s,vec2(1.10,.66),vec2(.90,.47))),min(seg(s,vec2(.02,1.80),vec2(.02,.47)),min(seg(s,vec2(-1.02,1.80),vec2(-1.02,.98)),seg(s,vec2(-1.02,.98),vec2(-.86,.70))))); g=min(g,sm); }
    if(s.x>1.27&&p.z>1.0){ g=min(g,seg(p.xy,vec2(1.30,.80),vec2(2.20,.72))); d=dc; dc-=.012*smoothstep(.50,.42,p.y)*smoothstep(1.35,1.6,s.x); }
    if(s.x>2.0){ float lp=box2(vec2(p.y-.725,p.z-.955),vec2(.175,.10),.03); if(lp<0.) mt=8.; g=min(g,abs(lp)); float gr=box2(p.yz-vec2(0,.955),vec2(.53,.105),.02); if(gr<0.) mt=3.; g=min(g,abs(gr)); }
    if(s.x<-2.1){ float tl=box2(vec2(p.y-.84,p.z-.98),vec2(.09,.16),.02); if(tl<0.) mt=9.; g=min(g,abs(tl)); }
    dc+=.009*smoothstep(.006,.0025,g); if(g<.0035) mt=12.;
  }
  vec2 r=vec2(dc,mt);
  // cladding and add-ons
  float ex=d-.022; add(r,smax(ex,max(wl-.555,.475-wl),.015),3.); add(r,smax(ex,max(.33-p.z,max(p.z-.485,abs(p.x-.05)-1.0)),.015),3.);
  float fb=smax(d-.030,max(p.z-.775+.05*p.y,1.93-p.x),.03); fb=max(fb,-max(wl-.475,.52-p.y)); add(r,fb,3.); add(r,smax(d-.028,max(p.z-.70,p.x+1.93),.03)+(wl<.475?.1:0.),3.);
  if(p.x>1.65){ add(r,smax(d-.048,max(p.y-.40+.25*(p.z-.36),p.z-.53),.02),5.);
    if(p.y<.52){ vec3 q=p-vec3(2.340,0,.955); q.z-=clamp(round(q.z/.052),-1.,1.)*.052; add(r,box(q,vec3(.012,.50,.013),.006),3.); }
    add(r,box(p-vec3(2.346,0,1.052),vec3(.010,.88,.010),.005),7.);
    vec3 q=p-vec3(2.328,.725,.935); q.y=abs(q.y)-.078; add(r,box(q,vec3(.016,.058,.050),.014),7.); add(r,max(box(q,vec3(.020,.070,.062),.018),-box(q,vec3(.05,.060,.052),.014)),4.);
    add(r,box(p-vec3(2.335,.72,.62),vec3(.03,.13,.028),.012),7.5); add(r,box(p-vec3(2.375,.52,.50),vec3(.03,.022,.05),.015),19.);
    add(r,box(p-vec3(2.375,0,.655),vec3(.010,.24,.055),.006),10.); }
  else { add(r,box(p-vec3(-2.335,0,1.0),vec3(.010,.24,.055),.006),10.); }
  if(p.y>.74){ vec3 m=p-vec3(.93,1.10,1.285); m.x+=.25*m.y*m.y; add(r,box(m,vec3(.065,.125,.085),.04),1.); add(r,box(p-vec3(.95,.98,1.225),vec3(.035,.07,.022),.015),3.);
    for(int i=0;i<2;i++){ float hx=i==0?.18:-.80; add(r,box(p-vec3(hx,.972,1.06),vec3(.10,.012,.015),.01),4.); } }
  if(p.z>1.45){ add(r,box(p-vec3(-.65,.66,1.915),vec3(1.18,.020,.018),.014),5.); vec3 q=p-vec3(-.65,.66,1.885); q.x-=clamp(round(q.x/1.08),-1.,1.)*1.08; add(r,box(q,vec3(.05,.018,.03),.01),3.); }
  add(r,box(p-vec3(0,0,.52),vec3(1.95,.55,.16),.05),12.);
  float x0=p.x>0.?1.42:-1.42; vec3 q=p-vec3(x0,.835,.40); if(p.x>0.) q.xy=rot(q.xy,-steer*sgn); wheel(r,q,.40,spinC,.125);
  return r;
}
/* ── the EasySwift van, front = +x ── */
float vanBody(vec3 p){ vec2 s=p.xz;
  float top=p.x>0.?smax(hp(p.xy,vec2(1.5,.94),vec2(2.15,.90)),smax(hp(p.xy,vec2(2.15,.90),vec2(2.46,.72)),p.x-2.56+.14*p.y*p.y,.16),.12):smax(p.y-.94,-p.x-2.58,.16);
  float side=max(dot(p.yz-vec2(.94,1.10),normalize(vec2(1.,.10))),p.y-.94);
  float prof=smax(smax(dot(s-vec2(2.42,1.12),normalize(vec2(.80,.66))),dot(s-vec2(2.55,.75),normalize(vec2(1.,.28))),.12),smax(p.z-2.17+.02*p.x*p.x*.3,dot(s-vec2(-2.58,1.2),normalize(vec2(-1.,.09))),.14),.14);
  return smax(smax(smax(top,side,.08),prof,.16),.30-p.z,.05); }
vec2 van(vec3 p0,bool full){
  vec3 p=p0; p.y=abs(p.y); float bb=box(p-vec3(0,0,1.28),vec3(2.66,1.22,1.32),0.); if(bb>.35) return vec2(bb+.02,0.);
  float d=vanBody(p); vec2 w=vec2(p.x>0.?p.x-1.62:p.x+1.42,p.z-.35); float wl=length(w); float dc=max(d,-max(wl-.42,.5-p.y)); vec2 s=p.xz; float mt=11.;
  if(dc<.06&&full){ float g=1.;
    if(p.y>.62&&s.x<2.06&&s.y>1.0){ float a=max(max(1.24-s.y,s.y-1.86),max(dot(s-vec2(2.02,1.24),normalize(vec2(.66,.56))),.86-s.x)); a=smax(a,a,.05); if(a<0.) mt=2.; g=min(g,abs(a)); if(a>0.&&a<.02) mt=3.; }
    if(p.y>.7&&p.z>.4){ float sm=min(min(seg(s,vec2(.78,2.02),vec2(.78,.42)),seg(s,vec2(-.52,2.02),vec2(-.52,.42))),min(seg(s,vec2(2.10,1.18),vec2(2.06,.76)),seg(s,vec2(-.52,2.02),vec2(.78,2.02)))); g=min(g,sm); }
    if(s.x>1.35&&p.z>1.2){ float ws=max(max(p.y-.80+.16*(p.z-1.2),p.z-1.96),1.24-p.z); if(ws<0.&&dot(normalize(vec2(.8,.66)),s-vec2(2.42,1.12))>-.09) { mt=2.; } if(p.y<.80) g=min(g,abs(ws)); }
    if(s.x>2.1){ float lp=max(max(p.y-.90,.52-p.y),max(p.z-1.05-.10*(p.y-.6),.82-p.z)); if(lp<0.) mt=8.; g=min(g,abs(lp)); float gr=box2(p.yz-vec2(0,.80),vec2(.46,.065),.03); if(gr<0.) mt=3.; float gl=box2(p.yz-vec2(0,.42),vec2(.72,.09),.04); if(gl<0.) mt=3.; }
    if(s.x<-2.4){ float tl=box2(vec2(p.y-.86,p.z-1.05),vec2(.07,.25),.02); if(tl<0.) mt=9.; }
    dc+=.009*smoothstep(.006,.0025,g); if(g<.0035) mt=12.; }
  vec2 r=vec2(dc,mt);
  if(p.x>1.9){ add(r,box(p-vec3(2.47,.70,.93),vec3(.05,.10,.035),.02),7.); add(r,box(p-vec3(2.575,0,.58),vec3(.010,.24,.055),.006),10.); }
  if(p.y>.85){ add(r,box(p-vec3(1.86,1.09,1.40),vec3(.055,.10,.14),.045),11.5); add(r,box(p-vec3(1.87,.96,1.29),vec3(.03,.09,.025),.02),3.); add(r,box(p-vec3(.64,.952,1.10),vec3(.09,.012,.016),.01),3.); add(r,box(p-vec3(-.40,.952,1.10),vec3(.012,.012,.08),.01),3.); }
  if(p.z>2.05){ add(r,box(p-vec3(-.7,.60,2.235),vec3(1.1,.018,.018),.012),5.); vec3 q=p-vec3(-.7,0,2.235); q.x-=clamp(round(q.x/.95),-1.,1.)*.95; add(r,box(q,vec3(.022,.62,.018),.01),5.);
    vec3 t=p0-vec3(-.75,.18,2.405); add(r,max(length(t.yz)-.155,abs(t.x)-.62)-.01,18.5); t.x-=clamp(round(t.x/.42),-1.,1.)*.42; add(r,max(length(t.yz)-.172,abs(t.x)-.02),4.); }
  add(r,box(p-vec3(0,0,.44),vec3(2.2,.55,.14),.05),12.); wheel(r,p-vec3(p.x>0.?1.62:-1.42,.82,.35),.35,spinV,.11); return r;
}
/* ── the washer, seen from behind; joints come from the script ── */
/* 0 pelvis 1 chest 2 neck 3 head 4,5 shoulders 6,7 elbows 8,9 hands 10,11 hips 12,13 knees 14,15 ankles */
uniform vec3 fwd;
vec2 man(vec3 p){
  vec2 r=vec2(1e3,0.); vec3 c=(J[0]+J[3])*.5; float bb=box(p-vec3(J[0].xy,.95),vec3(.85,.85,1.05),0.);
  if(bb<.3){ vec3 rt=normalize(vec3(-fwd.y,fwd.x,0)); // local frame: x forward, y left, z up
    vec3 q=vec3(dot(p-J[1],vec3(fwd.xy,0)),dot(p-J[1],rt),p.z-J[1].z);
    float wr=(vn(p*vec3(9,9,16))-.5)*.016+(vn(p*vec3(21,21,30))-.5)*.006;
    float tw=mix(.142,.20,smoothstep(-.32,.10,q.z)); float tor=(length(vec3(q.x/ .125,q.y/tw,0.))-1.)*.115; tor=smax(tor,abs(q.z+.13)-.36,.14);
    float sh=min(cap(p,J[1]+rt*.05+vec3(0,0,.13),J[4],.085,.074),cap(p,J[1]-rt*.05+vec3(0,0,.13),J[5],.085,.074)); tor=smin(tor,sh,.09);
    vec3 s1=mix(J[4],J[6],.72),s2=mix(J[5],J[7],.72); float slv=min(cap(p,J[4],s1,.074,.066),cap(p,J[5],s2,.074,.066)); tor=smin(tor,slv,.045); tor=smin(tor,cap(p,J[2]-vec3(0,0,.045),J[2]-vec3(0,0,.02),.070,.066),.03);
    add(r,(tor+wr)*.85,13.);
    float skin=min(min(cap(p,J[4],J[6],.050,.043),cap(p,J[6],J[8],.043,.030)),min(cap(p,J[5],J[7],.050,.043),cap(p,J[7],J[9],.043,.030)));
    skin=min(skin,min(length((p-J[8])*vec3(1,1,.85))-.047,length((p-J[9])*vec3(1,1,.85))-.047)); skin=smin(skin,cap(p,J[2]-vec3(0,0,.03),J[3]-vec3(0,0,.06),.058,.056),.03);
    vec3 h=vec3(dot(p-J[3],vec3(fwd.xy,0)),dot(p-J[3],rt),p.z-J[3].z); float hd=(length(h/vec3(.100,.078,.118))-1.)*.085; hd=smin(hd,length(h-vec3(.03,0,-.075))-.052,.04); float ear=length((vec3(h.x+.0,abs(h.y)-.082,h.z+.012))/vec3(1.,.5,1.4))-.022; skin=smin(skin,min(hd,ear),.012); add(r,skin,15.);
    add(r,max(hd-.006,max(h.x-.015,max(abs(h.z-.0)-.065,-.02-h.z*.9-.04))),21.);
    float cp=max((length((h-vec3(-.005,0,.030))/vec3(.112,.092,.105))-1.)*.09,.030-h.z); cp=min(cp,box(h-vec3(.125,0,.040-.25*h.y*h.y*8.),vec3(.065,.075-.03*smoothstep(.10,.19,h.x),.006),.005)); add(r,cp*.8,16.); add(r,box(h-vec3(-.104,0,.045),vec3(.006,.030,.008),.004),19.);
    vec3 b=J[0]; float leg=min(smin(cap(p,J[10],J[12],.092,.066),cap(p,J[12],J[14],.068,.060),.03),smin(cap(p,J[11],J[13],.092,.066),cap(p,J[13],J[15],.068,.060),.03));
    vec3 pq=vec3(dot(p-b,vec3(fwd.xy,0)),dot(p-b,rt),p.z-b.z); leg=smin(leg,(length(pq/vec3(.122,.160,.13))-1.)*.115,.07); leg+=(vn(p*vec3(12,12,20))-.5)*.022*smoothstep(1.0,.2,p.z)+(vn(p*30.)-.5)*.004;
    leg=max(leg,.085-p.z); add(r,leg*.85,14.); add(r,max((length(pq.xy/vec2(.118,.152))-1.)*.12,abs(pq.z-.115)-.018),17.);
    for(int i=0;i<2;i++){ vec3 a=J[14+i]; vec3 f=vec3(dot(p-a,vec3(fwd.xy,0)),dot(p-a,rt),p.z-a.z); float bt=smin(box(f-vec3(.055,0,-.045),vec3(.135,.046,.045),.04),cap(f,vec3(-.01,0,-.02),vec3(-.01,0,.05),.052,.050),.04); add(r,bt,17.); add(r,box(f-vec3(.055,0,-.082),vec3(.136,.046,.010),.01),12.); }
    // the lance
    vec3 u=normalize(noz-J[8]); add(r,cap(p,J[8]-u*.12,J[8]+u*.10,.024,.020),18.); add(r,cap(p,J[8]+u*.10,noz-u*.05,.0105,.0105),4.); add(r,cap(p,noz-u*.09,noz,.018,.013),19.); add(r,cap(p,J[8],J[8]-vec3(0,0,.09)-u*.03,.018,.016),18.);
  } else add(r,bb,0.);
  float hb=box(p-(hose[1]+hose[6])*.5,abs(hose[6]-hose[1])*.5+vec3(.5,.5,.9),0.); if(hb<.2){ for(int i=0;i<6;i++) add(r,cap(p,hose[i],hose[i+1],.013,.013),18.); } else add(r,hb,0.);
  return r;
}
/* foam: a thick blanket that follows the car; fIn sweeps it on, fOut washes it off */
float thick(vec3 p){ float n=vn(p*1.7+3.);
  float a=.5-.5*(p.x/2.4)*.82+(1.-p.z/1.9)*.12+(n-.5)*.42+(vn(p*5.)-.5)*.12; float on=smoothstep(a-.02,a+.14,fIn*1.42-.05);
  float b=.5-.5*(p.x/2.4)*.72+(1.-p.z/1.9)*.34+(n-.5)*.22+(vn(vec3(p.x*7.,p.y*7.,p.z*1.1))-.5)*.30; float off=smoothstep(b-.04,b+.10,fOut*.92-.12); return on*(1.-off); }
float foam(vec3 p,float body){
  float r=1e3; if(fIn<=0.||fOut>=1.6) return r;
  if(body<.30){ float th=thick(p); if(th>.002){ float drip=vn(vec3(p.x*5.5,p.y*5.5,p.z*1.0+T*.10)); float lump=(vn(p*3.1)-.45)*.07+(vn(p*7.5+T*.05)-.5)*.034+(vn(p*19.)-.5)*.012+drip*.045*smoothstep(1.35,.5,p.z); r=(body-(.012+.075*th+lump*th)*smoothstep(0.,.30,th)+.02*(1.-smoothstep(0.,.2,th)))*.62; } }
  else r=body-.24;
  // what runs onto the ground
  float gd=box2(p.xy,vec2(2.35,1.05),.4); float amt=smoothstep(.35,.95,fIn)*(1.-.92*smoothstep(.45,1.35,fOut)); if(amt>.01&&p.z<.4){ float e=.34*amt+.42*(vn(vec3(p.xy*2.1,1.))-.45)+.10*(vn(vec3(p.xy*7.,4.))-.5); float hgt=.085*amt*smoothstep(e,e-.32,gd)*(.55+.7*vn(vec3(p.xy*5.,2.)))+.018*(vn(p*20.)-.5)-.012; r=min(r,(p.z-hgt)*.55); }
  return r; }
vec2 map(vec3 p,bool full){
  vec3 c=p-carP; vec2 r=suv(c,full); if(fIn>0.){ vec3 m=c; m.y=abs(m.y); float b=min(r.x,1e3); if(b<.5||c.z<.5) add(r,foam(c,b),20.); }
  vec3 v=p-vanP; v.xy=rot(v.xy,-vanA); vec2 q=van(v,full); if(q.x<r.x) r=q; if(showMan==1){ q=man(p); if(q.x<r.x) r=q; } return r; }
bool bx(vec3 o,vec3 i,vec3 c,vec3 h,inout vec2 rg){ vec3 a=(c-h-o)*i,b=(c+h-o)*i; vec3 mn=min(a,b),mx=max(a,b); float n=max(max(mn.x,mn.y),mn.z),f=min(min(mx.x,mx.y),mx.z); if(f<max(n,0.)) return false; rg=vec2(min(rg.x,max(n,0.)),max(rg.y,f)); return true; }
bool trace(vec3 o,vec3 d,out float t,out float m){
  vec3 i=1./(d+vec3(1e-7)); vec2 rg=vec2(1e9,-1.); float gx=fIn>0.?.55:.05; bx(o,i,carP+vec3(0,0,1.),vec3(2.5+gx,1.3+gx,1.12),rg); bx(o,i,vanP+vec3(0,0,1.3),vec3(2.75,2.75,1.35),rg);
  if(showMan==1){ bx(o,i,vec3(J[0].xy,1.),vec3(.95,.95,1.1),rg); bx(o,i,(hose[1]+hose[6])*.5+vec3(0,0,.3),abs(hose[6]-hose[1])*.5+vec3(.3,.3,.8),rg); }
  if(rg.y<0.) return false; t=rg.x+.0015; float fl=d.z<0.?-o.z/d.z:1e9; float far=min(rg.y,fl); if(t>far) return false;
  for(int k=0;k<170;k++){ vec2 h=map(o+d*t,true); if(h.x<.0006+.00012*t){ if(h.y<.5){ t+=.02; continue; } m=h.y; return true; } t+=h.x*.92; if(t>far) return false; } return false; }
vec3 nrm(vec3 p,float e){ vec2 k=vec2(1,-1); return normalize(k.xyy*map(p+k.xyy*e,true).x+k.yyx*map(p+k.yyx*e,true).x+k.yxy*map(p+k.yxy*e,true).x+k.xxx*map(p+k.xxx*e,true).x); }
/* the studio: white walls, soft boxes, a dark band that draws the car's lines */
float sb(vec3 d,vec3 n,vec3 u,vec2 s,float e){ float c=dot(d,n); if(c<=.02) return 0.; vec3 v=normalize(cross(n,u)); vec2 q=vec2(dot(d,v),dot(d,u))/c; return smoothstep(e,-e,box2(q,s,.05)); }
vec3 env(vec3 d){ float z=d.z; vec3 c=mix(vec3(.10,.125,.17),vec3(.50,.56,.65),smoothstep(.02,.55,z)); c=mix(c,vec3(.95,.97,1.),smoothstep(.10,.0,z)*.9);
  c+=vec3(3.0)*sb(d,vec3(0,0,1),vec3(1,0,0),vec2(.55,1.25),.06); c+=vec3(1.7)*sb(d,normalize(vec3(.15,1.,.34)),vec3(0,0,1),vec2(1.5,.12),.03); c+=vec3(1.9)*sb(d,normalize(vec3(1.,.05,.38)),vec3(0,0,1),vec2(.75,.10),.03); c+=vec3(1.2)*sb(d,normalize(vec3(-.7,.8,.5)),vec3(0,0,1),vec2(.25,.6),.05); c+=vec3(1.4)*sb(d,normalize(vec3(-.6,-1.,.45)),vec3(0,0,1),vec2(.8,.3),.08);
  if(gleam>0.&&gleam<1.) c+=vec3(6.)*sb(d,normalize(vec3(mix(1.6,-1.6,gleam),.9,.75)),vec3(0,0,1),vec2(.07,1.2),.03); return c*.80; }
vec3 ggx(vec3 n,float a){ float u=r1(),v=r2(); float ph=2.*PI*u,ct=sqrt((1.-v)/(1.+(a*a-1.)*v)),st=sqrt(1.-ct*ct); vec3 t=normalize(abs(n.z)<.99?cross(n,vec3(0,0,1)):cross(n,vec3(1,0,0))),b=cross(n,t); return normalize(t*cos(ph)*st+b*sin(ph)*st+n*ct); }
vec3 cosd(vec3 n){ float a=2.*PI*r1(),z=r2()*2.-1.; float s=sqrt(1.-z*z); return normalize(n+vec3(s*cos(a),s*sin(a),z)*.999); }
float mist(vec3 p,out float a){ vec3 u=aim-noz; float L=length(u); u/=L; float s=dot(p-noz,u); a=clamp(s/L,0.,1.3); if(s<.0||s>L+.55) return 0.; float r=length(p-noz-u*s); float w=water>0.?.012+.115*s+.0*s:.012+.15*s; vec3 fl=p-u*T*(water>0.?9.:6.); float n=fbm(fl*5.), st=vn(fl*vec3(26.)); float core=exp(-r*r/(w*w)*2.2), inn=exp(-r*r/(w*w*.22)*2.2); float dn=core*(.15+2.2*n*n+.9*smoothstep(.62,.85,st))*(.05/(w*w+.010))*.55+inn*(.35+.9*n)*(water>0.?1.5:1.1)*(.05/(w*w+.02)); dn*=smoothstep(L+.55,L-.05,s);
  return dn; }
float splash(vec3 p){ float r=length((p-aim-vec3(0,.12,.10))*vec3(1.,1.,1.25)); float n=fbm(p*4.-vec3(0,1.2,1.6)*T*1.6); return exp(-r*r*5.)*(max(n-.38,0.)*4.6+.9*smoothstep(.74,.90,vn(p*24.-vec3(0,5.,6.)*T))); }
void main(){
  ivec2 px=ivec2(gl_FragCoord.xy); rs=uint(px.x)*1973u+uint(px.y)*9277u+uint(seed)*26699u|1u; pcg(); pcg();
  vec2 j=vec2(dim(0),dim(1))*1.3-.15; vec2 uv=((gl_FragCoord.xy+j-.5)-.5*res)/res.x+shift;
  vec3 f=normalize(camT-camP),r=normalize(cross(f,vec3(0,0,1))),u=cross(r,f); vec3 o=camP,d=normalize(f*camF+r*uv.x+u*uv.y);
  vec3 L=vec3(0),W=vec3(1); bool cam=true; vec3 fogc=vec3(0); float fogt=1.;
  for(int b=0;b<5;b++){ bnc=b;
    float t,m=0.; bool hit=trace(o,d,t,m); float tf=d.z<0.?-o.z/d.z:1e9; bool fl=!hit&&tf<60.; if(fl) t=tf; if(!hit&&!fl) t=60.;
    if(b==0&&spray+water>0.){ // mist in front of whatever the camera sees
      vec3 mid=(noz+aim)*.5; float tc=dot(mid-o,d); float a0=max(tc-2.4,0.),a1=min(tc+2.4,t); if(a1>a0){ float st=(a1-a0)/40.,x=a0+st*rnd(); float den=0.; for(int k=0;k<40;k++){ vec3 q=o+d*x; float aa; den+=(mist(q,aa)+splash(q)*(water>0.?1.:.55))*st; x+=st; } fogt=exp(-den*1.9*max(spray,water)); } fogc=vec3(.97,.985,1.)*(1.-fogt); }
    if(!hit&&!fl){ L+=W*(cam?vec3(1.):b>1?min(env(d),vec3(2.2)):env(d)); break; }
    vec3 p=o+d*t,n,alb=vec3(.5); float rough=.5,f0=.04,metal=0.,sp=1.; vec3 em=vec3(0);
    if(fl){ float ds=length((p.xy-vec2(-.6,-1.2))*vec2(1.)); float fd=smoothstep(5.0,10.5,ds); if(cam&&rnd()<fd){ L+=W*vec3(1.); break; } if(!cam&&rnd()<fd){ L+=W*vec3(.72,.75,.80); break; }
      float nn=fbm(vec3(p.xy*.55,1.)); float wt=smoothstep(.38,.60,nn+wet*.35); n=normalize(vec3((vn(vec3(p.xy*7.,T*.8*wet))-.5)*.018,(vn(vec3(p.xy*7.+9.,T*.8*wet))-.5)*.018,1.)); alb=mix(vec3(.80,.89,.98),vec3(.40,.60,.88),wt*.85); rough=mix(.30,.045,wt); f0=.05; p.z=.0; }
    else { n=nrm(p,m==20.?.004:.0012); vec3 c=p-carP; vec3 v=p-vanP; v.xy=rot(v.xy,-vanA); bool onVan=box(v-vec3(0,0,1.3),vec3(2.7,1.25,1.4),0.)<0.&&!(box(c-vec3(0,0,1.),vec3(2.5,1.3,1.),0.)<0.);
      if(m==1.){ alb=vec3(.008,.010,.015); rough=.05; f0=.055; }
      else if(m==2.){ alb=vec3(.006,.008,.010); rough=.02; f0=.06; }
      else if(m==3.){ alb=vec3(.018); rough=.42; }
      else if(m==4.){ alb=vec3(.86,.87,.89); rough=.10; metal=1.; }
      else if(m==5.){ alb=vec3(.60,.61,.64); rough=.22; metal=1.; }
      else if(m==6.){ alb=vec3(.017); rough=.62; }
      else if(m==7.){ alb=vec3(.9); em=vec3(2.2,2.35,2.6); rough=.05; }
      else if(m==7.5){ alb=vec3(.6); em=vec3(.7); rough=.05; }
      else if(m==8.){ alb=vec3(.10,.11,.13); rough=.04; f0=.12; }
      else if(m==9.){ alb=vec3(.42,.008,.012); rough=.05; em=vec3(.10,0,0); }
      else if(m==10.){ alb=vec3(.85); rough=.3; }
      else if(m==11.||m==11.5){ alb=vec3(.78,.80,.82); rough=.09; f0=.05; if(m==11.){ float sd=v.y>0.?-1.:1.; if(abs(v.y)>.66){ vec2 q=vec2(v.x*sd,v.z); vec4 tx=texture(decal,vec2(q.x/5.4+.5,q.y/2.7)*vec2(1.,1.)); alb=mix(alb,tx.rgb,tx.a); } else { float cut=.62; if(v.x>0.&&v.z<cut) alb=vec3(.030,.085,.30); if(v.x<0.&&v.z<1.6) alb=vec3(.030,.085,.30); } } }
      else if(m==12.){ alb=vec3(.006); rough=.7; sp=.3; }
      else if(m==13.){ alb=vec3(.022,.075,.30); rough=.75; sp=.35; vec3 rt=normalize(vec3(-fwd.y,fwd.x,0)); vec3 q=p-J[1]; if(dot(q,vec3(fwd.xy,0))<0.){ vec2 k=vec2(-dot(q,rt),q.z-.0)/.125; if(length(k)<1.) alb=texture(badge,k*vec2(.485,.485)+.5).rgb; } }
      else if(m==14.){ alb=vec3(.055,.060,.070); rough=.85; sp=.25; float k=abs(p.z-.36); if(k<.028){ alb=vec3(.75,.77,.78); rough=.35; } }
      else if(m==15.){ alb=vec3(.46,.27,.18); rough=.5; sp=.7; }
      else if(m==16.){ alb=vec3(.022,.075,.30); rough=.7; sp=.4; }
      else if(m==17.){ alb=vec3(.020,.018,.017); rough=.45; }
      else if(m==18.){ alb=vec3(.015); rough=.35; }
      else if(m==18.5){ alb=vec3(.030,.085,.30); rough=.2; }
      else if(m==19.){ alb=vec3(.93,.50,.09); rough=.3; }
      else if(m==20.){ alb=vec3(.90,.925,.95); rough=.4; sp=.5; float bu=vn(p*70.)+vn(p*130.)*.6; n=normalize(n+(vec3(vn(p*70.+3.),vn(p*70.+17.),vn(p*70.+31.))-.5)*.15); alb*=.94+.05*bu; }
      else if(m==21.){ alb=vec3(.012,.009,.008); rough=.5; }
      if(dirt>0.&&!onVan&&m<13.&&m>0.&&box(c-vec3(0,0,1.),vec3(2.5,1.3,1.1),0.)<0.){ // desert dust
        float k=.25+.32*n.z+.42*smoothstep(1.0,.35,c.z)+(fbm(c*2.6)-.5)*1.05+(fbm(c*vec3(16,16,5))-.5)*.40; k-=(m==2.)?.20:0.; float sp2=smoothstep(.70,.78,vn(c*23.))*smoothstep(1.15,.55,c.z); k=clamp(k*1.05+sp2*.5,0.,.86)*dirt; if(m==7.) em*=1.-.7*k; vec3 du=mix(vec3(.56,.45,.31),vec3(.37,.265,.165),smoothstep(1.0,.3,c.z)*.6+.25*sp2); alb=mix(alb,du,k); rough=mix(rough,.85,smoothstep(.05,.5,k)); sp*=1.-.93*smoothstep(.0,.65,k); metal*=1.-k; n=normalize(n+(vec3(vn(c*60.),vn(c*60.+9.),vn(c*60.+21.))-.5)*.12*k); }
      else if(wet>0.&&!onVan&&m<4.&&box(c-vec3(0,0,1.),vec3(2.5,1.3,1.1),0.)<0.){ // beads left by the rinse
        vec3 q=c*42.; vec3 i=floor(q); vec3 ce=i+.5+(vec3(h13(i),h13(i+7.),h13(i+13.))-.5)*.5; float rr=length(q-ce); if(h13(i+31.)>.86&&rr<.33) n=normalize(n+(q-ce)*1.1*wet); }
    }
    if(dot(n,d)>0.) n=normalize(n-d*dot(n,d)*1.02);
    L+=W*em; vec3 h=rough<.03?n:ggx(n,rough*rough); float ch=max(dot(-d,h),0.); float F=(f0+(1.-f0)*pow(1.-ch,5.))*sp; o=p+n*(.003+.0004*t); cam=false;
    if(metal>.5){ d=reflect(d,h); W*=alb; } else { float pr=clamp(F,.0,1.); float q=clamp(max(pr,(max(alb.r,alb.b)>.3?.10:.35)*step(.001,pr)),0.,.9); if((b==0?dim(2):rnd())<q){ d=reflect(d,h); W*=pr/q; } else { d=cosd(n); W*=alb*(1.-pr)/(1.-q); } }
    if(dot(d,n)<=0.) d=normalize(d-n*dot(d,n)*1.02);
    float mx=max(W.r,max(W.g,W.b)); if(mx<.01) break; if(b>1){ if(rnd()>mx) break; W/=mx; }
    if(b==4) L+=W*.25;
  }
  L=min(L,vec3(6.)); O=vec4(L*fogt+fogc,1.);
}
