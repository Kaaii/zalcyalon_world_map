import cv2, numpy as np, json
P=json.load(open('icon_pick.json'))
extra_pick=[2,7,11,13,16,22,30,36,37,39,41,46,49,59]
boxes=P['sel']+[P['extra'][i] for i in extra_pick]
p=cv2.imread('plain_clean.png'); N=4096
res=[]; tiles=[]
for k,(x,y,w,h) in enumerate(boxes):
    pd=22; x0,y0,x1,y1=max(x-pd,0),max(y-pd,0),min(x+w+pd,N),min(y+h+pd,N)
    crop=p[y0:y1,x0:x1].copy()
    mask=np.zeros(crop.shape[:2],np.uint8)
    rect=(max(x-x0-3,1),max(y-y0-3,1),min(w+6,crop.shape[1]-2-(x-x0-3)),min(h+6,crop.shape[0]-2-(y-y0-3)))
    bgd=np.zeros((1,65),np.float64); fgd=np.zeros((1,65),np.float64)
    cv2.grabCut(crop,mask,rect,bgd,fgd,6,cv2.GC_INIT_WITH_RECT)
    # second pass: anything inside the box coloured like the surrounding ground is background
    ring=np.ones(crop.shape[:2],bool); ring[rect[1]:rect[1]+rect[3],rect[0]:rect[0]+rect[2]]=False
    rp=crop[ring].reshape(-1,3).astype(np.float32)
    K=min(8,len(rp))
    _,lab_,cent=cv2.kmeans(rp,K,None,(cv2.TERM_CRITERIA_EPS+cv2.TERM_CRITERIA_MAX_ITER,20,1.0),2,cv2.KMEANS_PP_CENTERS)
    if k in (18,22,28,33,35):
        cent=np.vstack([cent,np.array([[150,207,217],[140,190,200],[135,200,210],[160,215,225]],np.float32)])
    cf=crop.reshape(-1,1,3).astype(np.float32)
    dmin=np.sqrt(((cf-cent[None])**2).sum(2)).min(1).reshape(crop.shape[:2])
    lum_=crop.astype(np.float32)@np.array([.11,.59,.3],np.float32)
    bgl=(dmin<(22 if k in (18,22,28,33,35) else 16))&(lum_>70)
    m2=mask.copy(); m2[bgl&((mask==1)|(mask==3))]=cv2.GC_PR_BGD
    m2[bgl&(cv2.erode(bgl.astype(np.uint8),np.ones((5,5),np.uint8))>0)]=cv2.GC_BGD
    if ((m2==1)|(m2==3)).sum()>40:
        cv2.grabCut(crop,m2,None,bgd,fgd,4,cv2.GC_INIT_WITH_MASK); mask=m2
    fg=np.where((mask==1)|(mask==3),255,0).astype(np.uint8)
    fg=cv2.morphologyEx(fg,cv2.MORPH_OPEN,np.ones((3,3),np.uint8))
    n,l,st,cen=cv2.connectedComponentsWithStats(fg,8)
    if n>1:
        bigi=max(range(1,n),key=lambda i:st[i][4]); ba=st[bigi][4]
        keep=[i for i in range(1,n) if st[i][4]>0.15*ba]
        fg=np.isin(l,keep).astype(np.uint8)*255
    ff=fg.copy(); hh,ww=ff.shape; m2=np.zeros((hh+2,ww+2),np.uint8); cv2.floodFill(ff,m2,(0,0),128)
    fg=np.where(ff==128,0,255).astype(np.uint8)
    res.append(dict(box=[x0,y0,x1,y1],mask=fg))
    al=fg[...,None]/255.
    t=(crop*al+np.array([60,20,60])*(1-al)).astype(np.uint8)
    T=110; s=min((T-14)/t.shape[0],T/t.shape[1]); t=cv2.resize(t,(int(t.shape[1]*s),int(t.shape[0]*s)))
    tile=np.full((T,T,3),30,np.uint8); tile[14:14+t.shape[0],:t.shape[1]]=t
    cv2.putText(tile,str(k),(2,11),cv2.FONT_HERSHEY_SIMPLEX,0.4,(0,255,255),1); tiles.append(tile)
np.save('bmasks.npy',np.array(res,dtype=object),allow_pickle=True)
tiles+=[np.zeros((110,110,3),np.uint8)]*((-len(tiles))%12)
cv2.imwrite('bmask_sheet.png',np.vstack([np.hstack(tiles[r:r+12]) for r in range(0,len(tiles),12)]))
