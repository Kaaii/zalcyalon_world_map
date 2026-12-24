import json, numpy as np, heapq, cv2
from scipy import ndimage as ndi
P=json.load(open('../places.json'))
B=json.load(open('../buildings.json'))['items']
h=np.load('h1024.npy'); G=512
hh=cv2.resize(h,(G,G),interpolation=cv2.INTER_AREA)
water=hh<-0.015
m=int(G*0.035); water[:m,:]=water[-m:,:]=water[:,:m]=water[:,-m:]=False   # stay off the world's edge
dland=ndi.distance_transform_edt(water)
lab,nl=ndi.label(water)
extra=[('Kaldir N',0.12,0.585),('Helmdir N',0.22,0.585),('Skaherus N',0.30,0.575),('Qacheau N',0.36,0.525),('Ograr N',0.05,0.62),
 ('Cynthens E',0.555,0.68),('Cynthens S',0.47,0.79),('Aslon S',0.36,0.80),('Uglen S',0.31,0.84),('Freitho E',0.34,0.87),('Gelocole E',0.28,0.93),
 ('Ebraria W',0.12,0.72),('Jodua W',0.77,0.29),('Ibysini S',0.9,0.55)]
cands=[(n,u,v) for n,u,v in extra]+[(q['name'],q['x'],q['y']) for q in P if q['kind']=='town']+[('b%d'%i,b['u'],b['v']) for i,b in enumerate(B)]
ports=[]
for nm,u,v in cands:
    x,y=int(u*G),int(v*G); r=16 if nm in [e[0] for e in extra] else 10
    ys,xs=np.where(dland[max(y-r,0):y+r,max(x-r,0):x+r]>=2.5)
    if not len(xs): continue
    j=np.argmin((ys+max(y-r,0)-y)**2+(xs+max(x-r,0)-x)**2); py,px=ys[j]+max(y-r,0),xs[j]+max(x-r,0)
    if any(abs(px-q[1])<14 and abs(py-q[2])<14 for q in ports): continue
    ports.append((nm,px,py,lab[py,px]))
print('ports',len(ports))
cost=1+6*np.exp(-dland/3.0)
def astar(a,b):
    sx,sy=a; tx,ty=b; INF=1e18
    g=np.full((G,G),INF); g[sy,sx]=0; came={}
    pq=[(0,sx,sy)]
    nb=[(1,0,1),(-1,0,1),(0,1,1),(0,-1,1),(1,1,1.414),(1,-1,1.414),(-1,1,1.414),(-1,-1,1.414)]
    while pq:
        f,x,y=heapq.heappop(pq)
        if (x,y)==(tx,ty): break
        gc=g[y,x]
        for dx,dy,dd in nb:
            nx,ny=x+dx,y+dy
            if not water[ny,nx]: continue
            ng=gc+dd*cost[ny,nx]
            if ng<g[ny,nx]:
                g[ny,nx]=ng; came[(nx,ny)]=(x,y)
                heapq.heappush(pq,(ng+np.hypot(tx-nx,ty-ny),nx,ny))
    if (tx,ty) not in came: return None
    path=[(tx,ty)]
    while path[-1]!=(sx,sy): path.append(came[path[-1]])
    return path[::-1]
def simplify(path):
    pts=np.array(path,np.float32)
    pts=cv2.approxPolyDP(pts.reshape(-1,1,2),1.2,False).reshape(-1,2)
    for _ in range(3):   # Chaikin smoothing
        q=[pts[0]]
        for a,b in zip(pts[:-1],pts[1:]): q+= [a*.75+b*.25, a*.25+b*.75]
        q.append(pts[-1]); pts=np.array(q)
    return pts
routes=[]; done=set()
rng=np.random.default_rng(5)
for i,(na,ax,ay,la) in enumerate(ports):
    same=[(np.hypot(bx-ax,by-ay),j) for j,(nb_,bx,by,lb) in enumerate(ports) if j!=i and lb==la]
    same.sort()
    picks=[j for d,j in same[:3] if d>25]
    if len(same)>6: picks.append(same[rng.integers(4,min(len(same),14))][1])   # one longer trade run
    for j in picks:
        key=tuple(sorted((i,j)))
        if key in done: continue
        done.add(key)
        pa=astar((ax,ay),(ports[j][1],ports[j][2]))
        if pa and len(pa)>20: routes.append(simplify(pa)/G)
LONG=[('Kaldir N','Jodua W'),('Qacheau N','Jodua W'),('Helmdir N','Qacheau N'),('Ograr N','Kaldir N'),('Skaherus N','Baprysyra'),
 ('Cynthens S','Aslon S'),('Freitho E','Cynthens S'),('Gelocole E','Uglen S'),('Ebraria W','Ograr N'),('Ibysini S','Jodua W')]
byname={p[0]:p for p in ports}
for a,b in LONG:
    if a in byname and b in byname and byname[a][3]==byname[b][3]:
        pa=astar(byname[a][1:3],byname[b][1:3])
        if pa: routes.append(simplify(pa)/G)
    else: print('no long route',a,b, a in byname, b in byname)
print('routes',len(routes))
# fishing grounds & deep water points for creatures
deep=(hh<-0.12)&water
ys,xs=np.where(deep); sel=rng.choice(len(xs),min(400,len(xs)),replace=False)
deepPts=[[round(xs[k]/G,4),round(ys[k]/G,4)] for k in sel]
trench=(hh<-0.32)&water
ys,xs=np.where(trench); sel=rng.choice(len(xs),min(80,len(xs)),replace=False)
trenchPts=[[round(xs[k]/G,4),round(ys[k]/G,4)] for k in sel]
json.dump(dict(routes=[[[round(float(x),4),round(float(y),4)] for x,y in r] for r in routes],deep=deepPts,trench=trenchPts),
          open('../sea.json','w'))
vis=cv2.resize(cv2.imread('plain_clean2.png'),(1024,1024))
for r in routes: cv2.polylines(vis,[(np.array(r)*1024).astype(np.int32)],False,(0,255,255),1,cv2.LINE_AA)
for nm,px,py,l in ports: cv2.circle(vis,(px*2,py*2),3,(0,0,255),-1)
for u,v in trenchPts: cv2.circle(vis,(int(u*1024),int(v*1024)),2,(255,0,255),-1)
cv2.imwrite('prev_routes.jpg',vis)
import os; print(os.path.getsize('../sea.json'), len(deepPts), len(trenchPts))
