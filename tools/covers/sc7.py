from ph import *
import sys
from sc1 import candle
# משחק לזוג: שתי טבעות זהב שלובות. python sc7.py <0|1> rings:wide rings:tall
def ring(loc,rot,R=.62,r=.085):
    g=bpy.data.materials.get('au') or mat('au',(.95,.56,.18),.13,metal=1)
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=160,minor_segments=40,location=loc,rotation=rot);o=bpy.context.object
    o.scale=(1,1,1.45);bpy.ops.object.shade_smooth();o.data.materials.append(g);return o
def rings(t):
    k=.84 if t else 1.0;R=.62*k;r=.085*k
    ring((-.33*k,0,R+r),(math.pi/2,0,.42),R,r);ring((.33*k,.02,R+r),(math.pi/2,0,-.62),R,r)
    if t: candle((-.62,1.5,0),1.95,.16);candle((.05,2.1,0),2.6,.16);candle((.72,1.7,0),2.2,.16)
    else: candle((1.75,1.5,0),1.15,.17);candle((-1.9,1.9,0),.75,.17);candle((2.5,2.2,0),.7,.17)
if __name__=='__main__':
    q=int(sys.argv[1])
    for a in sys.argv[2:]:
        n,k=a.split(':');reset();studio(key=1.3)
        globals()[n](k=='tall')
        if k=='wide': camera((0,-6.2,1.35),(.35,0,.72),50,2.4,(0,0,.6),z=1.0);render(n+'-wide',q,w=1100,h=560,exp=.4)
        else: camera((-.2,-6.4,1.9),(0,.1,.62),50,2.4,(0,0,.6),z=1.0);render(n+'-tall',q,w=480,h=1100,exp=.4)
