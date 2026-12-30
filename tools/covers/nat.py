# צילומי טבע לעיצובי הפרסום: מבט ישר מתוך צילום 360 (Poly Haven, CC0), ולצד זה תמונות CC0 רגילות. python -I nat.py
import cv2,numpy as np
from PIL import Image,ImageEnhance
def view(n,yaw,pitch,fov,w,h):
    im=cv2.imread(f'hd/j/{n}.jpg');H,W=im.shape[:2]
    f=max(w,h)/2/np.tan(np.radians(fov/2));x,y=np.meshgrid(np.arange(w)-w/2,np.arange(h)-h/2)
    p=np.radians(pitch);z=np.full_like(x,f,dtype=float);y2=y*np.cos(p)-z*np.sin(p);z2=y*np.sin(p)+z*np.cos(p)
    lon=np.arctan2(x,z2)+np.radians(yaw);lat=np.arctan2(y2,np.hypot(x,z2))
    mx=((lon/(2*np.pi))%1*W).astype(np.float32);my=((lat/np.pi+.5)*H).astype(np.float32)
    return Image.fromarray(cv2.cvtColor(cv2.remap(im,mx,my,cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP),cv2.COLOR_BGR2RGB))
def crop(n,cx,cy,z,w,h):
    im=Image.open(f'ph2/big/{n}.jpg').convert('RGB');W,H=im.size;k=min(W/w,H/h)*z;a,b=w*k,h*k
    x=min(max(cx*W-a/2,0),W-a);y=min(max(cy*H-b/2,0),H-b);return im.crop((x,y,x+a,y+b)).resize((w,h),Image.LANCZOS)
def fin(im,n,b=1,c=1.05,s=1.1,tint=None):
    if tint: im=Image.fromarray(np.clip(np.asarray(im)*np.array(tint),0,255).astype('uint8'))
    for E,v in((ImageEnhance.Brightness,b),(ImageEnhance.Contrast,c),(ImageEnhance.Color,s)):im=E(im).enhance(v)
    im.save(f'ph4/{n}.png')
W=(1100,560);T=(480,970)
if __name__=='__main__':
    fin(view('umhlanga_sunrise',216,6,75,*W),'sea-wide');fin(view('umhlanga_sunrise',216,-4,82,*T),'sea')
    fin(view('rogland_clear_night',152,20,80,*W),'stars-wide',1.3,1.2,1.3,(.74,.92,1.32));fin(view('rogland_clear_night',158,14,88,*T),'stars',1.3,1.2,1.3,(.74,.92,1.32))
    fin(view('autumn_hockey',328,7,80,*W),'autumn-wide',1.5,1.0,1.15);fin(view('autumn_hockey',308,12,88,*T),'autumn',1.25,1.0,1.15)
    fin(view('snowy_forest_path_01',135,8,80,*W),'snow-wide');fin(view('snowy_forest_path_01',128,12,88,*T),'snow')
    fin(crop('Ein_Gedi_Oasis_Israel',.45,.5,1,*W),'brook-wide');fin(crop('Ein_Gedi_Oasis_Israel',.42,.5,1,*T),'brook')
    fin(crop('Red_tulips_in_spring',.5,.5,1,*W),'tulips-wide');fin(crop('Red_tulips_in_spring',.5,.5,1,*T),'tulips')
