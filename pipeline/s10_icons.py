import cv2, numpy as np, json
p=cv2.imread('plain_clean.png'); N=4096
f=p.astype(np.float32); B,G,R=f[...,0],f[...,1],f[...,2]
lum=0.3*R+0.59*G+0.11*B; mx=f.max(2); mn=f.min(2); sat=(mx-mn)/np.maximum(mx,1)
water=((B>R+35)&(B>G+18)).astype(np.uint8)
water=cv2.morphologyEx(water,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
edge=cv2.morphologyEx(water,cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8))
coast=cv2.dilate(edge,np.ones((9,9),np.uint8))>0
dark=(lum<78)&(sat<0.55)&(B<R+25)
roof=(R>110)&(R-G>40)&(R-B>55)&(sat>0.45)
white=(lum>225)&(sat<0.12)
lab=cv2.cvtColor(p,cv2.COLOR_BGR2LAB).astype(np.int32); blab=cv2.cvtColor(cv2.medianBlur(p,31),cv2.COLOR_BGR2LAB).astype(np.int32)
diff=np.sqrt(((lab-blab)**2).sum(2))
coast2=cv2.dilate(edge,np.ones((5,5),np.uint8))>0
obj=(((dark|roof)&~coast)|((diff>48)&~coast2)).astype(np.uint8)
obj&=(water==0)
obj=cv2.morphologyEx(obj,cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
md=cv2.dilate(obj,np.ones((11,11),np.uint8))
cls=cv2.resize(np.load('cls2048.npy'),(N,N),interpolation=cv2.INTER_NEAREST)
mtn=cv2.GaussianBlur((cls==4).astype(np.float32),(0,0),14)
n,l,st,cen=cv2.connectedComponentsWithStats(md,8)
cands=[]
for i in range(1,n):
    x,y,w,h,a=st[i]
    if not (20<=w<=170 and 20<=h<=170): continue
    raw=obj[y:y+h,x:x+w][l[y:y+h,x:x+w]==i].sum()
    if raw<90 or raw/(w*h)<0.07: continue
    cx,cy=int(cen[i][0]),int(cen[i][1])
    if mtn[cy,cx]>0.3: continue
    cands.append([int(x),int(y),int(w),int(h)])
print(len(cands))
json.dump(cands,open('icon_cands.json','w'))
T=120; tiles=[]
for i,(x,y,w,h) in enumerate(cands):
    pd=8; c=p[max(y-pd,0):y+h+pd,max(x-pd,0):x+w+pd]
    s=min((T-14)/c.shape[0],T/c.shape[1]); c=cv2.resize(c,(max(1,int(c.shape[1]*s)),max(1,int(c.shape[0]*s))))
    t=np.full((T,T,3),40,np.uint8); t[14:14+c.shape[0],:c.shape[1]]=c
    cv2.putText(t,str(i),(2,11),cv2.FONT_HERSHEY_SIMPLEX,0.4,(0,255,255),1); tiles.append(t)
import glob,os
for fn in glob.glob('icons_*.png'): os.remove(fn)
per=100
for s in range(0,len(tiles),per):
    chunk=tiles[s:s+per]; chunk+=[np.zeros((T,T,3),np.uint8)]*((-len(chunk))%10)
    cv2.imwrite(f'icons_{s//per}.png',np.vstack([np.hstack(chunk[r:r+10]) for r in range(0,len(chunk),10)]))
