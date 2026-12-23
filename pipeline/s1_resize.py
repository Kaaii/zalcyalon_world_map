import cv2, numpy as np, os
os.environ['OPENCV_IO_MAX_IMAGE_PIXELS']=str(2**40)
N=4096
def ld(p, flags=cv2.IMREAD_UNCHANGED):
    im=cv2.imread(p, flags); print(p, im.shape, im.dtype); return im
plain=ld('source/World_Map.png', cv2.IMREAD_COLOR)
cv2.imwrite('plain_4096.png', cv2.resize(plain,(N,N),interpolation=cv2.INTER_AREA)); del plain
comp=ld('source/World_Map_and_borders.png')
print('alpha min', comp[...,3].min())
cv2.imwrite('comp_4096.png', cv2.resize(comp[...,:3],(N,N),interpolation=cv2.INTER_AREA)); del comp
grey=ld('source/Borders_and_Symbols.jpg', cv2.IMREAD_COLOR)
cv2.imwrite('grey_4096.png', cv2.resize(grey,(N,N),interpolation=cv2.INTER_AREA))
print('grey corner', grey[100:200,100:200].reshape(-1,3).mean(0))
