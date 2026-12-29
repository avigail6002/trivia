import os,sys
from PIL import Image,ImageEnhance
O='bk/light/web/';os.makedirs(O,exist_ok=True);W,H=1080,528
def sv(im,n): im.convert('RGB').resize((W,H),Image.LANCZOS).save(O+n+'.webp',quality=84,method=6)
import numpy as np
from PIL import ImageFilter
T=dict(ice=(.90,.97,1.05),peach=(1.05,.965,.89),cream=(1.03,1.0,.93))
TINT={**{k:'ice' for k in 'vacation iq pesach kids world music simcha phone boom numbers'.split()},**{k:'peach' for k in 'rosh girls geo shabbat smart shvatkids science family trophy duo'.split()}}
def tint(im,n):
    # גוון עדין לרקע בלבד: פיקסלים בהירים וחסרי רוויה, עם מעבר רך
    a=np.asarray(im.convert('RGB')).astype(float)/255;mx=a.max(2);mn=a.min(2);sat=(mx-mn)/np.maximum(mx,.01)
    m=np.clip((mx-.45)/.25,0,1)*np.clip((.20-sat)/.08,0,1)
    m=np.asarray(Image.fromarray((m*255).astype('uint8')).filter(ImageFilter.GaussianBlur(2))).astype(float)[...,None]/255
    t=np.array(T[TINT.get(n,'cream')]);b=a*1.045
    return Image.fromarray((np.clip(b*(1+m*(t-1)*.8),0,1)*255).astype('uint8'))
def photo(n,src,cx,cy,z):
    f=next('ph2/big/'+x+'.jpg' for x in src.split('|') if os.path.exists('ph2/big/'+x+'.jpg'));im=Image.open(f).convert('RGB');w,h=im.size
    cw=min(w,h*W/H)*z;ch=cw*H/W;x=min(max(cx*w-cw/2,0),w-cw);y=min(max(cy*h-ch/2,0),h-ch);im=im.crop((x,y,x+cw,y+ch))
    m=sum(im.convert('L').resize((1,1)).getdata());sv(ImageEnhance.Brightness(im).enhance(min(1.35,max(1,138/m))),n)
photo('animals','Portrait_of_a_Giraffe',.5,.4,1);photo('shvat','Almond_Blossom_1|Almond_Blossom',.6,.5,.95);photo('trees','Red_tulips_in_spring|Rustic_tulip_vase',.5,.5,1)
photo('nature','Rainbow_under_Sk_gafoss_waterfall|Sk_gafoss_Waterfall',.5,.5,1);photo('israel','Ein_Gedi_Oasis_Israel',.5,.55,1)
D='bk/light/out/'
for f in os.listdir(D):
    n=f[:-4]
    if n[:2]=='o_' or n in('m1','m2','m3','m4'):continue
    im=Image.open(D+f).convert('RGB');n='duo' if n=='couple' else n;im=ImageEnhance.Contrast(im).enhance(1.45) if n=='numbers' else im;sv(tint(im,n),n)
