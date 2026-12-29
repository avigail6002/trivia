from ph import *
import sc1,sc2
from sc1 import candle,flame
def cam(*a,**k): camera(*a,**k)
def rosh(q):
    reset();studio(key=1.35)
    obj('food_apple_01',(-1.15,.0,0),(.05,.05,.4),1.05);obj('food_apple_01',(-2.05,.55,0),(-.1,.1,2),1.0);obj('food_apple_01',(-2.0,-.5,0),(.12,-.2,4),.95)
    obj('food_pomegranate_01',(1.75,.25,0),(-.12,.18,1),1.3);obj('food_pomegranate_01',(.75,.75,0),(.1,-.1,3),1.15);obj('food_pomegranate_01',(2.75,.9,0),(.9,.5,2),1.1)
    obj('jug_01',(-.15,.15,0),(0,0,2.6),1.25) if 0 else None
    cam((0,-6.4,1.9),(.1,0,.6),56,1.9,(0,-.2,.55),z=1.05);render('rosh',q,exp=.25)
def family(q):
    reset();studio(key=1.2)
    obj('strawberry_chocolate_cake',(-1.35,.15,0),(0,0,.4),1.75)
    obj('jug_01',(.35,.75,0),(0,0,.2),1.45);obj('croissant',(.75,-.65,0),(0,0,.5),1.0);obj('croissant',(1.75,-.45,0),(0,0,-.35),1.0)
    obj('food_apple_01',(1.75,.75,0),(0,.1,1),.72);obj('lemon',(2.45,.35,0),(1.5,0,.8),.66)
    candle((-2.7,1.2,0),1.0,.15);candle((2.9,1.3,0),.75,.15)
    cam((0,-6.4,2.2),(0,0,.62),56,1.9,(0,-.2,.5),z=1.12);render('family',q,exp=.2)
def smart(q):
    reset();studio(key=1.3)
    obj('chess_set',(0,.6,0),(0,0,.42),5.2)
    cam((-.4,-5.9,2.3),(0,.1,.4),60,2.6,(0,-1.0,.5),z=1.12);render('smart',q,exp=.25)
def iq(q):
    reset();studio(key=1.2)
    obj('vintage_microscope',(-1.35,.2,0),(0,0,.5),2.3);obj('book_encyclopedia_set_01',(.95,.6,0),(0,0,-.12),2.6,only=['book%02d'%i for i in range(1,12)])
    obj('magnifying_glass_01',(.55,-.75,0),(1.5,0,1.0),1.5);obj('round_spectacles',(2.0,-.75,0),(0,0,.3),.95)
    cam((0,-6.4,1.9),(0,0,.95),56,1.8,(0,-.2,.9),z=1.25);render('iq',q,exp=.25)
def geo(q):
    reset();studio(key=1.3)
    obj('postcard_set_01',(.2,.6,.02),(-1.5708,0,.25),1) if 0 else None
    obj('seadogs_compass',(-.5,-.35,0),(0,0,.35),1.35);obj('binoculars',(1.45,.15,0),(0,0,.5),1.7);obj('vintage_suitcase',(-2.0,.95,0),(0,0,.25),1.7,only=['suitcase_01']);obj('dutch_ship_medium',(2.9,2.6,0),(0,0,.6),2.6)
    cam((0,-6.4,1.9),(0,0,.78),56,1.9,(-.3,-.3,.7),z=1.2);render('geo',q,exp=.5)
def vacation(q):
    reset();studio(key=1.35)
    obj('vintage_suitcase',(-.95,.35,0),(0,0,.18),2.3,only=['suitcase_01']);obj('fishermans_hat',(1.05,-.35,0),(0,0,.4),1.65);obj('Camera_01',(2.3,-.15,0),(0,0,-.3),1.35);obj('modified_thermos',(1.9,.9,0),(0,0,0),1.5) if os.path.exists('ph/modified_thermos') else None
    obj('binoculars',(-2.5,-.5,0),(0,0,-.4),1.25)
    cam((0,-6.4,1.8),(0,0,.75),56,1.9,(0,-.2,.7),z=1.17);render('vacation',q,exp=.3)
def couple(q):
    reset();studio(key=1.2)
    obj('brass_goblets',(-.27,.25,0),(0,0,0),1.15,only=['goblet_01'],axis=2);obj('brass_goblets',(.24,-.35,0),(0,0,1.2),1.15,only=['goblet_01'],axis=2)
    obj('wine_bottles_01',(.13,1.25,0),(0,0,0),2.7,only=['bordeaux'],axis=2)
    cam((0,-6.4,2.2),(0,0,1.05),62,3.2,(0,0,.7),z=1.0);render('couple',q,w=440,h=1080,exp=.25)
def duo3(q):
    reset();studio(key=1.2)
    obj('brass_goblets',(-.45,-.25,0),(0,0,0),1.25,only=['goblet_01'],axis=2);obj('brass_goblets',(.5,-.35,0),(0,0,1.2),1.25,only=['goblet_01'],axis=2)
    obj('wine_bottles_01',(1.65,.45,0),(0,0,0),2.5,only=['bordeaux'],axis=2);obj('strawberry_chocolate_cake',(-1.8,.1,0),(0,0,.3),1.3)
    cam((0,-6.4,1.8),(0,0,.95),56,1.9,(0,-.2,.8),z=1.28);render('couple',q,exp=.25)
def girls(q):
    reset();studio(key=1.25)
    obj('carrot_cake',(-.75,.0,0),(0,0,.4),1.6);obj('ceramic_vase_01',(1.0,.85,0),(0,0,0),1.45)
    obj('tea_set_01',(1.0,-.45,0),(0,0,.2),2.9) if 0 else None
    obj('throw_pillows_01',(-2.7,1.6,0),(0,0,.1),2.0) if 0 else None
    candle((-2.35,.8,0),1.1,.16);candle((-2.0,-.1,0),.7,.16);candle((2.7,1.0,0),.95,.16)
    obj('brass_goblets',(1.9,-.3,0),(0,0,.4),1.5) if 0 else None
    cam((0,-6.4,1.9),(0,0,.75),56,1.8,(0,-.2,.7),z=1.17);render('girls',q,exp=.25)
def yeshiva(q):
    reset();studio(key=1.1)
    obj('book_encyclopedia_set_01',(-.95,.8,0),(0,0,.1),2.9,only=['book%02d'%i for i in range(1,13)]);obj('vintage_oil_lamp',(1.35,.35,0),(0,0,0),2.7);obj('round_spectacles',(.2,-.75,0),(0,0,.35),.95);obj('vintage_pocket_watch',(2.35,-.6,0),(-1.45,0,.5),.62)
    cam((0,-6.4,2.0),(0,0,1.05),56,1.8,(0,-.1,.9),z=1.3);render('yeshiva',q,exp=.25)

def clearglass(e):
    def w(o):
        if o.type=='MESH':
            for m in o.data.materials:
                if m and m.use_nodes:
                    b=m.node_tree.nodes.get('Principled BSDF')
        for c in o.children:w(c)
    w(e)
def one(m,name,loc,rot=(0,0,0),size=1): return obj(m,loc,rot,size,only=[name])
def fruit(kind,xs):
    sz=dict(food_pomegranate_01=1.05,food_apple_01=.9,lemon=.85,food_avocado_01=1.15,food_kiwi_01=.75,food_pears_asian_01=.95,food_lime_01=.7,food_lychee_01=.45)
    for x,y,r in xs: obj(kind,(x,y,0),r,sz.get(kind,1))
def rosh(q):
    reset();studio(key=1.35)
    fruit('food_apple_01',[(-1.4,.45,(.05,.05,.4)),(-.75,-.2,(-.08,.1,2)),(-1.7,-.45,(.12,-.2,4))])
    P=[(.6,.35,1.15,(-.12,.18,1)),(1.6,.65,1.05,(.1,-.1,3)),(1.45,-.4,.92,(.8,.4,2))]
    for x,y,s,r in P: obj('food_pomegranate_01',(x,y,0),r,s)
    candle((-.15,1.5,0),1.2,.15)
    cam((0,-6.4,1.9),(0,0,.62),56,1.9,(0,-.2,.55),z=1.25);render('rosh',q,exp=.25)
def species(q):
    reset();studio(key=1.35)
    obj('wicker_basket_01',(-.55,.6,0),(0,0,.12),2.3)
    for x,y,z,s,r in[(-1.15,.5,.32,.88,(.1,.2,1)),(-.38,.65,.35,.92,(-.2,.1,2.5)),(.32,.55,.32,.84,(.2,-.2,4))]: put(load('food_pomegranate_01',None,s),(x,y,z),r)
    obj('wine_bottles_01',(1.2,.95,0),(0,0,0),1.95,only=['bordeaux'],axis=2);obj('brass_goblets',(1.85,.35,0),(0,0,0),1.1,only=['goblet_01'],axis=2)
    obj('food_pomegranate_01',(.75,-.55,0),(-.15,.15,.6),.95);obj('food_pomegranate_01',(-1.45,-.65,0),(.5,.3,2),.8)
    cam((0,-6.4,2.1),(.05,0,.76),56,1.9,(0,-.2,.6),z=1.2);render('species',q,exp=.25)
def fruits(q):
    reset();studio(key=1.35)
    obj('wicker_basket_01',(-.35,.75,0),(0,0,.12),2.5)
    for x,y,z,s,r in[(-1.0,.65,.35,.95,(.1,.2,1)),(-.15,.8,.38,1.0,(-.2,.1,2.5)),(.6,.7,.35,.9,(.2,-.2,4))]: put(load('food_pomegranate_01',None,s),(x,y,z),r)
    obj('food_pomegranate_01',(1.55,-.1,0),(-.15,.15,.6),1.15);obj('lemon',(-1.65,-.55,0),(1.5,0,.7),.72);obj('food_avocado_01',(.55,-.75,0),(1.5,0,1.1),.95);obj('food_apple_01',(-.75,-.7,0),(.05,.1,1),.72);obj('food_kiwi_01',(2.05,-.6,0),(1.45,0,.5),.58)
    obj('food_lychee_01',(1.75,-.95,0),(.3,0,.5),.36);obj('food_lychee_01',(-1.2,-1.0,0),(.8,1,.5),.36)
    cam((0,-6.4,2.1),(.1,0,.66),56,1.9,(0,-.3,.6),z=1.18);render('fruits',q,exp=.25)
def family(q):
    reset();studio(key=1.2)
    obj('strawberry_chocolate_cake',(-1.05,.1,0),(0,0,.4),1.65);obj('jug_01',(.55,.65,0),(0,0,.2),1.35);obj('croissant',(.45,-.75,0),(0,0,.5),.85);obj('croissant',(1.35,-.55,0),(0,0,-.35),.85)
    obj('food_apple_01',(1.75,.45,0),(0,.1,1),.72);candle((-2.15,1.0,0),1.0,.14);candle((2.3,1.1,0),.75,.14)
    cam((0,-6.4,2.2),(0,0,.62),56,1.9,(0,-.2,.5),z=1.18);render('family',q,exp=.2)
def iq(q):
    reset();studio(key=1.2)
    obj('vintage_microscope',(-1.05,.25,0),(0,0,.5),1.95);obj('magnifying_glass_01',(.35,-.75,0),(1.5,0,1.15),1.35)
    b=[('horse',0)];from sc2 import book
    book((1.25,.45,.17),(0,0,1.45),(1.2,1.7,.32),(.03,.07,.16));book((1.3,.45,.48),(0,0,1.68),(1.05,1.5,.27),(.20,.035,.022));put(load('mantel_clock_01',None,1.35),(1.3,.4,.62),(0,0,-.12))
    cam((0,-6.4,1.9),(.05,0,.9),56,1.8,(0,-.2,.9),z=1.24);render('iq',q,exp=.25)
def geo(q):
    reset();studio(key=1.35)
    obj('seadogs_compass',(-.15,-.35,0),(0,0,.3),1.25);obj('binoculars',(1.35,-.15,0),(0,0,.45),1.45);obj('vintage_suitcase',(-1.45,.75,0),(0,0,.2),1.65,only=['suitcase_01']);obj('dutch_ship_medium',(1.35,2.6,0),(0,0,.5),2.6)
    cam((0,-6.4,1.9),(0,0,.82),56,3.2,(-.1,-.1,.7),z=1.16);render('geo',q,exp=.5)
def vacation(q):
    reset();studio(key=1.35)
    obj('vintage_suitcase',(-.85,.5,0),(0,0,.18),1.75,only=['suitcase_01']);obj('fishermans_hat',(.75,-.25,0),(0,0,.4),1.45);obj('modified_thermos',(1.6,.65,0),(0,0,0),1.3);one('Camera_01','Camera_01',(-1.75,-.55,0),(0,0,.25),.8)
    cam((0,-6.4,1.9),(0,0,.72),56,1.9,(0,-.1,.7),z=1.16);render('vacation',q,exp=.3)
def girls(q):
    reset();studio(key=1.25)
    obj('carrot_cake',(-.55,.05,0),(0,0,.4),1.45);obj('antique_ceramic_vase_01',(1.75,.95,0),(0,0,0),1.35)
    one('tea_set_01','saucer_circular_03',(.75,-.55,0),size=.72);put(load('tea_set_01',['cup_small_01'],.5),(.75,-.55,.06),(0,0,.3));one('tea_set_01','saucer_circular_04',(1.65,-.25,0),size=.72);put(load('tea_set_01',['cup_small_02'],.5),(1.65,-.25,.06),(0,0,.3))
    candle((-2.05,.85,0),1.15,.15);candle((-1.8,.0,0),.7,.15);candle((.55,1.2,0),.9,.15)
    cam((0,-6.4,2.0),(0,0,.64),56,1.8,(0,-.2,.6),z=1.17);render('girls',q,exp=.25)
def yeshiva(q):
    reset();studio(key=1.15);from sc2 import book
    book((-.75,.35,.19),(0,0,1.45),(1.35,1.9,.36),(.10,.028,.016));book((-.7,.35,.53),(0,0,1.66),(1.25,1.75,.31),(.03,.06,.13));book((-.78,.35,.82),(0,0,1.5),(1.1,1.6,.27),(.10,.06,.025))
    obj('wooden_lantern_01',(1.25,.5,0),(0,0,.35),1.75);candle((1.25,.5,.12),.4,.13);obj('pocket_watch',(.55,-.7,0),(-1.5,0,.5),.6);one('stationery_supplies','pen_fancy',(1.7,-.6,0),(0,0,.35),1.0)
    cam((0,-6.4,2.0),(.1,0,.98),56,1.8,(0,-.1,.8),z=1.26);render('yeshiva',q,exp=.25)
def shabbat(q):
    reset();studio(key=1.0)
    e=obj('brass_candleholders',(-1.0,.3,0),(0,0,0),1.55,only=['candleholder_01'],axis=2);f=obj('brass_candleholders',(-.35,.5,0),(0,0,0),1.55,only=['candleholder_01'],axis=2)
    for x,y in((-1.0,.3),(-.35,.5)): flame((x,y,1.55),1.0);l=light((x,y-.4,2.2),(x,y,.8),.3,14,(1,.6,.25))
    obj('brass_goblets',(.75,.1,0),(0,0,0),1.15,only=['goblet_01'],axis=2);obj('food_pomegranate_01',(1.75,.35,0),(-.1,.15,1),.85);obj('wine_bottles_01',(-1.85,.75,0),(0,0,0),1.75,only=['bordeaux'],axis=2)
    cam((0,-6.4,1.75),(.0,0,.95),56,1.7,(0,.1,.9),z=1.24);render('shabbat',q,exp=.2)
def purim(q):
    reset();studio(key=1.35)
    obj('wicker_basket_01',(-.3,.45,0),(0,0,.1),2.3)
    for m,x,y,z,s,r in[('food_apple_01',-1.0,.4,.3,.75,(0,.1,1)),('lemon',-.45,.25,.4,.62,(1.4,.2,.5)),('food_pomegranate_01',.2,.55,.3,.85,(0,.2,2)),('croissant',.05,-.02,.5,.8,(.3,0,.3)),('food_kiwi_01',.7,.3,.4,.5,(1.4,0,1)),('strawberry_chocolate_cake',9,9,0,.1,(0,0,0))]: put(load(m,None,s),(x,y,z),r)
    obj('wine_bottles_01',(-.55,1.0,0),(0,.10,0),1.9,only=['bordeaux'],axis=2)
    obj('brass_goblets',(1.45,.35,0),(0,0,0),1.1,only=['goblet_02'],axis=2);obj('croissant',(1.35,-.75,0),(0,0,.3),.85)
    cam((0,-6.4,2.1),(.05,0,.78),56,1.8,(0,-.1,.6),z=1.2);render('purim',q,exp=.25)
def simcha(q):
    reset();studio(key=1.15)
    obj('strawberry_chocolate_cake',(-.15,-.05,.0),(0,0,.4),1.45);obj('brass_goblets',(1.25,.25,0),(0,0,0),1.15,only=['goblet_01'],axis=2);obj('brass_goblets',(1.95,.65,0),(0,0,0),1.15,only=['goblet_02'],axis=2)
    e=obj('brass_candleholders',(-1.6,.7,0),(0,0,.2),1.4,only=['candleholder_02'],axis=2);[flame((-1.6+d*math.cos(.2),.7+d*math.sin(.2),1.42 if not d else 1.37),.8) for d in(-.36,0,.36)]
    cam((0,-6.4,1.9),(0,0,.82),56,1.8,(0,-.1,.7),z=1.2);render('simcha',q,exp=.25)
def kids(q):
    reset();studio(key=1.35)
    obj('rubber_duck_toy',(-1.25,-.1,0),(0,0,.45),1.25);from sc2 import text
    w=wood('kw',(.34,.17,.07),(.50,.28,.12),.45);bl=mat('kb',(.03,.16,.5),.35);og=mat('ko',(.85,.27,.03),.35)
    def block(ch,loc,rz,m,s=.72):
        e=link(bpy.data.objects.new('b',None));o=box((s,s,s),w,(0,0,s/2),bev=.05);o.parent=e
        for i in range(4):
            t=text(ch,m,.6,.012,(0,0,0),(math.pi/2,0,i*math.pi/2),bev=.004);t.location=(s/2*math.sin(i*math.pi/2),-s/2*math.cos(i*math.pi/2),s*.2);t.parent=e
        e.location=loc;e.rotation_euler=(0,0,rz)
    block('א',(.35,.1,0),.15,og);block('ב',(-.42,.35,0),-.12,bl);block('ג',(-.02,.22,.72),.25,og)
    obj('Ukulele_01',(1.55,.75,0),(-.12,-.18,-.2),1.95);obj('baseball_01',(1.15,-.6,0),(.3,.4,0),.5)
    cam((0,-6.4,1.8),(0,0,.92),56,1.7,(0,-.1,.8),z=1.26);render('kids',q,exp=.25)
def shvatkids(q):
    reset();studio(key=1.4)
    obj('potted_plant_01',(.25,.35,0),(0,0,.4),2.0);obj('watering_can_metal_01',(-1.15,-.05,0),(0,0,-1.2),1.75);obj('planter_pot_clay',(1.4,.35,0),(0,0,0),.95);obj('potted_plant_04',(1.95,-.35,0),(0,0,1),.95)
    cam((0,-6.4,1.9),(.1,0,.92),56,1.9,(0,-.05,.8),z=1.22);render('shvatkids',q,exp=.3)
def pesach(q):
    reset();studio(key=1.15)
    obj('wine_bottles_01',(-1.25,.7,0),(0,0,0),2.0,only=['bordeaux'],axis=2);
    for i,(x,y) in enumerate([(-.45,.25),(.35,.55),(1.1,.2)]): obj('brass_goblets',(x,y,0),(0,0,i),1.1,only=['goblet_0%d'%(i%2+1)],axis=2)
    obj('brass_goblets',(1.85,.5,0),(0,0,3),1.1,only=['goblet_02'],axis=2)
    cam((0,-6.4,1.9),(.2,0,.8),56,1.8,(0,-.1,.7),z=1.2);render('pesach',q,exp=.2)
def tanach(q):
    reset();studio(key=1.15);from sc2 import book
    book((-.75,.35,.19),(0,0,1.45),(1.35,1.9,.36),(.03,.06,.13));book((-.7,.35,.53),(0,0,1.66),(1.25,1.75,.31),(.10,.028,.016));book((1.35,.55,.16),(0,0,1.2),(1.2,1.6,.30),(.03,.07,.045))
    obj('wooden_candlestick',(.45,.55,0),(0,0,0),1.5);obj('round_spectacles',(.75,-.65,0),(0,0,.3),.8)
    cam((0,-6.4,2.0),(.15,0,.8),56,1.8,(0,-.1,.7),z=1.18);render('tanach',q,exp=.45)
def world(q):
    reset();studio(key=1.35)
    obj('dutch_ship_medium',(.0,.6,0),(0,0,.45),2.6);obj('seadogs_compass',(-1.55,-.35,0),(0,0,.3),1.0);obj('binoculars',(1.65,-.45,0),(0,0,.45),1.05)
    cam((0,-6.4,1.7),(0,0,1.05),56,3,(0,0,1),z=1.32);render('world',q,exp=.6)
def science(q):
    reset();studio(key=1.35)
    obj('chemistry_set',(.35,.45,0),(0,0,-.05),3.2);obj('vintage_microscope',(-1.65,.0,0),(0,0,.5),1.7)
    cam((0,-6.4,1.8),(-.1,0,.78),56,2.2,(0,.1,.7),z=1.24);render('science',q,exp=.55)
def music(q):
    reset();studio(key=1.35)
    obj('Ukulele_01',(.2,.2,0),(0,1.40,.12),3.0) if 0 else obj('Ukulele_01',(-.9,.6,0),(-.12,.12,.1),2.2);obj('vintage_telephone_wall_clock',9) if 0 else None
    obj('cassette_player',(.95,.1,0),(0,0,-.2),1.7) if os.path.exists('ph/cassette_player') else None
    cam((0,-6.4,1.8),(0,0,.98),56,1.8,(0,0,.9),z=1.26);render('music',q,exp=.3)
def general(q):
    reset();studio(key=1.2);from sc2 import book
    book((-.75,.35,.17),(0,0,1.45),(1.3,1.8,.34),(.03,.07,.16));book((-.7,.35,.49),(0,0,1.7),(1.15,1.6,.29),(.20,.035,.022));put(load('alarm_clock_01',None,1.15),(-.7,.3,.64),(0,0,.12))
    obj('magnifying_glass_01',(.7,-.65,0),(1.5,0,1.1),1.3);obj('stationery_supplies',(1.5,.45,0),(0,0,.2),.8,only=['pencilcup'],axis=2) if 0 else None;obj('lightbulb_01',(1.55,.1,0),(1.35,0,.7),.85);obj('decor',0) if 0 else None
    cam((0,-6.4,1.85),(0,0,.86),56,1.7,(0,-.1,.9),z=1.22);render('general',q,exp=.25)
if __name__=='__main__':
    q=int(sys.argv[1])
    for n in sys.argv[2:]: globals()[n](q)
