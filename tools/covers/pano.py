# מבט ישר מתוך צילום 360: view(תמונה, כיוון, גובה, זווית)
import cv2,numpy as np
def view(im,yaw,pitch,fov,w=1080,h=528):
    H,W=im.shape[:2];f=w/2/np.tan(np.radians(fov/2));x,y=np.meshgrid(np.arange(w)-w/2,np.arange(h)-h/2)
    p=np.radians(pitch);z=np.full_like(x,f,dtype=float);y2=y*np.cos(p)-z*np.sin(p);z2=y*np.sin(p)+z*np.cos(p)
    lon=np.arctan2(x,z2)+np.radians(yaw);lat=np.arctan2(y2,np.hypot(x,z2))
    return cv2.remap(im,((lon/(2*np.pi))%1*W).astype(np.float32),((lat/np.pi+.5)*H).astype(np.float32),cv2.INTER_CUBIC,borderMode=cv2.BORDER_WRAP)
