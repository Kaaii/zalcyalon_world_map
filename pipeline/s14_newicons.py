import cv2, numpy as np, json
p=cv2.imread('plain_clean.png'); N=4096
f=p.astype(np.float32); B,G,R=f[...,0],f[...,1],f[...,2]
lum=0.3*R+0.59*G+0.11*B; mx=f.max(2); mn=f.min(2); sat=(mx-mn)/np.maximum(mx,1)
lab=cv2.cvtColor(p,cv2.COLOR_BGR2LAB).astype(np.int32); blab=cv2.cvtColor(cv2.medianBlur(p,31),cv2.COLOR_BGR2LAB).astype(np.int32)
diff=np.sqrt(((lab-blab)**2).sum(2))
obj=((diff>32)|((lum<85)&(sat<0.6))|((R>105)&(R-G>35)&(R-B>50)&(sat>0.42))).astype(np.uint8)
P={q['name']:q for q in json.load(open('../places.json'))}
off={'Adagyenzai':(-3,27),'Lataris City':(10,23),'Gallows':(3,30),'Union City':(3,17),'Haven':(0,13),'Redwall':(0,17),
 'Saltriver Junction':(-2,23),'Phoenix Landing':(0,17),'Seasurge City':(3,20),'Saltpetersburg':(-3,20),'Seketh':(0,17),
 'Baprysyra':(-3,13),'Vemvitis':(-2,20),'Driftwood':(3,13),'Redrock Mines':(0,13),'Arcadia Ranch':(0,3),'Kobolt Peak':(0,3)}
boxes=[]; names=[]
for nm,(dx,dy) in off.items():
    q=P[nm]; tx,ty=int(q['x']*N+dx),int(q['y']*N+dy); r=40
    x0,y0=tx-r,ty-r; win=cv2.dilate(obj[y0:ty+r,x0:tx+r],np.ones((3,3),np.uint8))
    n,l,st,cen=cv2.connectedComponentsWithStats(win,8)
    best=min(range(1,n),key=lambda i:np.hypot(cen[i][0]-r,cen[i][1]-r)-0.002*st[i][4]) if n>1 else None
    x,y,w,h,_=st[best]
    w=min(w,70); h=min(h,70)
    boxes.append([int(x0+x-2),int(y0+y-2),int(w+4),int(h+4)]); names.append(nm)
sw=json.load(open('sweep_cands.json'))
pick=[4,5,45,51,52,54,55,61,62,63,70,73,75,79,80,82,84,85,86,90,93,95,96,112,116,265,271,285,295,303,313,336,347,367,375,402,422,434,464]
for i in pick: boxes.append(sw[i]); names.append('sweep%d'%i)
# drop sweep picks that duplicate a town icon
keep=[]
for i,b in enumerate(boxes):
    c=(b[0]+b[2]/2,b[1]+b[3]/2)
    if any(abs(c[0]-(q[0]+q[2]/2))<22 and abs(c[1]-(q[1]+q[3]/2))<22 for q in [boxes[j] for j in keep]): continue
    keep.append(i)
boxes=[boxes[i] for i in keep]; names=[names[i] for i in keep]
print(len(boxes))
json.dump(dict(boxes=boxes,names=names),open('new_icons.json','w'))
T=100; tiles=[]
for i,(x,y,w,h) in enumerate(boxes):
    pd=6; c=p[max(y-pd,0):y+h+pd,max(x-pd,0):x+w+pd]
    s=min((T-12)/c.shape[0],T/c.shape[1]); c=cv2.resize(c,(int(c.shape[1]*s),int(c.shape[0]*s)),interpolation=cv2.INTER_CUBIC)
    t=np.full((T,T,3),40,np.uint8); t[12:12+c.shape[0],:c.shape[1]]=c
    cv2.putText(t,f'{i} {names[i][:11]}',(2,10),cv2.FONT_HERSHEY_SIMPLEX,0.32,(0,255,255),1); tiles.append(t)
tiles+=[np.zeros((T,T,3),np.uint8)]*((-len(tiles))%12)
cv2.imwrite('new_icons.png',np.vstack([np.hstack(tiles[r:r+12]) for r in range(0,len(tiles),12)]))
