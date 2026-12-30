from ph import *
import sys
from sc1 import candle,flame
from sc2 import book,text
# עיצובי הפרסום: לכל עיצוב שורת חפצים שקופה (לכרטיס) ותמונה גבוהה (לפרסומת הצד). python sc6.py <0|1> <שם> ...
def h(m,x,y,size,rz=0,only=None,z=0,rx=0,ry=0,axis=2): return obj(m,(x,y,z),(rx,ry,rz),size,only=only,axis=axis)
def stack(x,y,s=1,cols=((.10,.028,.016),(.03,.06,.13),(.10,.06,.025)),n=3):
    z=0
    for i in range(n):
        w,l,t=(1.35-.12*i)*s,(1.9-.16*i)*s,(.36-.04*i)*s
        book((x+[0,.05,-.03][i]*s,y,z+t/2+.01),(0,0,[1.45,1.66,1.5][i]),(w,l,t),cols[i]);z+=t+.005
    return z
def block(ch,loc,rz,m,s=.72):
    w=wood('kw',(.34,.17,.07),(.50,.28,.12),.45);e=link(bpy.data.objects.new('b',None));o=box((s,s,s),w,(0,0,s/2),bev=.05);o.parent=e
    for i in range(4):
        t=text(ch,m,.6*s/.72,.012,(0,0,0),(math.pi/2,0,i*math.pi/2),bev=.004);t.location=(s/2*math.sin(i*math.pi/2),-s/2*math.cos(i*math.pi/2),s*.2);t.parent=e
    e.location=loc;e.rotation_euler=(0,0,rz)
def lit(x,y,z,s=1): flame((x,y,z),s);light((x,y-.4,z+.6),(x,y,z-.7),.3,12,(1,.6,.25))
def magn(x,y,s,ry=.55): return h('magnifying_glass_01',x,y,s,0,rx=-.18,ry=ry,axis=None)   # עומדת, נשענת על מה שמאחוריה
# כל סצנה: w=False – שורה לרוחב, w=True – אותם חפצים בצפיפות, לתמונה הגבוהה
def books(t):
    if t: z=stack(-.1,.3,1.15);put(load('wooden_candlestick',None,1.25,2),(-.35,.3,z),(0,0,0));lit(-.35,.3,z+1.27,.95);put(load('round_spectacles',None,.8),(.3,.05,z),(0,0,.25));h('pocket_watch',.55,-.95,.62,.4,rx=-1.5,axis=None)
    else: stack(-1.15,.2,1.0);h('wooden_candlestick',.15,.2,1.55);lit(.15,.2,1.57);h('wooden_lantern_01',1.05,.3,1.45,.35);h('round_spectacles',.75,-.75,.95,.25,axis=None)
def voyage(t):
    if t: h('vintage_suitcase',-.1,.5,1.75,.2,['suitcase_01'],axis=None);put(load('fishermans_hat',None,1.25),(-.2,.45,1.32),(0,0,.4));h('Camera_01',-.45,-.75,.75,.25,['Camera_01'],axis=None);h('seadogs_compass',.55,-.7,.85,.3,axis=None)
    else: h('modified_thermos',-1.55,.2,1.25,0);h('vintage_suitcase',-.35,.3,1.75,.2,['suitcase_01'],axis=None);h('fishermans_hat',1.05,-.15,1.25,.4,axis=None);h('seadogs_compass',1.75,-.45,.9,.3,axis=None)
def clocks(t):
    if t: z=stack(0,.5,1.15,n=2);put(load('mantel_clock_01',None,1.6),(0,.45,z),(0,0,.08));h('alarm_clock_01',.5,-.6,.95,-.2);h('pocket_watch',-.5,-.8,.7,.4,rx=-1.5,axis=None)
    else: h('mantel_clock_01',-1.45,.25,1.35,.12);h('alarm_clock_01',0,-.1,1.1,-.15);z=stack(1.35,.2,.8,n=2);put(load('pocket_watch',None,.8),(1.35,.12,z+.35),(-.25,0,.1)) if 0 else h('pocket_watch',2.3,-.35,.75,.4,rx=-1.45,axis=None)
def science(t):
    if t: h('vintage_microscope',-.3,.3,2.35,.5);z=stack(.55,.9,.85,n=3);put(load('lightbulb_01',None,.85),(.55,.7,z+.22),(1.45,0,.9));magn(.35,-.75,1.2)
    else: h('vintage_microscope',-1.1,.1,1.8,.5);z=stack(.3,.3,.95,n=2);put(load('lightbulb_01',None,.85),(.3,.2,z+.22),(1.45,0,.9));magn(1.2,-.55,1.35)
def table(t):
    if t:
        h('wine_bottles_01',-.3,.8,2.3,0,['bordeaux']);h('brass_goblets',.05,-.1,1.3,0,['goblet_01']);h('brass_goblets',.65,.45,1.3,2,['goblet_02']);h('food_pomegranate_01',-.6,-.2,.8,.6,axis=None);h('food_pomegranate_01',.55,-.8,.65,2,axis=None,rx=.5)
    else:
        h('wine_bottles_01',-1.9,.3,1.85,0,['bordeaux']);h('brass_goblets',-1.15,0,1.15,0,['goblet_01']);h('brass_goblets',-.4,.25,1.15,2,['goblet_02']);h('brass_candleholders',.3,.2,1.6,0,['candleholder_01']);lit(.3,.2,1.6);h('food_pomegranate_01',1.05,-.1,.95,.6,axis=None);h('food_pomegranate_01',1.85,.25,.8,2,axis=None,rx=.2)
def party(t):
    if t: h('carrot_cake',0,-.15,1.6,.4,axis=None);h('brass_candleholders',-.1,.95,2.1,.2,['candleholder_02']);[flame((-.1+d*math.cos(.2),.95+d*math.sin(.2),2.13 if not d else 2.05),1.1) for d in(-.54,0,.54)];h('brass_goblets',.7,.55,1.25,0,['goblet_01']);h('brass_goblets',-.75,.5,1.25,2,['goblet_02'])
    else: h('brass_goblets',-1.6,0,1.15,0,['goblet_01']);h('carrot_cake',-.35,0,1.7,.4,axis=None);h('brass_candleholders',1.0,.2,1.65,.2,['candleholder_02']);[flame((1.0+d*math.cos(.2),.2+d*math.sin(.2),1.67 if not d else 1.62),.85) for d in(-.42,0,.42)];h('brass_goblets',2.0,0,1.15,1,['goblet_02'])
def toys(t):
    bl=mat('kb',(.03,.16,.5),.35);og=mat('ko',(.85,.27,.03),.35)
    if t: block('א',(.45,.1,0),.15,og,.8);block('ב',(-.43,.3,0),-.12,bl,.8);block('ג',(.03,.2,.8),.25,og,.8);h('rubber_duck_toy',-.35,-.85,.8,.45);h('Ukulele_01',.3,1.0,2.7,-.2,rx=-.1,ry=.12)
    else: h('rubber_duck_toy',-1.85,0,1.05,.45);block('א',(.05,0,0),.15,og,.8);block('ב',(-.82,.2,0),-.12,bl,.8);block('ג',(-.38,.12,.8),.25,og,.8);h('Ukulele_01',1.25,.3,2.0,-.2,rx=-.08,ry=-.14);h('baseball_01',2.15,-.1,.6,0)
def harvest(t):
    B=[('food_pomegranate_01',-.65,.05,.35,.95,(.1,.2,1)),('food_pomegranate_01',.2,.2,.38,1.0,(-.2,.1,2.5)),('food_apple_01',.85,.0,.38,.75,(.1,-.2,4)),('lemon',-.1,-.3,.5,.62,(1.4,.2,.5))]
    x0,y0=(-.1,.3) if t else (-.9,.2)
    obj('wicker_basket_01',(x0,y0,0),(0,0,.12),2.0 if t else 2.4)
    for m,x,y,z,s,r in B: put(load(m,None,s),(x0+(x-.05)*(.83 if t else 1),y0+y,z),r)
    if t: h('food_pomegranate_01',.5,-1.0,.8,.6,axis=None);h('food_apple_01',-.45,-1.0,.7,1,axis=None);h('wine_bottles_01',.35,1.3,2.5,0,['bordeaux'])
    else: h('food_pomegranate_01',1.0,0,1.05,.6,axis=None);h('lemon',.75,-.7,.6,.7,rx=1.5,axis=None);h('food_apple_01',1.85,.05,.75,1,axis=None)
def mystery(t):
    if t: h('treasure_chest',0,.4,1.9,.25,axis=None);e=h('wooden_lantern_01',.3,.45,1.5,.35,z=1.28);candle((.3,.45,1.36),.35,.11);magn(-.35,-.75,1.2);h('pocket_watch',.6,-.8,.6,.4,rx=-1.5,axis=None)
    else: h('wooden_lantern_01',-1.5,.2,1.6,.35);candle((-1.5,.2,.1),.4,.12);h('treasure_chest',.05,.2,1.8,.25,axis=None);magn(1.35,-.45,1.35,-.5);h('pocket_watch',.95,-.85,.6,.4,rx=-1.5,axis=None)
if __name__=='__main__':
    q=int(sys.argv[1])
    for a in sys.argv[2:]:
        n,k=a.split(':');reset()
        if k=='row': studio(floor=False,bokeh=False,key=2.0,cool=.8);globals()[n](0);camera((0,-8,1.5),(.2,0,.8),40,16,(0,0,.7),z=1);render(n+'-row',q,w=1400,h=660,transparent=True,exp=.45)
        else: studio(key=1.25);globals()[n](1);camera((-.3,-6.4,2.1),(0,.1,.92),44,2.8,(0,-.1,.8),z=1.0);render(n+'-tall',q,w=480,h=1100,exp=.35)
