# בום אש וקרח: פיצוץ שנבנה ממפות אור (בלי ציור), חצי חם וחצי קר. python boom.py <out> <w> <h> <cx> <cy> <r>
import sys,numpy as np
from PIL import Image,ImageFilter
o,w,h,cx,cy,R=sys.argv[1],*map(float,sys.argv[2:7]);w=int(w);h=int(h);rng=np.random.default_rng(11)
y,x=np.mgrid[0:h,0:w].astype(np.float32);dx=(x-cx)/R;dy=(y-cy)/R;r=np.hypot(dx,dy)+1e-4;a=np.arctan2(dy,dx)
def rays(n,p,seed):
    g=np.random.default_rng(seed);v=np.zeros_like(a)
    for _ in range(n):
        a0=g.uniform(-np.pi,np.pi);wd=g.uniform(.006,.035);L=g.uniform(.45,1.5);d=np.abs((a-a0+np.pi)%(2*np.pi)-np.pi)
        v+=g.uniform(.35,1)*np.exp(-(d/wd)**2)*np.clip(1-r/L,0,1)**p
    return v
ray=rays(90,1.3,3)+.6*rays(60,.8,5)
core=np.exp(-(r/.16)**2)*2.6+np.exp(-(r/.38)**1.6)*.9;halo=np.exp(-(r/.8)**1.5)*.34
ring=np.exp(-((r-.78-.03*np.sin(a*7))/.035)**2)*.20+np.exp(-((r-.78)/.12)**2)*.10
I=core+ray*.95+halo+ring*.45
t=1/(1+np.exp(-(dx*1.0-dy*.25)*3.2))[...,None]   # ימין חם, שמאל קר
def ramp(I,c):
    k=np.array([0,.18,.5,1,1.9]);return np.stack([np.interp(I,k,[q[i] for q in c]) for i in range(3)],-1)
fire=ramp(I,[(0,0,0),(.42,.06,.01),(1,.36,.03),(1,.76,.25),(1,1,.94)]);ice=ramp(I,[(0,0,0),(.01,.14,.40),(.10,.52,1),(.58,.88,1),(1,1,1)])
im=fire*t+ice*(1-t)
bg=np.array([.035,.055,.115])*(1-.35*np.clip(r/2,0,1))[...,None]
sp=np.zeros((h,w,3),np.float32)
for i in range(330):
    A=rng.uniform(-np.pi,np.pi);D=R*(.35+abs(rng.normal(0,.55)));px=cx+D*np.cos(A);py=cy+D*np.sin(A)
    if not(2<px<w-3 and 2<py<h-3):continue
    c=np.array((1,rng.uniform(.5,.85),.2)) if np.cos(A)-.25*np.sin(A)>rng.normal(0,.2) else np.array((.55,rng.uniform(.8,.95),1))
    L=int(rng.uniform(1,R*.045));b=rng.uniform(.5,1.6)
    for k in range(L):
        qx,qy=int(px+k*np.cos(A)),int(py+k*np.sin(A))
        if 0<=qx<w and 0<=qy<h: sp[qy,qx]+=c*b*(k+1)/L
def blur(z,s):
    n=int(s*3)+1;k=np.exp(-.5*(np.arange(-n,n+1)/s)**2);k/=k.sum()
    for ax in (0,1): z=np.apply_along_axis(lambda v:np.convolve(v,k,'same'),ax,z)
    return z
sp=blur(sp.astype(np.float32),1.1)*3.2+blur(sp.astype(np.float32),5)*7
im=bg+im*1.15+sp*.8;im=1-np.exp(-im*(1.25+2.2*np.exp(-(r[...,None]/.42)**2)));im=np.clip(im,0,1)**.92
Image.fromarray((np.clip(im+rng.normal(0,.006,im.shape),0,1)*255).astype('uint8')).save(o)
