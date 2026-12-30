from ph import *
import sys
# כלי שחמט לעיצוב "שחמט" של פרסום משחקים: שורה שקופה לכרטיס, ותמונה גבוהה לפרסומת הצד
def p(n,x,y,rz=0,s=1): return obj('chess_set',(x,y,0),(0,0,rz),s,only=[n],axis=2)
def nokings():
    # בראש המלך בסט הזה יש צלב: במקומו עוד מלכה
    for c in ('white','black'):
        k=[o for o in bpy.data.objects if o.name.startswith(f'piece_king_{c}')];w=[o for o in bpy.data.objects if o.name.startswith(f'piece_queen_{c}')]
        for o in k: o.data=w[0].data
def row(q):
    reset();studio(floor=False,bokeh=False,key=2.0,cool=.8)
    p('piece_queen_black',-1.75,.3,.3,1.62);p('piece_knight_white_01',-.92,-.25,-.5,1.22);p('piece_bishop_white_01',-.1,.3,.2,1.35)
    p('piece_rook_black_01',.62,-.15,.4,1.02);p('piece_pawn_white_01',1.25,.25,.1,.85)
    camera((-.25,-8,1.25),(-.25,0,.82),70,16,(0,0,.7),z=1);render('chessrow',q,w=1200,h=560,transparent=True,exp=.45)
def tall(q):
    reset();studio(key=1.25)
    obj('chess_set',(0,1.0,0),(0,0,.42),6.4);nokings()
    camera((-.5,-5.4,2.3),(-.1,.2,.95),50,2.4,(0,-.9,.6),z=1.0);render('chesstall',q,w=600,h=960,exp=.25)
def smart(q):
    reset();studio(key=1.3)
    obj('chess_set',(0,.6,0),(0,0,.42),5.2);nokings()
    cam=camera((-.4,-5.9,2.3),(0,.1,.4),60,2.6,(0,-1.0,.5),z=1.12);render('smart5',q,exp=.25)
{'smart':smart,'row':row,'tall':tall}[sys.argv[2]](int(sys.argv[1]))

