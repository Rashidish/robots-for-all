# Render colour swatches under the approved Thandi lighting (AgX Medium High Contrast, light .72, world .42) on a vertical, chest-height plane.
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import sys, math, json, bpy, numpy as np
cols = json.loads(sys.argv[1]); out = sys.argv[2]; SPEC = float(sys.argv[3]) if len(sys.argv) > 3 else .5
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
LS = float(sys.argv[4]) if len(sys.argv) > 4 else .72; WS = float(sys.argv[5]) if len(sys.argv) > 5 else .42; VIEW = sys.argv[6] if len(sys.argv) > 6 else 'AgX'
def area(name, loc, size, energy, target=(0, 0, .95)):
    l = bpy.data.lights.new(name, "AREA"); l.size = size; l.energy = energy; o = bpy.data.objects.new(name, l); o.location = loc; sc.collection.objects.link(o)
    t = bpy.data.objects.new(name + "_t", None); t.location = target; sc.collection.objects.link(t); c = o.constraints.new("TRACK_TO"); c.target = t; c.track_axis = "TRACK_NEGATIVE_Z"; c.up_axis = "UP_Y"
area("key", (-2.5, -5, 3.5), 6, 900 * LS); area("fill", (2.5, -5, 3.0), 6, 520 * LS); area("top", (0, -1, 5.5), 5, 400 * LS); area("back", (0, 4, 3.5), 6, 400 * LS)
sc.world = bpy.data.worlds.new("w"); sc.world.use_nodes = True; bg = sc.world.node_tree.nodes["Background"]; bg.inputs["Color"].default_value = (.9, .91, .93, 1); bg.inputs["Strength"].default_value = WS
n = len(cols); w = .08
for i, c in enumerate(cols):
    me = bpy.data.meshes.new("p"); s = w / 2
    me.from_pydata([(-s, 0, -s), (s, 0, -s), (s, 0, s), (-s, 0, s)], [], [(0, 1, 2, 3)]); o = bpy.data.objects.new("p%d" % i, me); sc.collection.objects.link(o)
    o.location = ((i - (n - 1) / 2) * (w + .02), -.12, 1.25)
    m = bpy.data.materials.new("m%d" % i); m.use_nodes = True; b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*c, 1); b.inputs["Roughness"].default_value = .9; b.inputs["Specular IOR Level"].default_value = SPEC; me.materials.append(m)
cd = bpy.data.cameras.new("cam"); cd.type = "ORTHO"; cd.ortho_scale = n * (w + .02) + .04; cam = bpy.data.objects.new("cam", cd); cam.location = (0, -10, 1.25 + 10 * math.tan(math.radians(8)) * 0); cam.rotation_euler = (math.radians(90), 0, 0)
sc.collection.objects.link(cam); sc.camera = cam
sc.render.engine = "CYCLES"; sc.cycles.samples = 32; sc.cycles.use_denoising = True; sc.render.resolution_x = n * 40; sc.render.resolution_y = 40
sc.view_settings.view_transform = VIEW
if VIEW == "AgX": sc.view_settings.look = "AgX - Medium High Contrast"
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
