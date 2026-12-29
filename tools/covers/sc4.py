# תמונה לתשובה: חפץ אחד באותו סטודיו, 4:3
from ph import *
I=dict(compass=('seadogs_compass',None,(0,0,.35)),watch=('pocket_watch',None,(-.12,0,.1)),binoc=('binoculars',['column','left','right'],(0,0,.45)),magnifier=('magnifying_glass_01',None,(0,1.25,.5)),
 microscope=('vintage_microscope',None,(0,0,.6)),glasses=('round_spectacles',None,(0,0,.3)),pomegranate=('food_pomegranate_01',None,(-.1,.12,.6)),apple=('food_apple_01',None,(.05,.05,.4)),lemon=('lemon',None,(0,1.45,.35)),avocado=('food_avocado_01',None,(1.5,0,.9)),kiwi=('food_kiwi_01',None,(1.45,0,.8)),
 knight=('chess_set',['piece_knight_white_01'],(0,0,.6)),bishop=('chess_set',['piece_bishop_white_01'],(0,0,.4)),rook=('chess_set',['piece_rook_white_01'],(0,0,.4)),queen=('chess_set',['piece_queen_white'],(0,0,0)))
def go(n,q):
    m,only,r=I[n];reset();studio(key=1.45);e=load(m,only,1);bpy.context.view_layer.update()
    P=[];
    def w(o):
        if o.type=='MESH': P.extend(o.matrix_world@v.co for v in o.data.vertices)
        for c in o.children:w(c)
    e.rotation_euler=r;bpy.context.view_layer.update();w(e)
    dx=max(p.x for p in P)-min(p.x for p in P);dz=max(p.z for p in P)-min(p.z for p in P);s=min(1.9/dx,1.5/dz)
    cx=(max(p.x for p in P)+min(p.x for p in P))/2;cy=(max(p.y for p in P)+min(p.y for p in P))/2
    e.scale=(s,)*3;e.location=(-cx*s,-cy*s,0);ground(e);h=dz*s
    camera((0,-6.2,1.9),(0,0,h*.5+.02),62,3.5,(0,-.1,h*.5),z=.80);render('o_'+n,q,w=880,h=660,exp=.3)
if __name__=='__main__':
    for n in sys.argv[2:]: go(n,int(sys.argv[1]))
