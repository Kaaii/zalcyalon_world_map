import cv2, numpy as np
M=2048
p=cv2.resize(cv2.imread('plain_clean.png'),(M,M),interpolation=cv2.INTER_AREA).astype(np.float32)
pb=cv2.GaussianBlur(p,(0,0),3); B,G,R=pb[...,0],pb[...,1],pb[...,2]
lum=0.3*R+0.59*G+0.11*B; mx=pb.max(2); mn=pb.min(2); sat=(mx-mn)/np.maximum(mx,1)
green=(G>R+8)&(G>B+8)
dark=np.clip((112-lum)/40,0,1)                     # darker green -> denser woods
autumn=((R>140)&(R-B>65)&(G<R-22)&(G>B+5)&(sat>0.38)).astype(np.float32)
autumn=cv2.morphologyEx(autumn,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
h=cv2.resize(np.load('h1024.npy'),(M,M))
reg=cv2.resize(np.load('reg1024.npy'),(M,M),interpolation=cv2.INTER_NEAREST)
exec(open('s5_height.py').read().split('# terrain heights')[0].split('rng=np.random')[0])  # gives land, water
# mountains mask from height detail: reuse the class map
cls=np.load('cls2048.npy')
mountain=(cls==4).astype(np.float32)
rng=np.random.default_rng(11)
def vnoise(cells,seed):
    r=np.random.default_rng(seed).random((cells,cells)).astype(np.float32)
    return cv2.resize(r,(M,M),interpolation=cv2.INTER_CUBIC)
patch=0.6*vnoise(40,3)+0.4*vnoise(110,4)
coast=cv2.erode(land,np.ones((5,5),np.uint8))
dens_g=green*dark*np.clip((patch-0.38)/0.25,0,1)
dens_a=autumn*np.clip((patch-0.25)/0.25,0,1)
dens=np.maximum(dens_g,dens_a*1.1)*(coast>0)*(1-cv2.GaussianBlur(mountain,(0,0),2)*0.9)*(h>0.01)
dens=np.clip(dens,0,1)
print('mean dens on land', dens[land>0].mean())
import sys
if len(sys.argv)>1:
    y,x=int(0.72*M),int(0.19*M); print("dbg",green[y,x],dark[y,x],patch[y-50:y+50,x-50:x+50].mean(),coast[y,x],mountain[y-30:y+30,x-30:x+30].mean(),h[y,x],dens[y-50:y+50,x-50:x+50].mean()); sys.exit()
TARGET=28000
prob=dens/dens.sum()*TARGET
u=rng.random((M,M)); pick=u<prob
ys,xs=np.where(pick); n=len(xs); print('trees',n)
jx=(xs+rng.random(n))/M; jy=(ys+rng.random(n))/M
kind=np.where(autumn[ys,xs]>0,2,np.where(rng.random(n)<0.45+0.4*dark[ys,xs],0,1))   # 0 pine,1 broadleaf,2 autumn broadleaf
col=pb[ys,xs][:,::-1]  # RGB
col=np.clip(col*0.9,0,255)
sc=np.clip(0.75+0.5*rng.random(n)+0.25*dens[ys,xs],0.6,1.5)
o=rng.permutation(n)   # shuffled so mobile can take a prefix
rec=np.zeros(n,dtype=[('u','<u2'),('v','<u2'),('k','u1'),('s','u1'),('r','u1'),('g','u1'),('b','u1'),('pad','u1')])
rec['u']=(jx*65535).astype(np.uint16); rec['v']=(jy*65535).astype(np.uint16); rec['k']=kind; rec['s']=(sc*100).astype(np.uint8)
rec['r'],rec['g'],rec['b']=col[:,0].astype(np.uint8),col[:,1].astype(np.uint8),col[:,2].astype(np.uint8)
rec=rec[o]; rec.tofile('../trees.bin')
vis=cv2.resize(p.astype(np.uint8),(1024,1024))
for x,y,k in list(zip(xs,ys,kind))[::2]:
    cv2.circle(vis,(x//2,y//2),0,(0,0,255) if k==2 else (255,0,255),-1)
cv2.imwrite('prev_trees.jpg',vis)
