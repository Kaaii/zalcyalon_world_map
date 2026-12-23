import cv2, numpy as np, json, os
from PIL import Image
N=4096
p=cv2.imread('plain_clean.png')
big=cv2.imread('source/World_Map.png', cv2.IMREAD_COLOR); SB=big.shape[1]/N
P=json.load(open('icon_pick.json'))
old=P['sel']+[P['extra'][i] for i in [2,7,11,13,16,22,30,36,37,39,41,46,49,59]]
NI=json.load(open('new_icons.json'))
PL={q['name']:q for q in json.load(open('../places.json'))}
off={'Adagyenzai':(-3,27),'Lataris City':(10,23),'Gallows':(3,30),'Union City':(3,17),'Haven':(0,13),'Redwall':(0,17),
 'Saltriver Junction':(-2,23),'Phoenix Landing':(0,17),'Seasurge City':(3,20),'Saltpetersburg':(-3,20),'Seketh':(0,17),
 'Baprysyra':(-3,13),'Vemvitis':(-2,20),'Driftwood':(3,13),'Redrock Mines':(0,13),'Arcadia Ranch':(0,3),'Kobolt Peak':(0,3)}
size={'Lataris City':58,'Seasurge City':46,'Gallows':40,'Adagyenzai':40}
towns=[]
for nm,(dx,dy) in off.items():
    s=size.get(nm,36); cx,cy=PL[nm]['x']*N+dx,PL[nm]['y']*N+dy
    towns.append([int(cx-s/2),int(cy-s/2),s,s])
sweep=[b for b,n in zip(NI['boxes'],NI['names']) if n.startswith('sweep')]
allb=towns+old+sweep
keep=[]
for b in allb:
    c=(b[0]+b[2]/2,b[1]+b[3]/2)
    if any(abs(c[0]-(q[0]+q[2]/2))<0.45*max(b[2],q[2]) and abs(c[1]-(q[1]+q[3]/2))<0.45*max(b[3],q[3]) for q in keep): continue
    keep.append(b)
print('boxes',len(allb),'->',len(keep))
def segment(k,x,y,w,h):
    pd=18; x0,y0,x1,y1=max(x-pd,0),max(y-pd,0),min(x+w+pd,N),min(y+h+pd,N)
    crop=p[y0:y1,x0:x1].copy(); mask=np.zeros(crop.shape[:2],np.uint8)
    rx,ry=max(x-x0-2,1),max(y-y0-2,1); rect=(rx,ry,min(w+4,crop.shape[1]-rx-1),min(h+4,crop.shape[0]-ry-1))
    bgd=np.zeros((1,65)); fgd=np.zeros((1,65))
    cv2.grabCut(crop,mask,rect,bgd,fgd,6,cv2.GC_INIT_WITH_RECT)
    ring=np.ones(crop.shape[:2],bool); ring[rect[1]:rect[1]+rect[3],rect[0]:rect[0]+rect[2]]=False
    rp=crop[ring].reshape(-1,3).astype(np.float32)
    _,_,cent=cv2.kmeans(rp,8,None,(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,20,1.0),2,cv2.KMEANS_PP_CENTERS)
    cent=np.vstack([cent,np.array([[150,207,217],[140,190,200],[135,200,210]],np.float32)])
    dmin=np.sqrt(((crop.reshape(-1,1,3).astype(np.float32)-cent[None])**2).sum(2)).min(1).reshape(crop.shape[:2])
    lum=crop.astype(np.float32)@np.array([.11,.59,.3],np.float32)
    bgl=(dmin<18)&(lum>70)
    m2=mask.copy(); m2[bgl&((mask==1)|(mask==3))]=cv2.GC_PR_BGD
    m2[bgl&(cv2.erode(bgl.astype(np.uint8),np.ones((5,5),np.uint8))>0)]=cv2.GC_BGD
    if ((m2==1)|(m2==3)).sum()>30:
        try: cv2.grabCut(crop,m2,None,bgd,fgd,4,cv2.GC_INIT_WITH_MASK); mask=m2
        except cv2.error: pass
    fg=np.where((mask==1)|(mask==3),255,0).astype(np.uint8)
    fg=cv2.morphologyEx(fg,cv2.MORPH_OPEN,np.ones((2,2),np.uint8))
    n,l,st,cen=cv2.connectedComponentsWithStats(fg,8)
    if n<2: return None
    ba=max(st[i][4] for i in range(1,n)); fg=np.isin(l,[i for i in range(1,n) if st[i][4]>0.15*ba]).astype(np.uint8)*255
    ff=fg.copy(); hh,ww=ff.shape; mm=np.zeros((hh+2,ww+2),np.uint8); cv2.floodFill(ff,mm,(0,0),128)
    fg=np.where(ff==128,0,255).astype(np.uint8)
    if (fg>0).sum()<40: return None
    return x0,y0,fg
exec(open('s15_towns.py').read())
_lab=cv2.cvtColor(p,cv2.COLOR_BGR2LAB).astype(np.int32); _blab=cv2.cvtColor(cv2.medianBlur(p,25),cv2.COLOR_BGR2LAB).astype(np.int32)
tdiff=np.sqrt(((_lab-_blab)**2).sum(2))
out=p.copy(); cuts=[]; tiles=[]
DROP={75,95,96,102,103,116,120}
for k,b in enumerate(keep):
    if k in DROP: continue
    r=town_seg(p,tdiff,segment,k,b)
    if r is None: print('skip',k); continue
    x0,y0,mk=r; ys,xs=np.where(mk>0)
    bx0,by0,bx1,by1=xs.min(),ys.min(),xs.max()+1,ys.max()+1
    out[y0:y0+mk.shape[0],x0:x0+mk.shape[1]]=cv2.inpaint(out[y0:y0+mk.shape[0],x0:x0+mk.shape[1]],cv2.dilate(mk,np.ones((5,5),np.uint8)),5,cv2.INPAINT_TELEA)
    X0,Y0,X1,Y1=[int(round(v*SB)) for v in (x0+bx0,y0+by0,x0+bx1,y0+by1)]
    crop=big[Y0:Y1,X0:X1]
    am=cv2.GaussianBlur(cv2.resize(mk[by0:by1,bx0:bx1],(X1-X0,Y1-Y0),interpolation=cv2.INTER_LINEAR),(0,0),1.0)
    cuts.append(dict(img=np.dstack([crop[...,::-1],am]),u=(x0+(bx0+bx1)/2)/N,v=(y0+(by0+by1)/2)/N,w=(bx1-bx0)/N,h=(by1-by0)/N))
    pv=crop.copy(); a=am[...,None]/255.; pv=(pv*a+np.array([70,20,70])*(1-a)).astype(np.uint8)
    T=96; s=min((T-12)/pv.shape[0],T/pv.shape[1]); pv=cv2.resize(pv,(max(1,int(pv.shape[1]*s)),max(1,int(pv.shape[0]*s))))
    t=np.full((T,T,3),30,np.uint8); t[12:12+pv.shape[0],:pv.shape[1]]=pv; cv2.putText(t,str(len(cuts)-1),(2,10),cv2.FONT_HERSHEY_SIMPLEX,.35,(0,255,255),1); tiles.append(t)
print('cutouts',len(cuts))
tiles+=[np.zeros((96,96,3),np.uint8)]*((-len(tiles))%14)
cv2.imwrite('all_cuts.png',np.vstack([np.hstack(tiles[r:r+14]) for r in range(0,len(tiles),14)]))
cv2.imwrite('plain_clean2.png',out); cv2.imwrite('../terrain.jpg',out,[cv2.IMWRITE_JPEG_QUALITY,84])
AW=2048; mh=max(c['img'].shape[0] for c in cuts); S=min(1.0,220/mh)
order=sorted(range(len(cuts)),key=lambda i:-cuts[i]['img'].shape[0]); xx=yy=rowh=0; place={}
for i in order:
    im=cuts[i]['img']; ih,iw=max(2,int(im.shape[0]*S)),max(2,int(im.shape[1]*S))
    if xx+iw+4>AW: xx=0; yy+=rowh+4; rowh=0
    place[i]=(xx,yy,iw,ih); xx+=iw+4; rowh=max(rowh,ih)
AH=1<<int(np.ceil(np.log2(yy+rowh))); atlas=np.zeros((AH,AW,4),np.uint8); meta=[]
for i,c in enumerate(cuts):
    x,y,iw,ih=place[i]; atlas[y:y+ih,x:x+iw]=cv2.resize(c['img'],(iw,ih),interpolation=cv2.INTER_AREA)
    meta.append(dict(u=round(c['u'],5),v=round(c['v'],5),w=round(c['w'],5),h=round(c['h'],5),ax=[x,y,iw,ih]))
Image.fromarray(atlas).save('../buildings.webp','WEBP',quality=92,method=4)
json.dump(dict(aw=AW,ah=AH,items=meta),open('../buildings.json','w'))
print(AW,AH,os.path.getsize('../buildings.webp'))
