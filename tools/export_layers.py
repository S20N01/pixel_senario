import numpy as np, json, os
from PIL import Image
from scipy import ndimage as ndi
lab=np.load('labels.npy')
base=Image.open('scene_clean.png').convert('RGBA')
patch=Image.open('/home/claude/scene/boatpatch.png').convert('RGBA')
base.alpha_composite(patch,(1225,465))
B=np.array(base)[...,:3]
H,W=lab.shape
A=np.array(Image.open('scene_clean.png').convert('RGB')).astype(float)
lum=.3*A[...,0]+.59*A[...,1]+.11*A[...,2]
D=18; P=26
os.makedirs('out',exist_ok=True)
names=['sky','mountains','island','sea','midland','cottage','foreground']
meta=[]
yy,xx=np.mgrid[0:H,0:W]
def smooth(x,a,b):
    t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def blur(m,r):
    import cv2
    return cv2.GaussianBlur(m.astype('float32'),(0,0),r)
# ---- masks (full size) ----
masks={}
# wind: foreground
fg=lab==6
w6=np.zeros((H,W),np.float32)
canopy=fg&(yy<345)
w6[canopy]=(smooth(xx,10,90)*(1-0.45*yy/345))[canopy]
w6[fg&(yy>=345)&(xx<170)]=0.55*(1-smooth(yy,345,640))[fg&(yy>=345)&(xx<170)]
w6[fg&(yy>=690)&(xx<700)]=0.5
w6[fg&(xx>1300)]=0.9
masks[6]=np.clip(blur(w6,2.0),0,1)
# midland pines (the lighthouse itself must stay rigid)
from PIL import ImageDraw
_lh=Image.new('L',(W,H),0)
ImageDraw.Draw(_lh).polygon([(686,127),(690,127),(692,165),(727,205),(731,215),(731,252),(747,258),(747,281),(739,300),(743,400),(752,430),(754,472),(628,472),(636,430),(640,300),(628,282),(628,258),(647,252),(648,215),(652,205),(684,165)],fill=255)
LHX=ndi.binary_dilation(np.array(_lh)>0,iterations=9)
m4=lab==4
w4=np.zeros((H,W),np.float32)
pine=m4&(yy<440)&(xx>330)&(xx<910)&(lum<135)
w4[pine]=(1-0.35*smooth(yy,300,440))[pine]
w4[m4&(yy>=400)&(yy<530)&(xx>455)&(xx<570)]=0.5
w4[m4&(yy>=430)&(yy<520)&(xx>560)&(xx<910)&(lum<110)]=0.3
w4[m4&(xx<330)&(yy<440)]=0.7
w4[LHX]=0
masks[4]=np.clip(blur(w4,1.6),0,1)
masks[4][LHX]=0
# island pines
m2=lab==2
w2=np.zeros((H,W),np.float32)
w2[m2&(xx>1420)&(yy>350)&(yy<480)&(lum<120)]=0.6
w2[m2&(yy<310)&(yy>260)&(lum<110)]=0.25
masks[2]=np.clip(blur(w2,1.6),0,1)
# water
wm=(lab==3).astype(np.float32)
Y,X=yy,xx
def ell(cx,cy,rx,ry,soft=0.3):
    r=np.sqrt(((X-cx)/rx)**2+((Y-cy)/ry)**2)
    return 1-smooth(r,1-soft,1)
hole=np.zeros((H,W),np.float32)
for h in [(1350,585,175,150),(1068,637,80,40),(1050,563,65,25),(1490,778,95,40),(1225,880,70,35),(1655,690,40,30),(1115,560,40,14)]:
    hole=np.maximum(hole,ell(*h))
wm=np.clip(blur(wm,3)-hole,0,1)
wm*=smooth(yy,356,392)
masks[3]=wm
# clouds
cm=(lab==0).astype(np.float32)*(1-smooth(yy,150,260))
masks[0]=blur(cm,3)

def export(i):
    R=lab==i
    if not R.any(): return
    dist,(iy,ix)=ndi.distance_transform_edt(~R,return_indices=True)
    band=(lab>i)&(dist<=D)
    alpha=(R|band)
    rgb=B[iy,ix]
    rgba=np.dstack([rgb,(alpha*255).astype(np.uint8)])
    rgba=np.pad(rgba,((P,P),(P,P),(0,0)),mode='edge')
    ys,xs=np.where(rgba[...,3]>0)
    y0,y1,x0,x1=max(ys.min()-2,0),min(ys.max()+3,rgba.shape[0]),max(xs.min()-2,0),min(xs.max()+3,rgba.shape[1])
    crop=rgba[y0:y1,x0:x1]
    Image.fromarray(crop,'RGBA').save(f'out/layer{i}.png',optimize=True)
    m={'i':i,'name':names[i],'x':int(x0-P),'y':int(y0-P),'w':int(x1-x0),'h':int(y1-y0)}
    if i in masks:
        mm=np.pad((masks[i]*255).astype(np.uint8),((P,P),(P,P)),mode='edge')[y0:y1,x0:x1]
        Image.fromarray(mm,'L').save(f'out/mask{i}.png',optimize=True); m['mask']=f'mask{i}.png'
    meta.append(m)
for i in range(7): export(i)
json.dump(meta,open('out/layers.json','w'))
for m in meta: print(m, os.path.getsize(f"out/layer{m['i']}.png")//1024,'KB')
