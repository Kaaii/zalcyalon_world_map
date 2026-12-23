import cv2, numpy as np, json
from scipy import ndimage as ndi
from kingdoms import K,S
R=1024; f=R/1932
L=cv2.imread('lines_4096.png',cv2.IMREAD_UNCHANGED)
Fl=L[...,:3].astype(np.float32); mx=Fl.max(2); mn=Fl.min(2); sat=(mx-mn)/np.maximum(mx,1)
line=((L[...,3]>100)&(sat>0.45)).astype(np.uint8)*255
line=cv2.resize(cv2.dilate(line,np.ones((5,5),np.uint8)),(R,R),interpolation=cv2.INTER_AREA)
bar0=(line>50).astype(np.uint8)
meta=json.load(open('meta.json'))
SEA=[(300,300),(1200,500),(100,1500),(1110,1460),(800,1650),(1565,1250),(1900,1150),(1000,1900),(700,1880)]
SEED_OVERRIDE={'Adagyenzai':(1003,1032)}
def fill(bar,pt):
    ff=bar.copy(); m=np.zeros((R+2,R+2),np.uint8)
    if ff[pt[1],pt[0]]: return np.zeros((R,R),bool)
    cv2.floodFill(ff,m,pt,2); return ff==2
cache={}
def outside(k):
    if k not in cache:
        bar=cv2.dilate(bar0,np.ones((2*k+1,2*k+1),np.uint8)) if k else bar0
        o=np.zeros((R,R),bool)
        for x,y in SEA: o|=fill(bar,(min(int(x*f),R-1),min(int(y*f),R-1)))
        cache[k]=(bar,o)
    return cache[k]
reg=np.zeros((R,R),np.uint8); info={}
for idx,(name,lab,shc) in enumerate(K):
    if name in SEED_OVERRIDE: x,y=[int(v*f) for v in SEED_OVERRIDE[name]]
    else:
        sx,sy=meta['k'][name]['shield_c']; x,y=int(sx*R),int(sy*R)
    got=None
    for k in range(0,9):
        bar,o=outside(k)
        px,py=x,y
        if bar[py,px]:
            ys,xs=np.where(bar[y-20:y+20,x-20:x+20]==0)
            if len(ys)==0: continue
            j=np.argmin((ys-20)**2+(xs-20)**2); py,px=y-20+ys[j],x-20+xs[j]
        m=fill(bar,(int(px),int(py)))
        others=[(int(meta['k'][nm]['shield_c'][0]*R),int(meta['k'][nm]['shield_c'][1]*R)) for nm,_,_ in K if nm!=name]
        merged=any(m[oy,ox] for ox,oy in others)
        if m.sum()>0 and not (m&o).any() and m.sum()<0.09*R*R and not merged:
            got=(k,m); break
    if got is None or got[1].sum()<30:
        print('fallback disk',name)
        m=np.zeros((R,R),np.uint8); sx,sy=meta['k'][name]['shield_c']
        cv2.circle(m,(int(sx*R),int(sy*R)),int(meta['k'][name]['shield_h']*R*0.9),1,-1); got=(0,m.astype(bool))
    k,m=got
    if k: m=cv2.dilate(m.astype(np.uint8),np.ones((2*k+1,2*k+1),np.uint8)).astype(bool)&~cv2.dilate(bar0,np.ones((1,1),np.uint8)).astype(bool)
    m&=(reg==0)
    reg[m]=idx+1; info[name]=(k,int(m.sum()))
for n_,(k,s) in sorted(info.items(),key=lambda t:-t[1][1]): print(f'{n_:14s} k={k} {s/R/R*100:.2f}%')
dist,(iy,ix)=ndi.distance_transform_edt(reg==0,return_indices=True)
fl=reg[iy,ix]; m=(reg==0)&(dist<7)&(bar0>0)
reg[m]=fl[m]
np.save('reg1024.npy',reg); cv2.imwrite('out_regions.png',reg)
rng=np.random.default_rng(3); pal=rng.integers(40,255,(64,3)).astype(np.uint8); pal[0]=0
col=cv2.resize(cv2.imread('plain_clean.png'),(R,R),interpolation=cv2.INTER_AREA)
vis=np.where(reg[...,None]>0,(pal[reg]*0.6+col*0.4),col*0.5).astype(np.uint8)
cv2.imwrite('prev_regions.png',cv2.resize(vis,(900,900),interpolation=cv2.INTER_NEAREST))
# small enclaves: paint disks over parents
names=[k[0] for k in K]
for nm,rad in (('Espaelor',13),('Adagyenzai',9)):
    sx,sy=meta['k'][nm]['shield_c']; c=(int(sx*R),int(sy*R)+(2 if nm=='Espaelor' else 6))
    m=np.zeros((R,R),np.uint8); cv2.circle(m,c,rad,1,-1); reg[m>0]=names.index(nm)+1
np.save('reg1024.npy',reg); cv2.imwrite('out_regions.png',reg)
# stats
cls=cv2.resize(np.load('cls2048.npy'),(R,R),interpolation=cv2.INTER_NEAREST)
h=np.load('h1024.npy')
UNIT_PER_PX4096=1000/674.0
upx=UNIT_PER_PX4096*4096/R
stats={}
kern=np.ones((5,5),np.uint8)
for i,nm in enumerate(names):
    m=reg==i+1
    land=m&(cls>0); nl=max(int(land.sum()),1)
    comp={c:round(float(((cls==j)&m).sum())/nl*100,1) for j,c in ((1,'plains'),(2,'grass/forest'),(3,'sand/desert'),(4,'mountains'),(5,'snow'),(6,'pale flats'))}
    nb=set(np.unique(reg[cv2.dilate(m.astype(np.uint8),kern)>0]))-{0,i+1}
    ys,xs=np.where(m)
    stats[nm]=dict(land_area=round(float(land.sum())*upx*upx),sea_area=round(float((m&(cls==0)).sum())*upx*upx),
        comp=comp,peak=round(float(h[m].max()),3),neighbors=sorted(names[j-1] for j in nb),
        bbox=[float(xs.min()/R),float(ys.min()/R),float(xs.max()/R),float(ys.max()/R)])
json.dump(stats,open('stats.json','w'),indent=1)
print(stats['Lataris']); print(stats['Espaelor'])
