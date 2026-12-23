import cv2, numpy as np, json
from kingdoms import K,S
N=4096
p=cv2.imread('plain_4096.png')
g=cv2.imread('grey_4096.png').astype(np.float32)
ov=cv2.imread('overlay_4096.png',cv2.IMREAD_UNCHANGED)
sh=json.load(open('shields.json'))
# --- fix Lataris shield (bigger)
cx,cy=int(1323*S),int(1340*S)
F=ov[...,:3].astype(np.int32); A=ov[...,3]
dark=((F.max(2)<80)&(A>200)).astype(np.uint8)
r=130; x0,y0=cx-r,cy-r
n,l,st,_=cv2.connectedComponentsWithStats(dark[y0:cy+r,x0:cx+r],8)
i=max(range(1,n),key=lambda i:st[i][2]*st[i][3] if st[i][2]<240 and st[i][3]<250 else 0)
x,y,w,h,_=st[i]; sh['Lataris']['shield']=[int(x0+x),int(y0+y),int(w),int(h)]
print('Lataris',sh['Lataris'])

# --- shield masks (filled outline), atlas
CW,CH=128,160
cols=8; rows=(len(K)+cols-1)//cols
atlas=np.zeros((rows*CH,cols*CW,4),np.uint8)
shieldmask=np.zeros((N,N),np.uint8)
meta={}
for idx,(name,lab,_) in enumerate(K):
    x,y,w,h=sh[name]['shield']; p_=4
    x0,y0,x1,y1=x-p_,y-p_,x+w+p_,y+h+p_
    d=dark[y0:y1,x0:x1].copy()
    # restrict to the main component then fill holes
    n,l,st,_=cv2.connectedComponentsWithStats(d,8)
    big=max(st[i][4] for i in range(1,n))
    keep=[i for i in range(1,n) if st[i][4]>0.06*big and st[i][1]+st[i][3]<d.shape[0]*0.97] or [max(range(1,n),key=lambda i:st[i][4])]
    if name=='Adagyenzai': keep=[max(range(1,n),key=lambda i:st[i][4])]
    m=np.isin(l,keep).astype(np.uint8)*255
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((5,5),np.uint8))
    cnts,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE)
    hull=cv2.convexHull(np.vstack(cnts)); fill=np.zeros_like(m); cv2.fillPoly(fill,[hull],255)
    fill=cv2.dilate(fill,np.ones((3,3),np.uint8))
    shieldmask[y0:y1,x0:x1]=np.maximum(shieldmask[y0:y1,x0:x1],cv2.dilate(fill,np.ones((7,7),np.uint8)))
    crop=ov[y0:y1,x0:x1].copy()
    crop[...,3]=np.minimum(crop[...,3],cv2.GaussianBlur(fill,(3,3),0))
    sc=min((CW-4)/crop.shape[1],(CH-4)/crop.shape[0])
    cr=cv2.resize(crop,(int(crop.shape[1]*sc),int(crop.shape[0]*sc)),interpolation=cv2.INTER_AREA)
    r_,c_=divmod(idx,cols); oy=r_*CH+(CH-cr.shape[0])//2; ox=c_*CW+(CW-cr.shape[1])//2
    atlas[oy:oy+cr.shape[0],ox:ox+cr.shape[1]]=cr
    meta[name]=dict(cell=[c_,r_],aspect=cr.shape[1]/cr.shape[0],
        shield_c=[(x+w/2)/N,(y+h/2)/N],label_c=[lab[0]*S/N,lab[1]*S/N],shield_h=h/N)
cv2.imwrite('out_shields.png',atlas)

# --- lines-only overlay: drop shields; drop achromatic text in kingdom label boxes
Ff=ov[...,:3].astype(np.float32); mx=Ff.max(2); mn=Ff.min(2)
sat=(mx-mn)/np.maximum(mx,1)
achro=(sat<0.5)
labelmask=np.zeros((N,N),np.uint8)
small={'Espaelor':0.6,'The Arcanum':0.6,'Adagyenzai':0.6,'Lataris':1.6}
for name,lab,_ in K:
    s=small.get(name,1.0)
    disp={'Lataris':'LATARIS'}.get(name,name)
    w=int((len(disp)*17+18)*s*S); h=int(30*s*S)
    x,y=int(lab[0]*S),int(lab[1]*S)
    cv2.rectangle(labelmask,(x-w//2,y-h//2),(x+w//2,y+h//2),255,-1)
lines=ov.copy()
kill=(shieldmask>0)|((labelmask>0)&~((sat>0.6)&(mx>150)))
lines[...,3][kill]=0
km=(kill&((labelmask>0)|(shieldmask>0))).astype(np.uint8)*255
km=cv2.dilate(km,np.ones((3,3),np.uint8))
n,l,st,_=cv2.connectedComponentsWithStats(((labelmask>0)|(shieldmask>0)).astype(np.uint8),8)
for i in range(1,n):
    x,y,w,h,_=st[i]; x0,y0=max(x-12,0),max(y-12,0); x1,y1=x+w+12,y+h+12
    sub=lines[y0:y1,x0:x1]; m=km[y0:y1,x0:x1]
    pm=sub[...,:3].astype(np.float32)*(sub[...,3:4]/255.)
    rgb=cv2.inpaint(pm.astype(np.uint8),m,7,cv2.INPAINT_TELEA).astype(np.float32)
    al=cv2.inpaint(sub[...,3].copy(),m,7,cv2.INPAINT_TELEA).astype(np.float32)
    un=np.clip(rgb/np.maximum(al[...,None]/255.,1e-3),0,255)
    sel=m>0
    sub[...,:3][sel]=un[sel].astype(np.uint8); sub[...,3][sel]=al[sel].astype(np.uint8)
# --- compass/scale: move from terrain into overlay
bx0,by0,bx1,by1=1770,10,2580,710
P=p[by0:by1,bx0:bx1].astype(np.int32)
sea=(P[...,0]>P[...,2]+45)&(P[...,0]>P[...,1]+25)
cm=(~sea).astype(np.uint8)*255
cm=cv2.morphologyEx(cm,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
cm=cv2.dilate(cm,np.ones((9,9),np.uint8))
patch=p[by0:by1,bx0-860:bx1-860].astype(np.float32)
feather=cv2.GaussianBlur(cm,(0,0),4).astype(np.float32)[...,None]/255
filled=(P*(1-feather)+patch*feather)
C1=g[by0:by1,bx0:bx1]; B1=233.0; C2=P.astype(np.float32); B2=filled
dB=B1-B2; dC=C1-C2
a=np.clip(1-(dC*dB).sum(2)/np.maximum((dB*dB).sum(2),1),0,1)
a[cm==0]=0
a3=np.maximum(a,0.05)[...,None]
Fc=np.clip((C2-(1-a3)*B2)/a3,0,255)
cmp=np.dstack([Fc,a*255]).astype(np.uint8)
def over(dst,src):
    sa=src[...,3:4]/255.; da=dst[...,3:4]/255.
    oa=sa+da*(1-sa)
    oc=(src[...,:3]*sa+dst[...,:3]*da*(1-sa))/np.maximum(oa,1e-4)
    return np.dstack([oc,oa*255]).astype(np.uint8)
plain2=p.copy(); plain2[by0:by1,bx0:bx1]=filled.astype(np.uint8)
for L in (lines,ov):
    L[by0:by1,bx0:bx1]=over(L[by0:by1,bx0:bx1].astype(np.float32),cmp.astype(np.float32))
cv2.imwrite('plain_clean.png',plain2)
cv2.imwrite('lines_4096.png',lines)
cv2.imwrite('full_4096.png',ov)
json.dump(dict(cols=cols,rows=rows,cw=CW,ch=CH,k=meta),open('meta.json','w'),indent=0)
# previews
al=lines[...,3:4]/255.
pv=(plain2*(1-al)+lines[...,:3]*al).astype(np.uint8)
cv2.imwrite('prev_lines.jpg',cv2.resize(pv,(1600,1600),interpolation=cv2.INTER_AREA))
cv2.imwrite('prev_lines_crop.jpg',pv[2400:3300,900:2000])
cv2.imwrite('prev_compass.jpg',pv[0:720,1700:2650])
