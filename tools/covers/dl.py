import json,os,sys,urllib.request,concurrent.futures as cf
UA={'User-Agent':'photo-picker/1.0'}
g=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60).read()
def one(m):
    try:
        d=json.loads(g('https://api.polyhaven.com/files/'+m))['gltf']['2k']['gltf'];D=f'ph/{m}';os.makedirs(D+'/textures',exist_ok=True)
        for p,x in {**d['include'],m+'.gltf':d}.items():
            f=f'{D}/{p}'
            if '..' in p: continue
            if not os.path.exists(f): os.makedirs(os.path.dirname(f),exist_ok=True); open(f,'wb').write(g(x['url']))
        return m,'ok'
    except Exception as e: return m,repr(e)
with cf.ThreadPoolExecutor(6) as ex:
    for r in ex.map(one,sys.argv[1:]): 
        if r[1]!='ok': print(r)
