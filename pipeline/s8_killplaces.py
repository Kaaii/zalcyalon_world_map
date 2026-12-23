import cv2, numpy as np, json
from PIL import Image
L=cv2.imread('lines_4096.png',cv2.IMREAD_UNCHANGED)
K=np.load('placekill.npy'); f=4096/8000
Fl=L[...,:3].astype(np.float32); mx=Fl.max(2); mn=Fl.min(2); sat=(mx-mn)/np.maximum(mx,1)
keep=(sat>0.6)&(mx>150)
for x,y,w,h in K:
    x0,y0,x1,y1=int(x*f)-3,int(y*f)-3,int((x+w)*f)+4,int((y+h)*f)+4
    sub=L[y0:y1,x0:x1]; kp=keep[y0:y1,x0:x1]
    m=((~kp)&(sub[...,3]>0)).astype(np.uint8)*255
    sub[...,3][m>0]=0
    m=cv2.dilate(m,np.ones((3,3),np.uint8))
    X0,Y0=max(x0-10,0),max(y0-10,0); big=L[Y0:y1+10,X0:x1+10]
    mm=np.zeros(big.shape[:2],np.uint8); mm[y0-Y0:y0-Y0+m.shape[0],x0-X0:x0-X0+m.shape[1]]=m
    pm=(big[...,:3].astype(np.float32)*(big[...,3:4]/255.)).astype(np.uint8)
    rgb=cv2.inpaint(pm,mm,5,cv2.INPAINT_TELEA).astype(np.float32)
    al=cv2.inpaint(big[...,3].copy(),mm,5,cv2.INPAINT_TELEA).astype(np.float32)
    sel=mm>0
    big[...,:3][sel]=np.clip(rgb/np.maximum(al[...,None]/255.,1e-3),0,255)[sel].astype(np.uint8); big[...,3][sel]=al[sel].astype(np.uint8)
cv2.imwrite('lines2_4096.png',L)
a=cv2.cvtColor(L,cv2.COLOR_BGRA2RGBA); a[a[...,3]<4]=0
Image.fromarray(a).save('../borders.webp','WEBP',quality=82,method=4)
p=cv2.imread('plain_clean.png'); al=L[...,3:4]/255.
pv=(p*(1-al)+L[...,:3]*al).astype(np.uint8)
cv2.imwrite('prev_places.jpg',pv[1950:2750,1600:3100])
P=json.load(open('places_raw.json'))
json.dump([{**q,'x':float(q['x']),'y':float(q['y'])} for q in P],open('../places.json','w'))
