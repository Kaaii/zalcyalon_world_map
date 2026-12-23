import cv2, numpy as np
def town_mask(p,diff,x,y,w,h,N=4096,thr=24,er=0.58):
    pd=6; x0,y0,x1,y1=x-pd,y-pd,x+w+pd,y+h+pd
    c=p[y0:y1,x0:x1].astype(np.float32); B,G,R=c[...,0],c[...,1],c[...,2]
    blue=(B>R+35)&(B>G+15)
    d=diff[y0:y1,x0:x1]
    yy,xx=np.mgrid[0:y1-y0,0:x1-x0]; ell=((xx-(x1-x0)/2)/(w*er))**2+((yy-(y1-y0)/2)/(h*er))**2<1
    m=((d>thr)&~blue&ell).astype(np.uint8)
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
    n,l,st,cen=cv2.connectedComponentsWithStats(m,8)
    if n<2: return None
    cx,cy=(x1-x0)/2,(y1-y0)/2
    best=min(range(1,n),key=lambda i:np.hypot(cen[i][0]-cx,cen[i][1]-cy)-0.03*st[i][4])
    keep=[best]+[i for i in range(1,n) if i!=best and st[i][4]>8 and np.hypot(cen[i][0]-cen[best][0],cen[i][1]-cen[best][1])<max(w,h)*0.45]
    m=np.isin(l,keep).astype(np.uint8)*255
    m=cv2.morphologyEx(m,cv2.MORPH_CLOSE,np.ones((3,3),np.uint8))
    # fill only small enclosed holes
    inv=cv2.bitwise_not(m); n2,l2,st2,_=cv2.connectedComponentsWithStats(inv,4)
    for j in range(1,n2):
        if st2[j][4]<60 and st2[j][0]>0 and st2[j][1]>0 and st2[j][0]+st2[j][2]<m.shape[1] and st2[j][1]+st2[j][3]<m.shape[0]: m[l2==j]=255
    m[blue]=0
    if (m>0).sum()<20: return None
    return x0,y0,cv2.dilate(m,np.ones((2,2),np.uint8))

def town_seg(p,diff,segment,k,b):
    r=segment(k,*b)
    if r is not None:
        x0,y0,mk=r; c=p[y0:y0+mk.shape[0],x0:x0+mk.shape[1]].astype(np.float32)
        blue=(c[...,0]>c[...,2]+35)&(c[...,0]>c[...,1]+15); mk=mk.copy(); mk[blue]=0
        n,l,st,cen=cv2.connectedComponentsWithStats(mk,8)
        if n>1:
            ba=max(st[i][4] for i in range(1,n)); mk=np.isin(l,[i for i in range(1,n) if st[i][4]>0.2*ba]).astype(np.uint8)*255
        if (mk>0).sum()>=25: return x0,y0,mk
    return town_mask(p,diff,*b,thr=40,er=0.42)
