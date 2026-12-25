# For a clothing asset: which texels belong to which garment part (loose mesh parts), plus each part's mean height.
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import sys, os, bpy, addon_utils, numpy as np, bmesh, json
PACK, SUIT, OUT = sys.argv[1], sys.argv[2], sys.argv[3]
bpy.ops.wm.read_factory_settings(use_empty=True); addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService
bm = HumanService.create_human(macro_detail_dict={"gender": .5, "age": .5, "muscle": .5, "weight": .5, "height": .5, "proportions": .5, "race": {"african": .34, "asian": .33, "caucasian": .33}})
o = HumanService.add_mhclo_asset(os.path.join(PACK, f"clothes/{SUIT}/{SUIT}.mhclo"), bm, asset_type="Clothes", subdiv_levels=0, material_type="MAKESKIN")
import glob; tex = glob.glob(os.path.join(PACK, f"clothes/{SUIT}/*diffuse*.png"))[0]; R = bpy.data.images.load(tex).size[0]
dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world)
b = bmesh.new(); b.from_mesh(me); uvl = b.loops.layers.uv.active
comp = {}; cid = 0
for f in b.faces:
    if f in comp: continue
    st = [f]; comp[f] = cid
    while st:
        g = st.pop()
        for e in g.edges:
            for h in e.link_faces:
                if h not in comp: comp[h] = cid; st.append(h)
    cid += 1
info = []
for c in range(cid):
    vs = [v.co.z for f in b.faces if comp[f] == c for v in f.verts]; xs = [abs(v.co.x) for f in b.faces if comp[f] == c for v in f.verts]
    info.append(dict(id=c, z=float(np.mean(vs)), zmin=float(np.min(vs)), zmax=float(np.max(vs)), xmax=float(np.max(xs)), faces=sum(1 for f in b.faces if comp[f] == c)))
L = np.full((R, R), -1, np.int16)
for f in b.faces:
    ls = list(f.loops)
    for i in range(1, len(ls) - 1):
        uv = np.array([[l[uvl].uv.x * R, (1 - l[uvl].uv.y) * R] for l in (ls[0], ls[i], ls[i + 1])])
        x0, y0 = np.maximum(np.floor(uv.min(0)).astype(int) - 1, 0); x1, y1 = np.minimum(np.ceil(uv.max(0)).astype(int) + 1, R - 1)
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5); (ax, ay), (bx, by), (cx, cy) = uv
        d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9: continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d; w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d; w2 = 1 - w0 - w1
        ins = (w0 >= -.02) & (w1 >= -.02) & (w2 >= -.02); L[(ys[ins] - .5).astype(int), (xs[ins] - .5).astype(int)] = comp[f]
np.save(OUT + ".npy", L); json.dump(dict(tex=tex, R=R, parts=info), open(OUT + ".json", "w"), indent=1); print(SUIT, R, [(p["id"], round(p["z"], 2), round(p["zmin"], 2), round(p["zmax"], 2), p["faces"]) for p in info])
