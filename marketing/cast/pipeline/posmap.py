# Bake a texture-space position map for the shirt of female_casualsuit01 (rest pose): for every texel, its 3D point and normal.
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import sys, os, bpy, addon_utils, numpy as np, bmesh
PACK, OUT, R = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 2048
bpy.ops.wm.read_factory_settings(use_empty=True)
addon_utils.enable("bl_ext.user_default.mpfb", default_set=True)
from bl_ext.user_default.mpfb.services.humanservice import HumanService
KV = dict(a.split("=") for a in sys.argv[4:]); SUIT = KV.pop("suit", "female_casualsuit01"); RACE = KV.pop("race", "african")
MAC = {"gender": 0.0, "age": 0.6, "muscle": 0.5, "weight": 0.56, "height": 0.52, "proportions": 0.65, "cupsize": 0.5, "firmness": 0.5}
for k in MAC: MAC[k] = float(KV.get(k, MAC[k]))
RD = {"african": 0.0, "asian": 0.0, "caucasian": 0.0}; RD[RACE] = 1.0
bm = HumanService.create_human(macro_detail_dict={**MAC, "race": RD})
o = HumanService.add_mhclo_asset(os.path.join(PACK, f"clothes/{SUIT}/{SUIT}.mhclo"), bm, asset_type="Clothes", subdiv_levels=0, material_type="MAKESKIN")
dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world)
b = bmesh.new(); b.from_mesh(me); uvl = b.loops.layers.uv.active
# loose parts
comp = {}; cid = 0
for f in b.faces:
    if f in comp: continue
    stack = [f]; comp[f] = cid
    while stack:
        g = stack.pop()
        for e in g.edges:
            for h in e.link_faces:
                if h not in comp: comp[h] = cid; stack.append(h)
    cid += 1
zc = [np.mean([v.co.z for f in b.faces if comp[f] == c for v in f.verts]) for c in range(cid)]
shirt_c = int(np.argmax(zc)); print("parts", cid, "mean z", [round(z, 2) for z in zc], "shirt", shirt_c)
b.normal_update()
P = np.zeros((R, R, 3), np.float32); N = np.zeros((R, R, 3), np.float32); M = np.zeros((R, R), np.uint8)
for f in b.faces:
    if comp[f] != shirt_c: continue
    ls = list(f.loops)
    for i in range(1, len(ls) - 1):
        tri = [ls[0], ls[i], ls[i + 1]]
        uv = np.array([[l[uvl].uv.x * R, (1 - l[uvl].uv.y) * R] for l in tri]); co = np.array([l.vert.co[:] for l in tri]); no = np.array([l.vert.normal[:] for l in tri])
        x0, y0 = np.floor(uv.min(0)).astype(int) - 1; x1, y1 = np.ceil(uv.max(0)).astype(int) + 1
        x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, R - 1), min(y1, R - 1)
        xs, ys = np.meshgrid(np.arange(x0, x1 + 1) + .5, np.arange(y0, y1 + 1) + .5)
        (ax, ay), (bx, by), (cx, cy) = uv; d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(d) < 1e-9: continue
        w0 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / d; w1 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / d; w2 = 1 - w0 - w1
        ins = (w0 >= -.01) & (w1 >= -.01) & (w2 >= -.01)
        if not ins.any(): continue
        W = np.stack([w0, w1, w2], -1)[ins]; yy = (ys[ins] - .5).astype(int); xx = (xs[ins] - .5).astype(int)
        P[yy, xx] = W @ co; N[yy, xx] = W @ no; M[yy, xx] = 1
# boundary loops (neck, hem, sleeves)
bedges = [e for e in b.edges if e.is_boundary and comp[e.link_faces[0]] == shirt_c]
B = np.array([tuple(e.verts[0].co.lerp(e.verts[1].co, t / 16.0)) for e in bedges for t in range(16)], np.float32)   # dense samples along the open edges
np.savez_compressed(OUT, P=P, N=N, M=M, B=B); print("texels", int(M.sum()), "boundary verts", len(B), "bbox", P[M > 0].min(0), P[M > 0].max(0))
