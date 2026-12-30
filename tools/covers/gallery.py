# התמונות הכלליות של הגלריה: פרחים, עלים, נוף ואור. צילומי 360 בתיקיות hdt / hdt2 (Poly Haven, CC0), צילומים ב-ph9 ו-ph2/big (Wikimedia Commons, מאגר Unsplash). הפלט: cv9
import cv2,numpy as np
from pano import view
from PIL import Image,ImageEnhance
from concurrent.futures import ThreadPoolExecutor
J={'mist':('../hdt/spruit_sunrise',198,3,72),'willow':('../hdt/spruit_sunrise',118,3,62),'dusk':('../hdt/kiara_1_dawn',200,9,75),'pinksky':('../hdt/pink_sunrise',246,21,66),'bay':('../hdt/secluded_beach',178,2,80),'sunfield':('../hdt/sunflowers',120,2,62),'hills':('../hdt/golden_gate_hills',200,10,74),'lagoon':('../hdt/lakeside',222,6,72),
 'pines':('misty_pines',62,4,66,1.0),'greenwood':('mossy_forest',62,14,70,1.1),'canopy':('lauter_waterfall',285,16,66,1.12),'stream':('lauter_waterfall',250,-4,72,1.1),'path':('lush_dirt_path',214,4,66,1.05),'dawnlake':('spruit_dawn',225,4,72,1.12),'snowdawn':('stierberg_sunrise',214,2,72,1.1),'redforest':('autumn_meadow',133,9,62,1.1),'lonetree':('misty_dawn',84,8,58,1.12),'autumnwood':('autumn_forest_04',215,8,70,1.05)}
def fin(im,s=1.1,c=1.04):return ImageEnhance.Contrast(ImageEnhance.Color(im).enhance(s)).enhance(c)
def go(n):
    s,y,p,f,sat=J[n];im=cv2.resize(view(cv2.imread(f'hdt2/{s}.jpg'),y,p,f,2160,1056),(1080,528),interpolation=cv2.INTER_AREA);fin(Image.fromarray(im[...,::-1]),sat).save(f'cv9/{n}.png')
with ThreadPoolExecutor(3) as e:list(e.map(go,J))
def crop(p,n,cx=.5,cy=.5,z=1,flip=0,s=1.06):
    im=Image.open(p).convert('RGB');W,H=im.size;k=min(W/1080,H/528)*z;a,b=1080*k,528*k;x=min(max(cx*W-a/2,0),W-a);y=min(max(cy*H-b/2,0),H-b)
    fin(im.crop((x,y,x+a,y+b)).resize((1080,528),Image.LANCZOS),s).save(f'cv9/{n}.png')
P='ph9/';B='ph2/big/';W='../../client/src/assets/season/'
for a in [(P+'Dense_pink_peonies.jpg','peonies',.5,.55),(P+'Peonies_with_white_space.jpg','peony',.5,.62),(P+'Pastel_pink_roses.jpg','roses',.5,.75),(P+'Pastel_rose_bouquet.jpg','bouquet',.5,.45),(P+'Pink_cherry_blossom_on_blue.jpg','pinkbloom'),(P+'Magnolia_blossom.jpg','magnolia',.5,.5),(P+'Springtime_magnolia.jpg','magnolias',.5,.45),(P+'Cherry-blossom-branch.jpg','whitebloom',.5,.62),(P+'Lavender_flower_bed_in_the_evening.jpg','heather',.5,.5),(P+'Lavender-meadow.jpg','pinkmeadow'),(P+'Purple_lavender_field.jpg','lavenders',.5,.5,1,0,.8),(B+'Lavender_field.jpg','lavender',.5,.55),(B+'Elegant_sunflower.jpg','sunflower',.5,.45),(B+'Rainbow_under_Sk_gafoss_waterfall.jpg','rainbow'),(B+'Iceberg_reflection_in_J_kuls_rl_n.jpg','iceberg'),(B+'Desert_Dunes.jpg','dunes',.5,.45),('tex9/leaves_forest_ground.jpg','fallen',.5,.4,.62),
 (W+'sea-wide.webp','sea'),(W+'brook-wide.webp','brook'),(W+'autumn-wide.webp','autumn'),(W+'snow-wide.webp','snow'),(W+'tulips-wide.webp','tulips'),(W+'stars-wide.webp','stars'),(W+'gold-wide.webp','rings')]:crop(*a)
