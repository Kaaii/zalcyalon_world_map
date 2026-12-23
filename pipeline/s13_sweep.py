import cv2, numpy as np, json
p=cv2.imread('plain_clean.png'); N=4096
f=p.astype(np.float32); B,G,R=f[...,0],f[...,1],f[...,2]
lum=0.3*R+0.59*G+0.11*B; mx=f.max(2); mn=f.min(2); sat=(mx-mn)/np.maximum(mx,1)
water=((B>R+35)&(B>G+18)).astype(np.uint8); water=cv2.morphologyEx(water,cv2.MORPH_OPEN,np.ones((5,5),np.uint8))
edge=cv2.morphologyEx(water,cv2.MORPH_GRADIENT,np.ones((3,3),np.uint8))
lab=cv2.cvtColor(p,cv2.COLOR_BGR2LAB).astype(np.int32); blab=cv2.cvtColor(cv2.medianBlur(p,31),cv2.COLOR_BGR2LAB).astype(np.int32)
diff=np.sqrt(((lab-blab)**2).sum(2))
dark=(lum<85)&(sat<0.6)&(B<R+25); roof=(R>105)&(R-G>35)&(R-B>50)&(sat>0.42)
c5=cv2.dilate(edge,np.ones((5,5),np.uint8))>0
old=[b for b in json.load(open('../buildings.json'))['items']]
oldc=[((b['u'])*N,(b['v']-b['h']*0.42)*N) for b in old]
cands=[]
for mk in [((dark|roof)&~c5), ((diff>42)&~c5)]:
    obj=cv2.morphologyEx(mk.astype(np.uint8),cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
    md=cv2.dilate(obj,np.ones((7,7),np.uint8))
    n,l,st,cen=cv2.connectedComponentsWithStats(md,8)
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if not (14<=w<=130 and 14<=h<=130): continue
        raw=obj[y:y+h,x:x+w][l[y:y+h,x:x+w]==i].sum()
        if raw<45 or raw/(w*h)<0.08: continue
        cx,cy=x+w/2,y+h/2
        if any(abs(cx-ox)<30 and abs(cy-oy)<30 for ox,oy in oldc): continue
        if any(abs(cx-(q[0]+q[2]/2))<25 and abs(cy-(q[1]+q[3]/2))<25 for q in cands): continue
        cands.append([int(x),int(y),int(w),int(h)])
print(len(cands))
json.dump(cands,open('sweep_cands.json','w'))
T=90; tiles=[]
for i,(x,y,w,h) in enumerate(cands):
    pd=5; c=p[max(y-pd,0):y+h+pd,max(x-pd,0):x+w+pd]
    s=min((T-12)/c.shape[0],T/c.shape[1]); c=cv2.resize(c,(max(1,int(c.shape[1]*s)),max(1,int(c.shape[0]*s))),interpolation=cv2.INTER_CUBIC)
    t=np.full((T,T,3),40,np.uint8); t[12:12+c.shape[0],:c.shape[1]]=c
    cv2.putText(t,str(i),(2,10),cv2.FONT_HERSHEY_SIMPLEX,0.35,(0,255,255),1); tiles.append(t)
import glob,os
for fn in glob.glob('sweep_*.png'): os.remove(fn)
per=168
for s in range(0,len(tiles),per):
    ch=tiles[s:s+per]; ch+=[np.zeros((T,T,3),np.uint8)]*((-len(ch))%14)
    cv2.imwrite(f'sweep_{s//per}.png',np.vstack([np.hstack(ch[r:r+14]) for r in range(0,len(ch),14)]))
