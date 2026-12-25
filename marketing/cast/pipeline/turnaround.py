# MPFB2 character turnaround: realistic adult, MPFB2 skin shader, system-asset clothes and hair, MakeHuman rig posed
# hands-on-hips, four views (left profile, front, back, right profile), light cyclorama, soft even light, orthographic camera.
# usage: python turnaround.py <out.png> [pack_dir|-] [samples] [width] [height]
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import sys, os, glob, math, time, traceback, bpy, addon_utils
from mathutils import Vector, Matrix
out = sys.argv[1]; PACK = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] != "-" else None
SPP = int(sys.argv[3]) if len(sys.argv) > 3 else 96; RES = (int(sys.argv[4]), int(sys.argv[5])) if len(sys.argv) > 5 else (2400, 900)
CHOICE = dict(skin="middleage_african_female", eyes="brown", eyebrows="eyebrow001", eyelashes="eyelashes01", hair="ponytail01", clothes=None, shoes=None)
for a in sys.argv[6:]:
    k, v = a.split("="); CHOICE[k] = v
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService
def find(kind, name):
    if not PACK or not name: return None
    hits = glob.glob(os.path.join(PACK, "**", kind, name, f"{name}.{ 'mhmat' if kind in ('skins',) else 'mhclo'}"), recursive=True)
    return hits[0] if hits else None
# 1. realistic adult: Thandi, about 38, average build
RD = {"african": 0.0, "asian": 0.0, "caucasian": 0.0}; _r = CHOICE.get("race", "african")
if ":" in _r:   # mixed heritage, e.g. african:.45,caucasian:.4,asian:.15
    for kv in _r.split(","): k_, v_ = kv.split(":"); RD[k_] = float(v_)
else: RD[_r] = 1.0
RACE = max(RD, key=RD.get)
MAC = {"gender": 0.0, "age": 0.6, "muscle": 0.5, "weight": 0.56, "height": 0.52, "proportions": 0.65, "cupsize": 0.5, "firmness": 0.5}
for k in MAC: MAC[k] = float(CHOICE.get(k, MAC[k]))
bm = HumanService.create_human(macro_detail_dict={**MAC, "race": RD})
rig = HumanService.add_builtin_rig(bm, "default")
# gentle, warm expression from MakeHuman expression units (african set)
from bl_ext.user_default.mpfb.services.targetservice import TargetService
import bl_ext.user_default.mpfb as _mpfb
EXD = os.path.join(os.path.dirname(_mpfb.__file__), "data/targets/expression/units/" + RACE)
EXPR = {"mouth-corner-puller": float(CHOICE.get("smile", .32)), "eye-left-slit": float(CHOICE.get("slit", .14)), "eye-right-slit": float(CHOICE.get("slit", .14)), "eyebrows-left-extern-up": float(CHOICE.get("brow", .12)), "eyebrows-right-extern-up": float(CHOICE.get("brow", .12)), "mouth-elevation": .08}
for k, v in EXPR.items():
    f = os.path.join(EXD, k + ".target.gz")
    if v and os.path.exists(f):
        try: TargetService.load_target(bm, f, weight=v, name="ex-" + k)
        except Exception: traceback.print_exc()
# 2. skin, eyes, brows, lashes, hair, clothes, shoes from the MakeHuman system assets
skin = find("skins", CHOICE["skin"])
try:
    if skin: HumanService.set_character_skin(skin, bm, skin_type="ENHANCED_SSS")
    else: HumanService.set_character_skin(None, bm, skin_type="LAYERED")
except Exception: traceback.print_exc()
for kind, atype in (("eyes", "Eyes"), ("eyebrows", "Eyebrows"), ("eyelashes", "Eyelashes"), ("hair", "Hair")):
    f = find(kind, "high-poly" if kind == "eyes" else CHOICE[kind])
    if f:
        try:
            o = HumanService.add_mhclo_asset(f, bm, asset_type=atype, subdiv_levels=1 if kind in ("hair",) else 0, material_type="MAKESKIN")
            print("added", kind, os.path.basename(f))
        except Exception: traceback.print_exc()
for key in ("clothes", "shoes"):
    for name in (CHOICE[key] or "").split("+"):
        f = find("clothes", name)
        if f:
            try:
                o = HumanService.add_mhclo_asset(f, bm, asset_type="Clothes", subdiv_levels=1, material_type="MAKESKIN"); print("added", key, name)
                if key == "shoes" and o is not None:   # the shoe assets carry tall socks that poke through jeans: keep only the shoe
                    import bmesh as _bm
                    cut = float(CHOICE.get("sockcut", .115)); mw = o.matrix_world; b = _bm.new(); b.from_mesh(o.data)
                    gone = [v for v in b.verts if (mw @ v.co).z > cut]; _bm.ops.delete(b, geom=gone, context="VERTS"); b.to_mesh(o.data); b.free()
                    print("sock cut", len(gone), "verts above", cut)
            except Exception: traceback.print_exc()
if CHOICE.get("tex"):
    for im in bpy.data.images:
        if "casualsuit" in im.name and "_diffuse" in im.name: im.filepath = CHOICE["tex"]; im.reload(); im.colorspace_settings.name = "sRGB"; print("jersey texture on", im.colorspace_settings.name)
    for m in bpy.data.materials:
        if "casualsuit" in m.name and m.node_tree:
            for nd in m.node_tree.nodes:
                if nd.type == "BSDF_PRINCIPLED":
                    nd.inputs["Specular IOR Level"].default_value = float(CHOICE.get("spec", .12)); nd.inputs["Roughness"].default_value = .9
                    pmf = CHOICE["tex"].replace(".png", "_print.png")
                    if os.path.exists(pmf):   # printed ink: a touch smoother and faintly raised
                        nt = m.node_tree; ti = nt.nodes.new("ShaderNodeTexImage"); ti.image = bpy.data.images.load(pmf); ti.image.colorspace_settings.name = "Non-Color"
                        uvn = next((x for x in nt.nodes if x.type == "TEX_IMAGE" and x.image and "diffuse" in x.image.name), None)
                        if uvn and uvn.inputs["Vector"].is_linked: nt.links.new(uvn.inputs["Vector"].links[0].from_socket, ti.inputs["Vector"])
                        mr = nt.nodes.new("ShaderNodeMapRange"); mr.inputs["To Min"].default_value = .9; mr.inputs["To Max"].default_value = .62
                        nt.links.new(ti.outputs["Color"], mr.inputs["Value"]); nt.links.new(mr.outputs["Result"], nd.inputs["Roughness"])
                        bp = nt.nodes.get("bumpmap")
                        if bp: nt.links.new(ti.outputs["Color"], bp.inputs["Height"]); bp.inputs["Strength"].default_value = .35; bp.inputs["Distance"].default_value = .0006
                        print("print mask on")
if CHOICE.get("eyecol") and PACK:
    ef = os.path.join(PACK, "eyes/materials", CHOICE["eyecol"] + "_eye.png")
    for im in bpy.data.images:
        if im.name.endswith("_eye.png") and os.path.exists(ef): im.filepath = ef; im.reload(); print("eyes", CHOICE["eyecol"])
# 3. pose with the MakeHuman rig: hands on hips (IK to the waist), weight on one leg, head turned slightly
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode="POSE"); pb = rig.pose.bones
def world(bname, tail=False): b = pb[bname]; return rig.matrix_world @ (b.tail if tail else b.head)
def empty(name, loc):
    e = bpy.data.objects.new(name, None); e.location = loc; sc.collection.objects.link(e); return e
for side, sx in (("L", 1), ("R", -1)):
    hipb = world(f"pelvis.{side}", True) if f"pelvis.{side}" in pb else world("spine05")
    waist = Vector((sx * float(CHOICE.get("hx", .2)), float(CHOICE.get("hy", -.065)), world("spine04")[2] + float(CHOICE.get("hz", -.04))))
    t = empty(f"ik_{side}", waist); pole = empty(f"pole_{side}", Vector((sx * float(CHOICE.get("px", .75)), float(CHOICE.get("py", .15)), world("spine03")[2] + float(CHOICE.get("pz", .1)))))
    c = pb[f"lowerarm02.{side}"].constraints.new("IK"); c.target = t; c.pole_target = pole; c.chain_count = 4; c.pole_angle = math.radians(-90 if side == "L" else -90)
    w = pb[f"wrist.{side}"]; w.rotation_mode = "XYZ"; w.rotation_euler = (math.radians(float(CHOICE.get("wx", 10))), math.radians(float(CHOICE.get("wy", 0)) * sx), math.radians(float(CHOICE.get("wz", -25)) * sx))
for name, rot in (("upperleg01.R", (0, 0, math.radians(-4))), ("lowerleg01.R", (math.radians(8), 0, 0)), ("head", (math.radians(-3), math.radians(-6), 0)), ("spine02", (0, math.radians(3), 0))):
    if name in pb: pb[name].rotation_mode = "XYZ"; pb[name].rotation_euler = rot
bpy.ops.object.mode_set(mode="OBJECT")
HEADZ = max((bm.matrix_world @ Vector(c)).z for c in bm.bound_box)
# 3b. freeze the posed character, then drape jeans and shirt with cloth simulation (real folds and slack instead of painted-on clothes)
if CHOICE.get("sim", "1") == "1":
    import bmesh
    for m in bm.modifiers:
        if m.type == "MASK" and m.name.startswith("Delete.") and "shoes" not in m.name: m.show_viewport = m.show_render = False   # keep the skin under looser clothes
    dg = bpy.context.evaluated_depsgraph_get(); frozen = {}; bmname = bm.name
    for o in [o for o in sc.objects if o.type == "MESH" and o.parent is not None]:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
        n = bpy.data.objects.new(o.name + "_f", me); n.matrix_world = o.matrix_world.copy(); sc.collection.objects.link(n); frozen[o.name] = n
    for o in list(sc.objects):
        if o.type in ("MESH", "ARMATURE") and not o.name.endswith("_f") and o.name != "cyc": bpy.data.objects.remove(o)
    for e in [o for o in sc.objects if o.type == "EMPTY"]: bpy.data.objects.remove(e)
    for o in frozen.values():   # bake transforms so world space = mesh space
        o.data.transform(o.matrix_world); o.matrix_world = Matrix()
    body = next(o for k, o in frozen.items() if k == bmname)
    suit = next((o for k, o in frozen.items() if "casualsuit" in k or "suit" in k), None)
    print("frozen", list(frozen))
    def colliders(objs, outer=.0035):
        for o in objs:
            m = o.modifiers.new("col", "COLLISION"); o.collision.thickness_outer = outer; o.collision.thickness_inner = .002; o.collision.cloth_friction = 6
    def drape(o, inflate, frames, pin_top=None, mass=.2, bend=.4, name="cloth", extend=0, shrink=0.0, pin_edges=False):
        sd = o.modifiers.new("sd", "SUBSURF"); sd.levels = sd.render_levels = int(CHOICE.get("sub", 2))
        dg1 = bpy.context.evaluated_depsgraph_get(); me1 = bpy.data.meshes.new_from_object(o.evaluated_get(dg1), preserve_all_data_layers=True, depsgraph=dg1)
        old1 = o.data; o.modifiers.clear(); o.data = me1; bpy.data.meshes.remove(old1); print(o.name, "verts", len(me1.vertices))
        b = bmesh.new(); b.from_mesh(o.data); bmesh.ops.recalc_face_normals(b, faces=b.faces)
        for v in b.verts: v.co += v.normal * inflate
        if extend:
            zmin = min(v.co.z for v in b.verts)
            for v in b.verts:
                if v.co.z < zmin + .14: v.co.z -= extend * (1 - (v.co.z - zmin) / .14)
        b.to_mesh(o.data); b.free()
        if pin_edges:   # pin collar and cuffs (open edges other than the hem) so extra fabric buckles into creases across the body
            b2 = bmesh.new(); b2.from_mesh(o.data); zmin = min(v.co.z for v in b2.verts)
            edge = {v.index for v in b2.verts if any(e.is_boundary for e in v.link_edges) and v.co.z > zmin + .06}
            ring = set(edge)
            for _ in range(3):
                ring |= {w.index for i in list(ring) for e in b2.verts[i].link_edges for w in e.verts} if False else ring
            b2.verts.ensure_lookup_table()
            for _ in range(3): ring |= {w.index for i in list(ring) for e in b2.verts[i].link_edges for w in e.verts}
            # no fabric growth near the collar and cuffs: weight 1 at the edge fading to 0 over ~4 cm
            import mathutils
            ev = [b2.verts[i].co.copy() for i in edge]; kd = mathutils.kdtree.KDTree(len(ev))
            for i, c in enumerate(ev): kd.insert(c, i)
            kd.balance(); gs = o.vertex_groups.new(name="noshrink")
            for v in b2.verts:
                dist = kd.find(v.co)[2]; w = max(0.0, 1 - dist / float(CHOICE.get("edgefade", .045)))
                if w > 0: gs.add([v.index], w, "REPLACE")
            b2.free(); g = o.vertex_groups.new(name="pin"); g.add(list(ring), 1.0, "REPLACE"); print("pinned", len(ring))
        if pin_top is not None:
            zs = [v.co.z for v in o.data.vertices]; top = max(zs); g = o.vertex_groups.new(name="pin")
            g.add([v.index for v in o.data.vertices if v.co.z > top - pin_top], 1.0, "REPLACE")
        cm = o.modifiers.new(name, "CLOTH"); st = cm.settings; st.quality = 6; st.mass = mass
        st.tension_stiffness = 12; st.compression_stiffness = 12; st.shear_stiffness = 8; st.bending_stiffness = bend
        st.air_damping = 2; st.use_pressure = False; st.shrink_min = shrink
        if pin_top is not None or pin_edges: st.vertex_group_mass = "pin"; st.pin_stiffness = float(CHOICE.get("pinst", 12))
        if pin_edges and "noshrink" in o.vertex_groups: st.vertex_group_shrink = "noshrink"; st.shrink_max = 0.0
        cm.collision_settings.distance_min = .003; cm.collision_settings.collision_quality = 3; cm.collision_settings.use_self_collision = False
        cm.point_cache.frame_start = 1; cm.point_cache.frame_end = frames
        sm = o.modifiers.new("smooth", "CORRECTIVE_SMOOTH"); sm.factor = float(CHOICE.get("csm", .5)) if name == "shirt" else .5; sm.iterations = 3
        for f in range(1, frames + 1): sc.frame_set(f)
        dg2 = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg2), preserve_all_data_layers=True, depsgraph=dg2)
        old = o.data; o.modifiers.clear(); o.data = me; bpy.data.meshes.remove(old); sc.frame_set(1)
    if suit is not None:
        # split the suit into jeans (lower) and shirt (upper) by material-free height test on loose parts
        bpy.ops.object.select_all(action="DESELECT"); suit.select_set(True); bpy.context.view_layer.objects.active = suit
        bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.select_all(action="SELECT"); bpy.ops.mesh.separate(type="LOOSE"); bpy.ops.object.mode_set(mode="OBJECT")
        parts = [o for o in sc.objects if o.name.startswith(suit.name)]
        for o in parts: print("part", o.name, len(o.data.vertices), round(min(v.co.z for v in o.data.vertices), 2), round(max(v.co.z for v in o.data.vertices), 2))
        hipz = 0.95 * (max(v.co.z for v in body.data.vertices)) * .58
        jeans = [o for o in parts if sum(v.co.z for v in o.data.vertices) / len(o.data.vertices) < hipz]
        shirt = [o for o in parts if o not in jeans]
        colliders([body]); t0 = time.time()
        for j in jeans: drape(j, float(CHOICE.get("jinf", .0035)), int(CHOICE.get("jf", 20)), pin_top=.035, mass=.3, bend=float(CHOICE.get("jbend", 1.0)), name="jeans", shrink=float(CHOICE.get("jshrink", 0)))
        print("jeans sim", round(time.time() - t0, 1), "s")
        colliders(jeans, .002)
        for sh in shirt: drape(sh, float(CHOICE.get("sinf", .012)), int(CHOICE.get("sf", 32)), pin_top=None, mass=.15, bend=float(CHOICE.get("sbend", .25)), name="shirt", extend=float(CHOICE.get("hem", .06)), shrink=float(CHOICE.get("sshrink", 0)), pin_edges=CHOICE.get("spin", "1") == "1")
        print("shirt sim", round(time.time() - t0, 1), "s")
        for o in [body] + jeans:
            m = o.modifiers.get("col")
            if m: o.modifiers.remove(m)
# 4. turnaround: the character in one collection, four instances rotated 90 degrees apart
col = bpy.data.collections.new("thandi"); sc.collection.children.link(col)
for o in list(sc.objects):
    if o.type in ("MESH", "ARMATURE", "EMPTY") and not o.name.startswith("view"):
        for c in o.users_collection: c.objects.unlink(o)
        col.objects.link(o)
bpy.context.view_layer.layer_collection.children["thandi"].exclude = True
gap = .95; views = [("left", -90), ("front", 0), ("back", 180), ("right", 90)]
FRONT_ONLY = CHOICE.get("views") == "front"
if FRONT_ONLY: views = [("front", 0)]
for i, (nm, rz) in enumerate(views):
    e = bpy.data.objects.new("view_" + nm, None); e.instance_type = "COLLECTION"; e.instance_collection = col
    e.location = (0 if FRONT_ONLY else (i - 1.5) * gap, 0, 0); e.rotation_euler = (0, 0, math.radians(rz)); sc.collection.objects.link(e)
# light studio cyclorama and soft, even light
import bmesh
bmm = bmesh.new(); prof = [(-10, 0)] + [(2 + 2 * math.sin(a / 20 * math.pi / 2), 2 - 2 * math.cos(a / 20 * math.pi / 2)) for a in range(21)] + [(4, 10)]
rows = [[bmm.verts.new((x, y, z)) for y, z in prof] for x in (-15, 15)]
for i in range(len(prof) - 1): bmm.faces.new((rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]))
me = bpy.data.meshes.new("cyc"); bmm.to_mesh(me); cyc = bpy.data.objects.new("cyc", me); sc.collection.objects.link(cyc)
for p in me.polygons: p.use_smooth = True
m = bpy.data.materials.new("studio"); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]; c_ = float(CHOICE.get("cyc", .82)); b.inputs["Base Color"].default_value = (c_, c_ + .01, c_ + .02, 1); b.inputs["Roughness"].default_value = .8; me.materials.append(m)
def area(name, loc, size, energy, target=(0, 0, .95)):
    l = bpy.data.lights.new(name, "AREA"); l.size = size; l.energy = energy; o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    t = bpy.data.objects.new(name + "_t", None); t.location = target; sc.collection.objects.link(t); c = o.constraints.new("TRACK_TO"); c.target = t; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
LS = float(CHOICE.get("light", 1)); area("key", (-2.5, -5, 3.5), 6, 900 * LS); area("fill", (2.5, -5, 3.0), 6, 520 * LS); area("top", (0, -1, 5.5), 5, 400 * LS); area("back", (0, 4, 3.5), 6, 400 * LS)
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.9, .91, .93, 1); bg.inputs["Strength"].default_value = float(CHOICE.get("world", .6))
# orthographic camera
cd = bpy.data.cameras.new("cam"); cd.type = "ORTHO"; cd.ortho_scale = 2.05 * float(CHOICE.get("oscale", 1)) * max(RES[0] / RES[1], 1.0); cam = bpy.data.objects.new("cam", cd); cam.location = (0, -10, 2.35 + float(CHOICE.get("camz", 0))); cam.rotation_euler = (math.radians(82), 0, 0)
sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "CYCLES"; sc.cycles.device = "CPU"; sc.cycles.samples = SPP; sc.cycles.adaptive_threshold = .02; sc.cycles.use_denoising = True
sc.cycles.max_bounces = 10; sc.cycles.transparent_max_bounces = 32
sc.render.resolution_x, sc.render.resolution_y = RES; sc.render.resolution_percentage = 100; sc.render.filepath = out
sc.view_settings.view_transform = CHOICE.get("view", "AgX"); sc.view_settings.look = CHOICE.get("look", "None"); sc.view_settings.exposure = float(CHOICE.get("exp", 0))
if CHOICE.get("border") == "face":
    from bpy_extras.object_utils import world_to_camera_view
    hz = HEADZ; bpy.context.view_layer.update()
    c = Vector((0 if FRONT_ONLY else -.475, 0, hz - .12)); a = world_to_camera_view(sc, cam, c + Vector((-.13, 0, -.14))); b = world_to_camera_view(sc, cam, c + Vector((.13, 0, .14)))
    CHOICE["border"] = "%f,%f,%f,%f" % (a.x, a.y, b.x, b.y); print("face border", CHOICE["border"])
if "border" in CHOICE:
    x0, y0, x1, y1 = map(float, CHOICE["border"].split(",")); sc.render.use_border = True; sc.render.use_crop_to_border = True; sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = x0, y0, x1, y1
bpy.ops.wm.save_as_mainfile(filepath=out.rsplit(".", 1)[0] + ".blend")
bpy.ops.render.render(write_still=True); print("rendered", out)
