import bpy,math,sys
from mathutils import Vector
SAMPLES=int(sys.argv[1]);SCALE=int(sys.argv[2]);VIEWS=sys.argv[3].split(',')
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; col=S.collection
def mat(n,c,r=.5,m=0,e=0,bump=False):
    M=bpy.data.materials.new(n);M.use_nodes=True;t=M.node_tree;b=t.nodes.get('Principled BSDF')
    c=[(x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4) for x in (int(c[i:i+2],16)/255 for i in(1,3,5))]+[1]
    b.inputs['Base Color'].default_value=c;b.inputs['Roughness'].default_value=r;b.inputs['Metallic'].default_value=m
    if e:b.inputs['Emission Color'].default_value=c;b.inputs['Emission Strength'].default_value=e
    if bump:
        co=t.nodes.new('ShaderNodeTexCoord');w=t.nodes.new('ShaderNodeTexWave');w.inputs['Scale'].default_value=1.6;w.inputs['Distortion'].default_value=.4
        w.bands_direction='Y';n2=t.nodes.new('ShaderNodeTexNoise');n2.inputs['Scale'].default_value=3
        mx=t.nodes.new('ShaderNodeMix');mx.data_type='RGBA';mx.inputs[6].default_value=[x*.86 for x in c[:3]]+[1];mx.inputs[7].default_value=[min(1,x*1.08) for x in c[:3]]+[1]
        bp=t.nodes.new('ShaderNodeBump');bp.inputs['Strength'].default_value=.12;bp.inputs['Distance'].default_value=.05
        l=t.links;l.new(co.outputs['Object'],w.inputs[0]);l.new(co.outputs['Object'],n2.inputs[0]);l.new(n2.outputs[0],mx.inputs[0]);l.new(mx.outputs[2],b.inputs['Base Color']);l.new(w.outputs[1],bp.inputs['Height']);l.new(bp.outputs[0],b.inputs['Normal'])
    return M
CARD=mat('card','#C79A66',.85,bump=True);HORN=mat('horn','#EFE6D4',.7);WOOD=mat('popstick','#E3C08E',.7)
BLK=mat('black','#15171A',.4);PCB=mat('pcb','#1E2226',.55);MB=mat('mb','#14262A',.3);GOLD=mat('gold','#D9A93A',.3,1);BRASS=mat('brass','#C9A250',.25,1)
WHT=mat('white','#F2F2EE',.4);LED=mat('led','#FF4A3A',.4,e=5);OFF=mat('off','#5A2A2A',.5);STL=mat('steel','#B9BDC2',.3,1)
PET=mat('petrol','#0B6E7B',.45);YEL=mat('yellow','#F5B91E',.4);RED=mat('red','#C62A22',.4);ORG=mat('orange','#E88A1A',.4);BRN=mat('brown','#5B3520',.5);BLU=mat('servo','#1F55B8',.25);GRN=mat('green','#38E070',.4,e=4)
def fin(o,m,bev=0,seg=3):
    o.data.materials.append(m)
    if bev:
        b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=seg;b.limit_method='ANGLE'
    return o
def box(n,c,s,m,bev=.03,rot=(0,0,0)):
    x,y,z=[v/2 for v in s];me=bpy.data.meshes.new(n)
    me.from_pydata([(i*x,j*y,k*z) for i in(-1,1) for j in(-1,1) for k in(-1,1)],[],[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)])
    o=bpy.data.objects.new(n,me);col.objects.link(o);o.location=(c[0],c[1],c[2]+Z0);o.rotation_euler=rot;return fin(o,m,bev)
def cyl(n,c,r,h,m,rot=(0,0,0),r2=None,bev=.03,v=64):
    bpy.ops.mesh.primitive_cone_add(vertices=v,radius1=r,radius2=r if r2 is None else r2,depth=h,location=(c[0],c[1],c[2]+Z0),rotation=rot)
    o=bpy.context.object;o.name=n
    for p in o.data.polygons:p.use_smooth=len(p.vertices)<5
    return fin(o,m,bev)
def prism(n,pts,t,m,mw,bev=.03,holes=()):   # 2D outline extruded by t
    cu=bpy.data.curves.new(n,'CURVE');cu.dimensions='2D';cu.fill_mode='BOTH';cu.extrude=t/2
    for P in(pts,*holes):
        s=cu.splines.new('POLY');s.points.add(len(P)-1);s.use_cyclic_u=True
        for q,p in zip(s.points,P):q.co=(p[0],p[1],0,1)
    o=bpy.data.objects.new(n,cu);col.objects.link(o);bpy.context.view_layer.update()
    me=bpy.data.meshes.new_from_object(o);bpy.data.objects.remove(o);o=bpy.data.objects.new(n,me);col.objects.link(o)
    from mathutils import Matrix
    o.matrix_world=Matrix.Translation((0,0,Z0))@mw;return fin(o,m,bev,2)
def wire(n,ps,m,r=.055):
    cu=bpy.data.curves.new(n,'CURVE');cu.dimensions='3D';cu.bevel_depth=r;s=cu.splines.new('BEZIER');s.bezier_points.add(len(ps)-1)
    for b,p in zip(s.bezier_points,ps):b.co=(p[0],p[1],p[2]+Z0);b.handle_left_type=b.handle_right_type='AUTO'
    o=bpy.data.objects.new(n,cu);col.objects.link(o);cu.materials.append(m)
from mathutils import Matrix
def yz(x):  # maps outline (a,b)->(y=a,z=b), thickness along x
    return Matrix(((0,0,1,x),(1,0,0,0),(0,1,0,0),(0,0,0,1)))
Z0=0
def card(n,c,axis,scale,depth,dark):
    M=mat(n,c,.82);t=M.node_tree;L=t.links;N=t.nodes;b=N['Principled BSDF'];col0=list(b.inputs['Base Color'].default_value)
    co=N.new('ShaderNodeTexCoord');w=N.new('ShaderNodeTexWave');w.bands_direction=axis;w.inputs['Scale'].default_value=scale;w.inputs['Distortion'].default_value=.25;w.inputs['Detail Scale'].default_value=.6
    n1=N.new('ShaderNodeTexNoise');n1.inputs['Scale'].default_value=2.2;n1.inputs['Detail'].default_value=8
    f=N.new('ShaderNodeTexNoise');f.inputs['Scale'].default_value=28;f.inputs['Detail'].default_value=4
    def mix(fac,a,bb):
        m=N.new('ShaderNodeMix');m.data_type='RGBA';L.new(fac,m.inputs[0])
        for k,v in((6,a),(7,bb)):
            if isinstance(v,list):m.inputs[k].default_value=v
            else:L.new(v,m.inputs[k])
        return m.outputs[2]
    sh=lambda k:[x*k for x in col0[:3]]+[1]
    for q in(w,n1,f):L.new(co.outputs['Object'],q.inputs[0])
    a=mix(n1.outputs[0],sh(.82),sh(1.14));d=mix(w.outputs[1],sh(dark),a);L.new(d,b.inputs['Base Color'])
    ad=N.new('ShaderNodeMath');ad.operation='MULTIPLY_ADD';L.new(f.outputs[0],ad.inputs[0]);ad.inputs[1].default_value=.25;L.new(w.outputs[1],ad.inputs[2])
    bp=N.new('ShaderNodeBump');bp.inputs['Strength'].default_value=depth;bp.inputs['Distance'].default_value=.05;L.new(ad.outputs[0],bp.inputs['Height']);L.new(bp.outputs[0],b.inputs['Normal'])
    return M
KR='#AD8860'
SM=card('liner',KR,'Y',.62,.10,.95);SMX=card('linerX',KR,'X',.62,.12,.93);RIB=card('ribX',KR,'X',1.35,.5,.7);RIBY=card('ribY','#BA9A74','Y',1.0,.5,.66);EDGE=card('edge','#C4A684','DIAGONAL',2.6,.4,.68)
HRN=card('hornc','#AC8558','X',.8,.14,.9)
STRAP=card('strap','#83573F','Y',.3,.1,.9);TAPE=mat('tape','#CFA673',.38);INK=mat('ink','#1C2226',.6);RGL=mat('rgl','#FF3B30',.3,e=9)
DECK=mat('deck','#075A68',.28);MDF=mat('mdf','#7A4B2B',.7);TEAL=mat('teal','#7CC4CC',.4);PINK=mat('pinkled','#FFC24A',.3,e=2.2)
LR=mat('lr','#FF3B3B',.3,e=2.5);LG=mat('lg','#30E060',.3,e=2);LB=mat('lb','#3A78FF',.3,e=2.5)
def edged(o,axis,m2=EDGE):   # faces not facing local axis get the cut-edge look
    o.data.materials.append(m2)
    for p in o.data.polygons:
        if abs(p.normal[axis])<.7:p.material_index=1
    return o
circ=lambda x,z,r,n=32:[(x+r*math.cos(2*math.pi*i/n),z+r*math.sin(2*math.pi*i/n)) for i in range(n)]
def rrc(cx,cy,w,h,r,rot=0,n=6):
    P=[]
    for sx,sy,a0 in((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
        for k in range(n+1):
            a=math.radians(a0+90*k/n);x=sx*(w/2-r)+r*math.cos(a);y=sy*(h/2-r)+r*math.sin(a)
            P.append((cx+x*math.cos(rot)-y*math.sin(rot),cy+x*math.sin(rot)+y*math.cos(rot)))
    return P
XY=lambda z:Matrix.Translation((0,0,z))
# ---- petrol base plate, 168 mm, 8 mm grid
R=8.4;DZ=2.6
slots=[(s*6.6,0,.95,4.6,0) for s in(-1,1)]+[(5.45*math.cos(math.radians(a)),5.45*math.sin(math.radians(a)),1.25,2.4,math.radians(a+90)) for a in(52,128,232,308)]
def clear(x,y):
    r=math.hypot(x,y)
    if r>7.3 or r<1.6:return False
    for cx,cy,w,h,t in slots:
        dx,dy=x-cx,y-cy;u=dx*math.cos(t)+dy*math.sin(t);v=-dx*math.sin(t)+dy*math.cos(t)
        if abs(u)<w/2+.42 and abs(v)<h/2+.42:return False
    return True
H=[(i*.8,j*.8) for i in range(-9,10) for j in range(-9,10) if clear(i*.8,j*.8)]
holes=[circ(x,y,.24,16) for x,y in H]+[rrc(a,b,w,h,.12,t) for a,b,w,h,t in slots]+[circ(0,0,1.0,48)]
prism('plate',circ(0,0,R,128),.27,MDF,XY(DZ-.15),0,holes);prism('face',circ(0,0,R-.03,128),.03,DECK,XY(DZ),0,holes)
for x,y in H:prism('hr',circ(x,y,.3,16),.03,TEAL,XY(DZ+.004),0,[circ(x,y,.25,16)])
prism('cr',circ(0,0,1.12,48),.03,GOLD,XY(DZ+.004),0,[circ(0,0,1.02,48)])
for i in range(72):
    a=i*math.pi/36;L=.42 if i%6==0 else .2
    box('tick',((R-.12-L/2)*math.cos(a),(R-.12-L/2)*math.sin(a),DZ+.012),(L,.045,.02),TEAL,0,(0,0,a))
for a in(45,135,225,315):
    x,y=7.0*math.cos(math.radians(a)),7.0*math.sin(math.radians(a));cyl('stand',(x,y,1.5),.27,2.0,BRASS,v=6);cyl('foot',(x,y,.42),.46,.8,BLK,bev=.08)
# ---- rhino body, nose to -Y
W=10.4;T=.32;F=6.15;Y0,Y1=-4.3,7.3;FH=5.0;RH=2.55
pr=[(Y0,0),(Y0,FH),(-2.3,FH)]+[(-2.3+2.3*u,FH-(FH-RH)*(3*u*u-2*u**3)) for u in[i/28 for i in range(1,29)]]+[(Y1,RH),(Y1,0)]
for s in(-1,1):edged(prism('side',pr,T,SM,XY(F)@yz(s*(W/2-T/2)),.025),2)
box('floor',(0,(Y0+Y1)/2,F+T/2+.01),(W-2*T-.02,Y1-Y0-.04,T),SMX,0)
edged(box('back',(0,Y1-T/2-.01,F+RH/2),(W-2*T-.02,T,RH-.02),SMX,.02),1)
box('front',(0,Y0+T/2+.01,F+FH/2),(W-2*T-.02,T,FH-.02),SMX,.02)
edged(box('shoulder',(0,(Y0-2.3)/2,F+FH+T/2),(W,2.0,T),RIB,.03),2)
# legs
for s in(-1,1):
    for y in(-2.75,5.35):
        w=1.45;b=DZ+.03-F
        P=[(y-w,.9),(y-w,b+w)]+[(y+w*math.cos(math.radians(a)),b+w+w*math.sin(math.radians(a))) for a in range(190,360,10)]+[(y+w,b+w),(y+w,.9)]
        edged(prism('leg',P,.42,SM,XY(F)@yz(s*(W/2-T-.24)),.03),2)
# head
HW=7.4;hy0,hy1=-9.0,-4.3
hp=[(HW/2,hy1),(-HW/2,hy1)]+[(-HW/2+1.1+1.1*math.cos(math.radians(a)),hy0+1.1+1.1*math.sin(math.radians(a))) for a in range(180,271,9)]+[(HW/2-1.1+1.1*math.cos(math.radians(a)),hy0+1.1+1.1*math.sin(math.radians(a))) for a in range(270,361,9)]
o=prism('head',hp,3.9,SM,XY(F+2.85),.1)
for p in o.data.polygons:p.use_smooth=abs(p.normal[2])<.5
prism('headtop',hp,.05,RIB,XY(F+4.82),.02)
def cone(n,x,y,r,h,tilt):
    c=cyl(n,(0,0,0),r,h,HRN,r2=.13,bev=.015,v=72);z=F+4.85
    c.matrix_world=Matrix.Translation((x,y,z))@Matrix.Rotation(math.radians(-tilt),4,'X')@Matrix.Translation((0,0,h/2-.28))
cone('horn',0,-7.75,1.15,4.7,16);cone('horn2',0,-5.75,.72,2.2,14)
for s in(-1,1):
    e=[(-.8,0),(-.8,.75)]+[(.8*math.cos(math.radians(a)),.85+.8*math.sin(math.radians(a))) for a in range(180,-1,-10)]+[(.8,.75),(.8,0)]
    edged(prism('ear',e,.28,SMX,Matrix.Translation((s*2.75,-4.75,F+4.75))@Matrix.Rotation(math.radians(s*14),4,'Y')@Matrix.Rotation(math.radians(s*-14),4,'Z')@Matrix.Rotation(math.radians(80),4,'X'),.03),2)
    cyl('eye',(s*(HW/2+.01),-7.1,F+3.35),.27,.05,INK,(0,math.pi/2,0),bev=.015)
box('tape',(0,-6.55,F+4.87),(3.2,.6,.03),TAPE,0)
# collar strap with lights
sy=-3.45
box('strapT',(0,sy,F+FH+T+.07),(W+.3,.95,.14),STRAP,.04)
for s in(-1,1):
    box('strapS',(s*(W/2+.08),sy,F+FH/2+.1),(.14,.95,FH+.45),STRAP,.04)
    for z in(1.35,3.6):cyl('lamp',(s*(W/2+.17),sy,F+z),.25,.12,RGL,(0,math.pi/2,0),bev=.05)
for x in(-3,0,3):cyl('lamp',(x,sy,F+FH+T+.16),.25,.12,RGL,bev=.05)
# tape on the rear corners, arrows, tail
for s in(-1,1):
    box('tp',(s*(W/2+.015),Y1-.62,F+RH/2),(.03,1.3,RH-.02),TAPE,0);box('tp',(s*(W/2-.62),Y1+.015,F+RH/2),(1.3,.03,RH-.02),TAPE,0)
    for y in(3.2,4.25):
        A=[(-.17,-.7),(.17,-.7),(.17,.1),(.42,.1),(0,.72),(-.42,.1),(-.17,.1)]
        prism('arrow',[(y+a,b) for a,b in A],.02,INK,XY(F+1.3)@yz(s*(W/2+.008)),0)
edged(prism('tail',[(-.22,-1.5),(.22,-1.5),(.3,.35),(-.3,.35)],.2,SMX,Matrix.Translation((0,Y1+.33,F+2.0))@Matrix.Rotation(math.radians(76),4,'X'),.02),2)
# ---- the car's driver board on brass posts, micro:bit upright
Z0=F+T;B=2.7;yc=2.85;fy=yc-2.85
o=prism('board',rrc(0,yc,8.8,5.7,.35),.16,PCB,XY(B),.03)
box('batt',(0,yc+.2,1.05),(7.7,2.5,2.0),BLK,.12)
for x in(-4.0,4.0):
    for y in(yc-2.45,yc+2.45):
        cyl('post',(x,y,B/2-.04),.24,B-.08,BRASS,v=6);cyl('nut',(x,y,B+.2),.25,.24,BLK,v=6,bev=.04)
t=B+.08;cy=yc+1.05;ct=t+1.15
for y in(-.36,.36):box('conn',(0,cy+y,t+.575),(6.3,.34,1.15),BLK,.03)
for x in(-2.93,2.93):box('conn',(x,cy,t+.575),(.42,.8,1.15),BLK,.03)
box('conn',(0,cy,t+.12),(6.2,.8,.24),BLK)
cyl('buzz',(-2.35,yc-.35,t+.42),.62,.84,BLK,bev=.06);box('chip',(0,yc-.4,t+.07),(1.05,1.05,.14),BLK)
for x,y in((-.75,yc-1.35),(.35,yc-1.45),(1.5,yc-1.1)):box('ic',(x,y,t+.06),(.65,.34,.12),BLK)
box('sw',(2.5,yc-.2,t+.16),(.85,.42,.32),BLK);box('sw',(2.6,yc-.2,t+.4),(.17,.17,.22),WHT)
for s in(-1,1):
    for j in(0,1):box('jst',(s*3.85,yc-.75+.95*j,t+.33),(.75,.8,.66),WHT,.05)
    for j,m in enumerate((YEL,RED,BLK)):
        for i in range(4):
            x=s*2.85+(i-1.5)*.254;y=fy+1.15-.26*j;box('h',(x,y,t+.12),(.25,.25,.24),m,.015);box('p',(x,y,t+.45),(.065,.065,.7),GOLD,0)
for x,m in((-1.2,LR),(-.4,LG),(.4,LB),(1.2,PINK)):box('rgb',(x,fy+.4,t+.1),(.5,.4,.2),m,.04)
mbz=t+.25;f=cy-.09;hz=ct-mbz+.03;hx=[-2.2,-1.1,0,1.1,2.2]
XZ=Matrix(((1,0,0,0),(0,0,-1,cy),(0,1,0,mbz),(0,0,0,1)))
prism('microbit',rrc(0,2.1,5.16,4.2,.32),.16,MB,XZ,.02,[circ(x,hz,.2) for x in hx])
for x in hx:prism('ring',circ(x,hz,.31),.175,GOLD,XZ,0,[circ(x,hz,.2)])
heart=["01010","11111","11111","01110","00100"]
for r in range(5):
    for c in range(5):box('l',((c-2)*.38,f,mbz+3.4-r*.38),(.15,.05,.21),LED if heart[r][c]=='1' else OFF,.01)
for s in(-1,1):box('btn',(s*1.95,f-.07,mbz+2.65),(.6,.18,.6),BLK,.04);cyl('btn',(s*1.95,f-.2,mbz+2.65),.19,.12,INK,(math.pi/2,0,0))
# collar lead: signal, power, ground, tucked under the shoulder
for j,m in enumerate((YEL,RED,INK)):
    x=2.85+.381;y=fy+1.15-.26*j
    if j==0:box('plug',(x,fy+.89,t+.62),(.26,.8,.8),BLK,.03)
    wire('lead',[(x,y,t+1.0),(x+.1,y-.35,t+1.5),(3.9+.02*j,-1.2-.13*j,t+1.0),(4.4,-2.6-.13*j,t+.9),(4.75,-3.2-.13*j,t+.7)],m,.05)
# ---- stage
import re
for o in list(bpy.data.objects):
    if re.match(r'(plate|face|hr|cr|tick|stand|foot)(\.\d+)?$',o.name):bpy.data.objects.remove(o)
GROUP=VIEWS==['group']
Z0=0
cu=[(-120,0),(60,0)]+[(60+40*math.sin(a),40-40*math.cos(a)) for a in[math.radians(i*6) for i in range(1,16)]]+[(100,140)]
me=bpy.data.meshes.new('stage');me.from_pydata([(x,y,z+2.63) for y,z in cu for x in(-700,700)],[],[(2*i,2*i+1,2*i+3,2*i+2) for i in range(len(cu)-1)])
g=bpy.data.objects.new('stage',me);col.objects.link(g);me.materials.append(mat('stage','#E9D9C3',.75))
for p in me.polygons:p.use_smooth=True
wd=bpy.data.worlds.new('w');S.world=wd;wd.use_nodes=True;q=wd.node_tree.nodes['Background'];q.inputs[0].default_value=(1,.93,.85,1);q.inputs[1].default_value=.5
def area(p,e,s,c):
    l=bpy.data.lights.new('a','AREA');l.energy=e;l.size=s;l.color=c;o=bpy.data.objects.new('a',l);col.objects.link(o);o.location=p;o.rotation_euler=(Vector((0,0,7))-Vector(p)).to_track_quat('-Z','Y').to_euler()
MX=-1 if GROUP else 1
if GROUP:
    _a=area
    def area(p,e,s,c):_a((p[0]*.55,p[1]*.4+4,p[2]+8),e,s*2.4,c)
area((-26*MX,-24,38),15000,12,(1,.93,.84));area((34*MX,-22,20),3500,20,(1,.95,.9));area((12*MX,34,30),9000,10,(1,.9,.78))
cam=bpy.data.cameras.new('c');C=bpy.data.objects.new('c',cam);col.objects.link(C);S.camera=C;cam.lens=74
S.render.engine='CYCLES';c=S.cycles;c.samples=SAMPLES;c.use_denoising=True;c.use_adaptive_sampling=True;c.adaptive_threshold=.03;c.max_bounces=5
S.view_settings.view_transform='AgX';S.view_settings.look='AgX - Medium High Contrast';S.view_settings.exposure=.15
S.render.resolution_x,S.render.resolution_y=1920,1080;S.render.resolution_percentage=SCALE
V={'hero':((-32,-49,35),(0,-.7,8.2)),'side':((-66,-14,21),(0,-.8,8.0)),'back':((34,47,50),(0,-.8,7.6)),'group':((46,-59,42),(0,-.7,8))}
cam.dof.use_dof=True;cam.dof.aperture_fstop=.9
if GROUP:S.render.film_transparent=True;g.is_shadow_catcher=True;cam.dof.use_dof=False;cam.lens=62
for v in VIEWS:
    p,t=V[v];C.location=p;C.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler();cam.dof.focus_distance=(Vector(p)-Vector((0,0,9))).length
    S.render.filepath=f'{sys.argv[4]}/rhino-{v}.png';bpy.ops.render.render(write_still=True)
if SCALE==100 and VIEWS==['hero']:bpy.ops.wm.save_as_mainfile(filepath=sys.argv[4]+'/rhino-floor.blend')
