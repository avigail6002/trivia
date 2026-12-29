# גימור צילומי: זוהר סביב האור, הצללת פינות, חדות קלה – ושמירה כ-webp
import sys,os
import numpy as np
from PIL import Image,ImageFilter
src,dst=sys.argv[1:3];os.makedirs(dst,exist_ok=True)
for f in sorted(os.listdir(src)):
    if f=='blossom.png' or not f.endswith('.png'): continue
    im=Image.open(f'{src}/{f}').convert('RGB');W,H=im.size;a=np.asarray(im).astype(float)/255
    lum=a.max(2,keepdims=True);hi=a*np.clip((lum-.78)/.22,0,1)
    g=sum(np.asarray(Image.fromarray((np.clip(hi,0,1)*255).astype('uint8')).filter(ImageFilter.GaussianBlur(r))).astype(float)/255*k for r,k in((6,.35),(24,.55),(60,.7)))
    if f in('shvat.png','animals.png','israel.png','trees.png'): g*=.35
    a=1-(1-a)*(1-np.clip(g*np.array([1,.82,.62]),0,1))
    y,x=np.mgrid[-1:1:H*1j,-1:1:W*1j];a*=(1-.20*np.clip((x*x*.8+y*y*.7)-.45,0,1))[...,None]
    im=Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).filter(ImageFilter.UnsharpMask(1.2,40,2));im.save(f'{dst}/{f[:-4]}.webp',quality=84,method=6)
