import cv2, numpy as np, json
from kingdoms import K,S
ov=cv2.imread('overlay_4096.png',cv2.IMREAD_UNCHANGED)
F=ov[...,:3].astype(np.int32); A=ov[...,3]
dark=((F.max(2)<80)&(A>200)).astype(np.uint8)
res={}
tiles=[]
for name,lab,sh in K:
    cx,cy=int(sh[0]*S),int(sh[1]*S); r=90
    x0,y0=max(cx-r,0),max(cy-r,0); win=dark[y0:cy+r,x0:cx+r]
    n,lbl,st,cen=cv2.connectedComponentsWithStats(win,8)
    best=None
    for i in range(1,n):
        x,y,w,h,a=st[i]
        if 40<w<150 and 50<h<160 and a>150:
            d=np.hypot(x+w/2-(cx-x0),y+h/2-(cy-y0))
            sc=w*h-d*20
            if best is None or sc>best[0]: best=(sc,x,y,w,h)
    if best is None:
        print('MISS',name); bb=(cx-45,cy-55,90,110)
    else:
        _,x,y,w,h=best; bb=(x0+x,y0+y,w,h)
    res[name]=dict(shield=[int(v) for v in bb])
    x,y,w,h=bb; p=6
    crop=ov[y-p:y+h+p,x-p:x+w+p]
    t=np.zeros((180,160,4),np.uint8); t[...,:3]=60; t[...,3]=255
    cc=cv2.resize(crop,(min(150,crop.shape[1]),min(170,crop.shape[0])))
    a=cc[...,3:4]/255.0; t[:cc.shape[0],:cc.shape[1],:3]=(cc[...,:3]*a+60*(1-a)).astype(np.uint8)
    cv2.putText(t,name[:10],(2,176),cv2.FONT_HERSHEY_SIMPLEX,0.4,(255,255,255,255),1)
    tiles.append(t)
    print(name,bb)
rows=[np.hstack(tiles[i:i+9]+[np.zeros((180,160,4),np.uint8)]*(9-len(tiles[i:i+9]))) for i in range(0,len(tiles),9)]
cv2.imwrite('shields_sheet.png',np.vstack(rows)[...,:3])
json.dump(res,open('shields.json','w'))
