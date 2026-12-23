import cv2, numpy as np
p=cv2.imread('plain_4096.png').astype(np.float32)
c=cv2.imread('comp_4096.png').astype(np.float32)
g=cv2.imread('grey_4096.png').astype(np.float32)
# color-match plain to comp exposure
B2=np.empty_like(p)
coef=[(0.9048,1.15),(0.9133,0.49),(0.9152,0.37)]
for i,(a,b) in enumerate(coef): B2[...,i]=p[...,i]*a+b
B1=233.0
dB=B1-B2; dC=g-c
den=(dB*dB).sum(2); num=(dC*dB).sum(2)
a_tri=1-num/np.maximum(den,1)
# grey-only estimate
a_g=np.clip(np.abs(g-B1).max(2)/120.0,0,1)
w=np.clip((den-300)/1500,0,1)  # trust triangulation where backgrounds differ
alpha=np.clip(w*a_tri+(1-w)*a_g,0,1)
alpha[np.abs(g-B1).max(2)<6]=0   # grey says nothing there
# foreground color: from grey composite: F=(C1-(1-a)B1)/a
a3=np.maximum(alpha,0.04)[...,None]
F=np.clip((g-(1-a3)*B1)/a3,0,255)
out=np.dstack([F,alpha*255]).astype(np.uint8)
cv2.imwrite('overlay_4096.png',out)
# preview over plain
prev=(p*(1-alpha[...,None])+F*alpha[...,None]).astype(np.uint8)
cv2.imwrite('prev_overlay.jpg',cv2.resize(prev,(1400,1400),interpolation=cv2.INTER_AREA))
cv2.imwrite('prev_crop.jpg',prev[2300:3300,900:2000])
cv2.imwrite('prev_crop_comp.jpg',c[2300:3300,900:2000].astype(np.uint8))
cv2.imwrite('prev_snow.jpg',prev[3500:4096,500:1300])
