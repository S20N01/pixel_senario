import cv2, numpy as np, json
from PIL import Image
from scipy import ndimage as ndi
src=cv2.imread('scene.png')
rgb=cv2.cvtColor(src,cv2.COLOR_BGR2RGB).astype(float)
lum=.3*rgb[...,0]+.59*rgb[...,1]+.11*rgb[...,2]
H,W=lum.shape
mask=np.zeros((H,W),bool)
boxes=[(1032,113,44,25),(1099,132,34,22),(1063,160,39,23),(953,169,39,23),(972,191,34,18),(925,203,50,29),(1028,217,34,22)]
birdM=[]
for (x,y,w,h) in boxes:
    ys0,ys1,xs0,xs1=max(y-12,0),y+h+12,max(x-12,0),x+w+12
    med=ndi.median_filter(lum[ys0:ys1,xs0:xs1],size=25)[y-ys0:y-ys0+h,x-xs0:x-xs0+w]
    m=(med-lum[y:y+h,x:x+w])>6
    m=ndi.binary_dilation(m,iterations=3)
    full=np.zeros((H,W),bool); full[y:y+h,x:x+w]=m
    birdM.append(full); mask|=full
fx,fy,fw,fh=690,128,58,34
fm=np.zeros((H,W),bool)
m=lum[fy:fy+fh,fx:fx+fw]<176

m=ndi.binary_closing(m,iterations=2); m=ndi.binary_fill_holes(m)
lab,n=ndi.label(m)
if n>1:
    sz=ndi.sum(m,lab,range(1,n+1)); m=lab==(1+int(np.argmax(sz)))
m=ndi.binary_dilation(m,iterations=1)

fm[fy:fy+fh,fx:fx+fw]=m
fd=ndi.binary_dilation(fm,iterations=3); fd[:,:690]=False
inp=cv2.inpaint(src,(ndi.binary_dilation(mask,iterations=2)*255).astype('uint8'),6,cv2.INPAINT_TELEA)
plt=cv2.cvtColor(inp,cv2.COLOR_BGR2RGB).astype(float)
fillc=plt.copy()
for yy in range(fy-6,fy+fh+6):
    fillc[yy,690:fx+fw+8]=rgb[yy,fx+fw+10:fx+fw+22].mean(0)
al=cv2.GaussianBlur(fd.astype('float32'),(0,0),1.2)[...,None]
al[:,:690]=0
plt=plt*(1-al)+fillc*al
inp=cv2.cvtColor(np.clip(plt,0,255).astype('uint8'),cv2.COLOR_RGB2BGR)
cv2.imwrite('scene_clean.png',inp)
plate=cv2.cvtColor(inp,cv2.COLOR_BGR2RGB).astype(float)
plum=.3*plate[...,0]+.59*plate[...,1]+.11*plate[...,2]
meta=[]
for i,((x,y,w,h),bm) in enumerate(zip(boxes,birdM)):
    pad=3
    X0,Y0,X1,Y1=x-pad,y-pad,x+w+pad,y+h+pad
    o=rgb[Y0:Y1,X0:X1]; p=plate[Y0:Y1,X0:X1]
    ol=lum[Y0:Y1,X0:X1]; pl=plum[Y0:Y1,X0:X1]
    a=np.clip((pl-ol)/np.maximum(pl-50,1),0,1)*ndi.binary_dilation(bm[Y0:Y1,X0:X1],iterations=1)
    col=np.clip((o-(1-a[...,None])*p)/np.maximum(a[...,None],0.05),0,255)
    col[a<0.05]=(70,54,44)
    Image.fromarray(np.dstack([col,a*255]).astype('uint8'),'RGBA').save(f'bird{i}.png')
    meta.append([X0,Y0,X1-X0,Y1-Y0])
Y0f,Y1f=fy-2,fy+fh+2
a=np.clip(cv2.GaussianBlur(fm[Y0f:Y1f,fx:fx+fw].astype('float32'),(0,0),0.7),0,1)
o=rgb[Y0f:Y1f,fx:fx+fw]; p=plate[Y0f:Y1f,fx:fx+fw]
col=np.clip((o-(1-a[...,None])*p)/np.maximum(a[...,None],0.05),0,255)
col[a<0.05]=(90,76,68)
Image.fromarray(np.dstack([col,a*255]).astype('uint8'),'RGBA').save('flag.png')
json.dump({'birds':meta,'flag':[fx,Y0f,fw,Y1f-Y0f]},open('sprites.json','w'))
print(meta)
Image.fromarray(plate[100:260,900:1150].astype('uint8')).resize((750,480),Image.NEAREST).save('/tmp/plate_birds.png')
Image.fromarray(plate[110:190,660:780].astype('uint8')).resize((600,400),Image.NEAREST).save('/tmp/plate_flag.png')
