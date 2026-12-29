import numpy as np
from PIL import Image,ImageDraw,ImageFilter
src=Image.open('/root/.claude/uploads/cfd1a418-2cd4-5af9-89df-72c17e5fd650/76d98927-image.png').convert('RGB');A=np.asarray(src).astype(float)
h,w=A.shape[:2]
# smooth sand fitted from clean floor near the gap
ex=Image.new('L',(w,h),0);d=ImageDraw.Draw(ex)
d.rectangle((0,0,1010,h),fill=255);d.polygon([(860,500),(1230,500),(1240,960),(860,980)],fill=255);d.polygon([(1100,140),(1760,140),(1790,850),(1190,850),(1190,500),(1100,500)],fill=255)
ok=np.asarray(ex)==0;yy,xx=np.mgrid[0:h,0:w];X=(xx-1400)/500;Y=(yy-500)/500
T=np.stack([X**i*Y**j for i in range(4) for j in range(4-i)],-1);s=ok&(xx%5==0)&(yy%5==0)
fit=np.stack([T@np.linalg.lstsq(T[s],A[s][:,c],rcond=None)[0] for c in range(3)],-1)
ref=A[20:120,1100:1800];hp=ref-np.asarray(Image.fromarray(ref.astype('uint8')).filter(ImageFilter.GaussianBlur(6))).astype(float)
fit+=np.tile(hp,(h//100+1,w//700+1,1))[:h,:w]
m=Image.new('L',(w,h),0);d=ImageDraw.Draw(m)
d.polygon([(1128,140),(1740,140),(1765,850),(1420,880),(1300,800),(1262,722),(1216,700),(1216,556),(1204,545),(1128,520)],fill=255)
soft=np.asarray(m.filter(ImageFilter.GaussianBlur(26))).astype(float)/255
hard=np.asarray(m.filter(ImageFilter.GaussianBlur(1.2))).astype(float)/255
near=np.clip((1262-xx)/40,0,1)*np.clip((725-yy)/40,0,1)*(yy>470)      # crisp beside the small robot, feathered elsewhere
obj=Image.new('L',(w,h),0);ImageDraw.Draw(obj).polygon([(1116,150),(1712,150),(1720,812),(1590,806),(1450,766),(1300,744),(1255,732),(1214,708),(1216,552),(1200,532),(1116,500)],fill=255)
core=np.asarray(obj.filter(ImageFilter.GaussianBlur(5))).astype(float)/255
k=np.maximum(core,soft*(1-near)+hard*near);k=(k*np.where(yy>543,np.clip((xx-1213)/np.clip((yy-715)/1.5,1,40),0,1),1))[...,None]

base=fit[...]  # blend the leftover difference inwards from real floor around the gap
D=A-fit;kn=((k[...,0]<.02)&(np.abs(D).max(-1)<30)&(np.ptp(D,-1)<14)).astype(float)
kn[:,:1000]=0
kn=(np.asarray(Image.fromarray((kn*255).astype('uint8')).filter(ImageFilter.MinFilter(5)))>250).astype(float)
from scipy.ndimage import gaussian_filter
def bl(z,sg):return gaussian_filter(z,sg,truncate=3)
est=np.zeros_like(D)
for sg in(120,60,30,15,8,4):
    W_=bl(kn,sg)[...,None];n=np.stack([bl(D[...,c]*kn,sg) for c in range(3)],-1)/np.maximum(W_,1e-4);u=np.clip(W_*3,0,1);est=est*(1-u)+n*u
fit=fit+est
bg=A*(1-k)+fit*k
Image.fromarray(np.clip(bg,0,255).astype('uint8')).save('bg.png')
R=Image.open('out3/rhino-group.png').convert('RGBA');a=np.asarray(R)[...,3];ys,xs=np.where((a>200)&(np.asarray(R)[...,:3].max(-1)>25))
x0,x1,y0,y1=xs.min(),xs.max(),ys.min(),ys.max();sc=525/(x1-x0);
q=np.asarray(R).astype(float)/255;pm=np.dstack([q[...,:3]*q[...,3:],q[...,3]])
sz=(round(R.width*sc),round(R.height*sc));rs=lambda c:np.asarray(Image.fromarray(c.astype('float32')).resize(sz,Image.LANCZOS))
ob=((q[...,3]>.985)).astype(float);q=np.clip(np.stack([rs(pm[...,c]) for c in range(4)]+[rs(ob)],-1),0,1)
P=np.zeros((h,w,5));ox=round(1230-x0*sc);oy=round(716-y1*sc);sx,sy=max(0,-ox),max(0,-oy);tx,ty=max(0,ox),max(0,oy)
H=min(h-ty,q.shape[0]-sy);W=min(w-tx,q.shape[1]-sx);P[ty:ty+H,tx:tx+W]=q[sy:sy+H,sx:sx+W]
near_obj=np.asarray(Image.fromarray((P[...,4]*255).astype('uint8')).filter(ImageFilter.MaxFilter(3))).astype(float)/255
r=np.hypot((xx-1500)/285,(yy-665)/165);t=np.clip((1-r)/.75,0,1);win=t*t*(3-2*t)*.95
g=np.maximum(near_obj,win);al=(P[...,3]*g)[...,None];col=P[...,:3]*g[...,None]*255
tint=np.maximum(al*255*np.array([.2,.13,.08])-col,0)*(1-P[...,4:])
Image.fromarray(np.clip(bg*(1-al)+col+tint,0,255).astype('uint8')).save('out3/group-scene.png')
