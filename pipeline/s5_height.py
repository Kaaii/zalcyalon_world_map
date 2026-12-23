import cv2, numpy as np, json
from scipy import ndimage as ndi
from kingdoms import K,S
M=2048
p=cv2.resize(cv2.imread('plain_clean.png'),(M,M),interpolation=cv2.INTER_AREA).astype(np.float32)
B,G,R=p[...,0],p[...,1],p[...,2]
mx=p.max(2); mn=p.min(2); sat=(mx-mn)/np.maximum(mx,1); lum=0.3*R+0.59*G+0.11*B
water=((B>R+35)&(B>G+18)).astype(np.uint8)
# remove thin rivers: open, keep big water bodies, then close tiny holes
wo=cv2.morphologyEx(water,cv2.MORPH_OPEN,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(7,7)))
wo=cv2.morphologyEx(wo,cv2.MORPH_CLOSE,cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(5,5)))
n,l,st,_=cv2.connectedComponentsWithStats(wo,4)
for i in range(1,n):
    if st[i][4]<120: wo[l==i]=0
land=(1-wo).astype(np.uint8)
n,l,st,_=cv2.connectedComponentsWithStats(land,4)
for i in range(1,n):
    if st[i][4]<6: land[l==i]=0; wo[l==i]=1
river=(water&land).astype(np.float32)   # thin water on land
rng=np.random.default_rng(7)
def vnoise(cells,seed):
    r=np.random.default_rng(seed).random((cells,cells)).astype(np.float32)
    return cv2.resize(r,(M,M),interpolation=cv2.INTER_CUBIC)
def fbm(base,oct,seed):
    t=np.zeros((M,M),np.float32); a=1; s=0
    for o in range(oct):
        t+=a*vnoise(base*2**o,seed+o); s+=a; a*=0.5
    return t/s
# classes
snow=((lum>215)&(sat<0.12)&(land>0)).astype(np.float32)
sand=((R>150)&(G>140)&(B<R-12)&(sat<0.35)&(sat>0.08)&(land>0)).astype(np.float32)
grass=((G>R+8)&(G>B+8)&(land>0)).astype(np.float32)
mint=((G>150)&(abs(R-B)<18)&(G>R+12)&(sat<0.2)&(land>0)).astype(np.float32)  # Freitho pale green flats
greenh=(G>R+6)&(G>B+6)
darkp=((lum<105)&(sat<0.5)&~greenh&(land>0)&(B<R+30)).astype(np.float32)
# local contrast (mountain icon hatching)
lg=cv2.GaussianBlur(lum,(0,0),1.5); var=cv2.GaussianBlur((lum-lg)**2,(0,0),3)
hatch=np.clip(np.sqrt(var)/30,0,1)*(land>0)*(sat<0.3)
m_raw=np.clip(darkp*1.0+hatch*0.25,0,1)
dens=cv2.GaussianBlur(m_raw,(0,0),11)
mount=np.clip((dens-0.06)/0.22,0,1); mount=mount*mount*(3-2*mount)
mount_fine=cv2.GaussianBlur(m_raw,(0,0),3.0)
# terrain heights (units: 1.0 = tallest peaks)
dl=ndi.distance_transform_edt(land)            # inland distance (px @2048)
dw=ndi.distance_transform_edt(1-land)          # offshore distance
snowf=cv2.GaussianBlur(snow,(0,0),10); sandf=cv2.GaussianBlur(sand,(0,0),6)
grassf=cv2.GaussianBlur(grass,(0,0),4); mintf=cv2.GaussianBlur(mint,(0,0),8)
n1=fbm(12,6,1); n2=fbm(48,4,20); ridge=1-np.abs(fbm(20,5,40)*2-1)
base=0.015+0.10*(1-np.exp(-dl/40.0))
h_land=base*(1-0.7*mintf)
h_land+=0.05*(n1-0.5)*(1-mintf)
h_land+=0.012*np.sin(n2*30)*sandf                              # dunes
h_land+=0.02*(n2-0.4)*grassf
h_land+=0.16*snowf*(1-mintf)
mt=mount*(0.38+0.5*ridge*(0.6+0.4*n1))+0.10*mount_fine*ridge
mt=cv2.GaussianBlur(mt,(0,0),2.2)
h_land+=mt
h_land-=0.03*cv2.GaussianBlur(river,(0,0),1.5)
h_land=np.maximum(h_land,0.012)
# sea depth from painted blue (shallows light, deep mid, trench dark)
blue_b=cv2.GaussianBlur(B,(0,0),6)
d_col=np.interp(blue_b,[60,110,150,200,230],[1.0,0.75,0.42,0.12,0.06]).astype(np.float32)
d_dist=0.06+0.14*(1-np.exp(-dw/20.0))
depth=np.maximum(d_col*0.85,d_dist)*(0.92+0.16*n1)
h_sea=-depth*0.5
# blend across coastline smoothly
landf=cv2.GaussianBlur(land.astype(np.float32),(0,0),1.2)
h=np.where(land>0,h_land,h_sea).astype(np.float32)
h=cv2.GaussianBlur(h,(0,0),1.0)
h=np.where(land>0,np.maximum(h,0.008),np.minimum(h,-0.01))
print('h range',h.min(),h.max(), 'land frac',land.mean())
# encode 1024, 16-bit in R,G  : v = (h+0.6)/1.8
H=cv2.resize(h,(1024,1024),interpolation=cv2.INTER_AREA)
v=np.clip((H+0.6)/1.8,0,1)*65535; v=v.astype(np.uint16)
enc=np.dstack([np.zeros_like(v,np.uint8),(v&255).astype(np.uint8),(v>>8).astype(np.uint8)])  # BGR -> R=hi,G=lo
cv2.imwrite('out_height.png',enc)
np.save('h1024.npy',H)
# class map for stats @1024
cls=np.zeros((M,M),np.uint8)   # 0 sea
cls[land>0]=1                   # plains/other
cls[(grass>0)]=2; cls[(sand>0)]=3; cls[(snow>0)]=5; cls[(mint>0)]=6
cls[(mount>0.5)&(land>0)]=4
np.save('cls2048.npy',cls)
vis=cv2.applyColorMap((np.clip((h+0.5)/1.5,0,1)*255).astype(np.uint8),cv2.COLORMAP_JET)
cv2.imwrite('prev_height.jpg',cv2.resize(vis,(1024,1024)))
