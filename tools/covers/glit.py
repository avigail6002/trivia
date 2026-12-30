# נצנצים: אבק זהב על כחול כהה, עדשת מצלמה – חד במרכז ומטושטש רחוק ממנו. python glit.py <out> <w> <h> <cx> <cy> <tall 0|1> [ice]
import sys,numpy as np
from PIL import Image,ImageFilter
o,w,h,cx,cy,tall=sys.argv[1],*map(int,sys.argv[2:7]);g=np.random.default_rng(5);y,x=np.mgrid[0:h,0:w].astype(np.float32)
L=max(w,h);k=L/1000;ice=len(sys.argv)>7;bg=np.array([.022,.04,.10])+np.exp(-(((x-cx)/(w*.6))**2+((y-cy)/(h*.45))**2))[...,None]*np.array([.17,.085,.03])
im=bg.astype(np.float32)
def disc(px,py,r,c,a,soft):
    x0,x1,y0,y1=int(max(0,px-r*2-3)),int(min(w,px+r*2+4)),int(max(0,py-r*2-3)),int(min(h,py+r*2+4))
    if x1<=x0 or y1<=y0:return
    d=np.hypot(x[y0:y1,x0:x1]-px,y[y0:y1,x0:x1]-py);m=1/(1+np.exp((d-r)/soft));m*=.72+.45*(d/r).clip(0,1)**3
    im[y0:y1,x0:x1]+=m[...,None]*np.array(c)*a
def pos(sp):
    t=g.normal(.42,.27)
    if tall: return cx+g.normal(0,w*.30*sp)+(np.sin(t*5)*w*.10),t*h*.8
    return t*w*.86,cy+g.normal(0,h*.24*sp)+np.sin(t*5)*h*.10
G=lambda:(1,g.uniform(.58,.8),g.uniform(.18,.42))
B=lambda:(.35,.65,1)
if ice: im=im[...,::-1]*np.array([.35,.9,1.5],np.float32);G=lambda:(g.uniform(.3,.7),g.uniform(.72,.9),1);B=lambda:(.75,.6,1)
for _ in range(46): disc(*pos(1.5),g.uniform(16,46)*k,G() if g.random()<.82 else B(),g.uniform(.05,.2),1.6*k)
for _ in range(420): disc(*pos(1.0),g.uniform(2,8)*k,G() if g.random()<.9 else B(),g.uniform(.1,.6),1.0*k)
for _ in range(5200): disc(*pos(.62),g.uniform(.5,1.5)*k,G(),abs(g.normal(0,.9)),.45*k)
for _ in range(34):   # ניצוץ עם קרניים
    px,py=pos(.6);r=g.uniform(14,52)*k;x0,x1,y0,y1=int(max(0,px-r)),int(min(w,px+r)),int(max(0,py-r)),int(min(h,py+r))
    if x1-x0<4 or y1-y0<4: continue
    dx,dy=np.abs(x[y0:y1,x0:x1]-px),np.abs(y[y0:y1,x0:x1]-py);q=r*.26
    m=np.exp(-dx/q-dy/(.9*k))+np.exp(-dy/q-dx/(.9*k))+1.3*np.exp(-np.hypot(dx,dy)/(2.6*k));im[y0:y1,x0:x1]+=m[...,None]*np.array([.8,.93,1] if ice else [1,.86,.6])*g.uniform(.7,1.7)
im=1-np.exp(-im*1.3);Image.fromarray((np.clip(im,0,1)**.86*255).astype('uint8')).save(o)
