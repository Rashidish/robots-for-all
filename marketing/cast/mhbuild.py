# Robots For All cast builder. Builds people from MakeHuman's CC0 base mesh and shape targets (packed in data/),
# dresses them, poses them with MakeHuman's default skeleton, and exports GLB files for the three.js film scenes.
# Runs offline: no network, no MakeHuman install. Usage: see README.md and cast.py.
import json, os, re, numpy as np, trimesh
HERE = os.path.dirname(os.path.abspath(__file__)); D = os.path.join(HERE, "data")
_PACK = np.load(os.path.join(D, "targets.npz"))
_cache = {}

def load_obj(path=os.path.join(D, "base.obj")):
    V, VT, F, FT, G = [], [], [], [], []; g = None
    for line in open(path):
        if line.startswith("v "): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith("vt "): VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith("g "): g = line.split()[1]
        elif line.startswith("f "):
            p = [x.split("/") for x in line.split()[1:]]
            F.append([int(a[0]) - 1 for a in p]); FT.append([int(a[1]) - 1 if len(a) > 1 and a[1] else -1 for a in p]); G.append(g)
    return np.array(V, np.float64), np.array(VT), F, FT, G

def target(rel):
    k = rel + "|i"
    if k not in _PACK.files: return None
    if rel not in _cache: _cache[rel] = (_PACK[k].astype(np.int64), _PACK[rel + "|d"].astype(np.float64))
    return _cache[rel]

def tri(v, lo_name, mid_name, hi_name):  # weights for a 0..1 slider over min/average/max
    if v < .5: return {lo_name: 1 - 2 * v, mid_name: 2 * v}
    return {mid_name: 2 - 2 * v, hi_name: 2 * v - 1}

def macro_weights(gender=.5, age=.5, muscle=.5, weight=.5, height=.5, proportions=.5, african=1/3, asian=1/3, caucasian=1/3):
    gw = {"female": 1 - gender, "male": gender}
    if age < .1875: aw = {"baby": (.1875 - age) / .1875, "child": age / .1875}
    elif age < .5: aw = {"child": (.5 - age) / .3125, "young": (age - .1875) / .3125}
    else: aw = {"young": (1 - age) / .5, "old": (age - .5) / .5}
    mw = tri(muscle, "minmuscle", "averagemuscle", "maxmuscle"); ww = tri(weight, "minweight", "averageweight", "maxweight")
    s = african + asian + caucasian; rw = {"african": african / s, "asian": asian / s, "caucasian": caucasian / s}
    T = {}
    def add(k, w):
        if w > 1e-4: T[k] = T.get(k, 0) + w
    for r, a in rw.items():
        for g, b in gw.items():
            for ag, c in aw.items(): add(f"macrodetails/{r}-{g}-{ag}.target", a * b * c)
    for g, b in gw.items():
        for ag, c in aw.items():
            for m, d in mw.items():
                for wt, e in ww.items():
                    base = b * c * d * e; add(f"macrodetails/universal-{g}-{ag}-{m}-{wt}.target", base)
                    if height > .5: add(f"macrodetails/height/{g}-{ag}-{m}-{wt}-maxheight.target", base * (height - .5) * 2)
                    if height < .5: add(f"macrodetails/height/{g}-{ag}-{m}-{wt}-minheight.target", base * (.5 - height) * 2)
                    if proportions > .5: add(f"macrodetails/proportions/{g}-{ag}-{m}-{wt}-idealproportions.target", base * (proportions - .5) * 2)
                    if proportions < .5: add(f"macrodetails/proportions/{g}-{ag}-{m}-{wt}-uncommonproportions.target", base * (.5 - proportions) * 2)
    return T

def morph(V0, P):
    V = V0.copy(); T = macro_weights(**{k: P[k] for k in ["gender", "age", "muscle", "weight", "height", "proportions", "african", "asian", "caucasian"] if k in P})
    for rel, w in list(T.items()) + list(P.get("targets", {}).items()):
        t = target(rel)
        if t is not None: V[t[0]] += t[1] * w
    return V


SK = json.load(open(os.path.join(D, "default.mhskel"))); WT = json.load(open(os.path.join(D, "default_weights.mhw")))["weights"]
BONES = SK["bones"]
def order():
    out, seen = [], set()
    def visit(n):
        if n in seen: return
        p = BONES[n]["parent"]
        if p: visit(p)
        seen.add(n); out.append(n)
    for n in BONES: visit(n)
    return out
ORDER = order()

def rest_frames(V):
    J = {k: V[v].mean(0) for k, v in SK["joints"].items()}; B = {}
    for n in ORDER:
        b = BONES[n]; h, t = J[b["head"]], J[b["tail"]]; y = t - h; L = np.linalg.norm(y); y = y / (L + 1e-9)
        p1, p2, p3 = [J[k] for k in SK["planes"][b["rotation_plane"]]] if b.get("rotation_plane") in SK["planes"] else (h + [1, 0, 0], h, t)
        n_ = np.cross(p2 - p1, p3 - p2); x = n_ - n_.dot(y) * y
        if np.linalg.norm(x) < 1e-6: x = np.cross(y, [0, 0, 1])
        x /= np.linalg.norm(x); z = np.cross(x, y)
        M = np.eye(4); M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = x, y, z, h; B[n] = M
    return B, J

def rot(rx, ry, rz):
    a, b, c = np.radians([rx, ry, rz])
    X = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]]); Y = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    Z = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]]); M = np.eye(4); M[:3, :3] = Z @ Y @ X; return M

# sparse weight matrix (verts x bones)
BI = {n: i for i, n in enumerate(ORDER)}
def weight_matrix(nv):
    W = np.zeros((nv, len(ORDER)), np.float32)
    for n, L in WT.items():
        if n in BI: a = np.array(L); W[a[:, 0].astype(int), BI[n]] = a[:, 1]
    s = W.sum(1, keepdims=True); s[s == 0] = 1; return W / s
_W = None

def pose_mesh(V, pose, B):
    global _W
    if _W is None: _W = weight_matrix(len(V))
    G = {}; S = np.zeros((len(ORDER), 4, 4))
    for n in ORDER:
        p = BONES[n]["parent"]; spec = pose.get(n, (0, 0, 0))
        G0 = (G[p] @ np.linalg.inv(B[p]) @ B[n]) if p else B[n].copy()
        if isinstance(spec, dict):   # aim the bone along a world direction, then twist about it
            R = np.eye(4)
            if "dir" in spec:
                a = G0[:3, 1] / np.linalg.norm(G0[:3, 1]); b = np.array(spec["dir"], float); b /= np.linalg.norm(b)
                ax = np.cross(a, b); sn = np.linalg.norm(ax); cs = a @ b
                if sn > 1e-8:
                    ax /= sn; K = np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]]); Rw = np.eye(3) + K * sn + K @ K * (1 - cs)
                    R[:3, :3] = G0[:3, :3].T @ Rw @ G0[:3, :3]
            R = R @ rot(spec.get("rx", 0), spec.get("twist", 0), spec.get("rz", 0))
        else: R = rot(*spec)
        G[n] = G0 @ R
        S[BI[n]] = G[n] @ np.linalg.inv(B[n])
    Vh = np.c_[V, np.ones(len(V))]
    out = np.zeros_like(V)
    for i in np.nonzero(_W.any(0))[0]:
        w = _W[:, i]; m = w > 0
        out[m] += w[m, None] * (Vh[m] @ S[i].T)[:, :3]
    return out, G

def region(bone):
    b = bone.split(".")[0]
    if b.startswith(("finger", "metacarpal", "wrist")): return "hand"
    if b.startswith("lowerarm"): return "forearm"
    if b.startswith(("upperarm",)): return "upperarm"
    if b.startswith(("shoulder", "clavicle", "spine", "breast")): return "torso"
    if b.startswith(("neck",)): return "neck"
    if b.startswith(("root", "pelvis")): return "hips"
    if b.startswith("upperleg"): return "thigh"
    if b.startswith("lowerleg"): return "shin"
    if b.startswith(("foot", "toe")): return "foot"
    return "head"

def vregion():
    W = _W; best = W.argmax(1); return np.array([region(ORDER[i]) for i in best])

def hexrgb(h): h = h.lstrip("#"); return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], np.float64)
def lin(c): c = np.clip(c, 0, 255) / 255; return np.round(np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * 255)
def _tris(F, idx):
    out = []
    for i in idx:
        f = F[i]; out += [[f[0], f[1], f[2]]] + ([[f[0], f[2], f[3]]] if len(f) == 4 else [])
    return np.array(out, np.int64)
def _vn(P, T):
    n = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    for k in range(3): np.add.at(n, T[:, k], fn)
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-12)
def drape(m, base, n, offset, iters, minfrac=.4, edge_iters=8):
    # smooth the fabric like cloth pulled over the body: never closer than minfrac*offset to the skin, edges pinned
    import scipy.sparse as sps
    E = m.edges_unique; nv = len(m.vertices); A = sps.coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(nv, nv)).tocsr()
    deg = np.asarray(A.sum(1)).ravel(); A = sps.diags(1 / np.maximum(deg, 1)) @ A
    bnd = np.zeros(nv, bool)
    be = m.edges_sorted[trimesh.grouping.group_rows(m.edges_sorted, require_count=1)].ravel(); bnd[be] = True
    s = m.vertices.copy(); lim = offset * minfrac
    # smooth the hem and opening lines along themselves (removes the stair steps of the body faces)
    bedges = m.edges_sorted[trimesh.grouping.group_rows(m.edges_sorted, require_count=1)]
    if len(bedges):
        Bm = sps.coo_matrix((np.ones(len(bedges) * 2), (np.r_[bedges[:, 0], bedges[:, 1]], np.r_[bedges[:, 1], bedges[:, 0]])), shape=(nv, nv)).tocsr()
        bd = np.asarray(Bm.sum(1)).ravel(); Bm = sps.diags(1 / np.maximum(bd, 1)) @ Bm
        for _ in range(edge_iters): t = .4 * s + .6 * (Bm @ s); s[bnd] = t[bnd]
    for _ in range(iters):
        s2 = .5 * s + .5 * (A @ s); s2[bnd] = s[bnd]
        dn = np.einsum("ij,ij->i", s2 - base, n); low = dn < lim; s2[low] += n[low] * (lim - dn[low])[:, None]; s = s2
    m.vertices = s
def _sub(P, T, col, name, offset=0.0, smooth=0):
    used = np.unique(T); remap = -np.ones(len(P), np.int64); remap[used] = np.arange(len(used)); t2 = remap[T]
    p = P[used].copy(); n = _vn(P, T)[used]
    if offset: p = p + n * offset
    c = col[used] if col.ndim == 2 else np.tile(col, (len(used), 1))
    m = trimesh.Trimesh(p, t2, process=False); m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=np.c_[lin(c), np.full(len(c), 255)].astype(np.uint8))
    if smooth: drape(m, P[used], n, offset, smooth, {"knit": .4, "top": .5}.get(name, .4))
    m.metadata["name"] = name; return m
_BASE = None
def build(spec, pose, path, extra=None):
    global _BASE
    if _BASE is None: _BASE = load_obj()
    V0, VT, F, FT, G = _BASE
    sp = dict(spec); tg = dict(sp.get("targets", {})); race = max(["african", "asian", "caucasian"], key=lambda r: sp.get(r, 0))
    if sp.get("smile"): tg[f"expression/units/{race}/mouth-corner-puller.target"] = sp["smile"]
    for side in ("left", "right"): tg.setdefault(f"expression/units/{race}/eye-{side}-slit.target", sp.get("lids", .3))
    if sp.get("gender", .5) < .5: tg.setdefault("breast/breast-point-decr.target", 1.0)
    sp["targets"] = tg; V = morph(V0, sp); B, J = rest_frames(V)
    if _W is None: pose_mesh(V, {}, B)
    VR = vregion(); dom = np.array(ORDER)[_W.argmax(1)]
    P, Gm = pose_mesh(V, pose, B)
    G = np.array(G); groups = {g: np.nonzero(G == g)[0] for g in set(G)}
    # ---- skin colour, painted per vertex in rest pose
    nR = _vn(V, _tris(F, groups["body"])); skin = np.tile(hexrgb(sp.get("skin", "#8a5a3c")), (len(V), 1))
    rng = np.sin(V[:, 0] * 13.1 + V[:, 1] * 7.7) * np.sin(V[:, 2] * 11.3 - V[:, 1] * 5.3); skin *= (1 + .035 * rng)[:, None]
    light = hexrgb(sp.get("palm", "#c49a7c"))
    for side in ("L", "R"):
        w = J[f"wrist.{side}____head"]; a = J[f"finger2-1.{side}____head"] - w; b = J[f"finger5-1.{side}____head"] - w
        pn = np.cross(a, b); pn *= (1 if side == "L" else -1) * sp.get("palmflip", 1); pn /= np.linalg.norm(pn)
        hand = (VR == "hand") & (np.char.endswith(dom.astype(str), side))
        k = np.clip((nR @ pn - .05) / .5, 0, 1) * hand; skin = skin * (1 - .7 * k[:, None]) + light * (.7 * k[:, None])
        for f in range(1, 6):   # nails: just lighter, close to skin, on the back of the fingertip
            tip = J[f"finger{f}-3.{side}____tail"]; d = np.linalg.norm(V - tip, axis=1)
            k = np.clip((.12 - d) / .05, 0, 1) * np.clip((-(nR @ pn) - .1) / .4, 0, 1) * hand; skin = skin * (1 - .45 * k[:, None]) + hexrgb(sp.get("nail", "#b89282")) * (.45 * k[:, None])
    sole = (VR == "foot") & (nR[:, 1] < -.5); skin[sole] = skin[sole] * .5 + light * .5
    orisw = _W[:, [BI[n] for n in ORDER if n.startswith("oris")]].sum(1); lips = orisw > .55
    kl = np.clip((orisw - .55) / .3, 0, 1)[:, None]; skin = skin * (1 - kl * .32) + skin * np.array([.8, .55, .55]) * (kl * .32)
    eL, eR = J["eye.L____head"], J["eye.R____head"]
    for e in (eL, eR):   # brows painted above each eye
        d = V - e; k = np.exp(-((d[:, 0] - np.sign(e[0]) * .03) ** 2) / (2 * .17 ** 2)) * np.exp(-((d[:, 1] - .27 + .1 * (np.abs(d[:, 0]) > .15) * (np.abs(d[:, 0]) - .15)) ** 2) / (2 * .035 ** 2)) * (d[:, 2] > 0) * (VR == "head")
        skin = skin * (1 - .75 * k[:, None]) + hexrgb(sp.get("brow", "#1d1410")) * (.75 * k[:, None])
    parts = [_sub(P, _tris(F, groups["body"]), skin, "skin")]
    # ---- eyes
    for side, e in (("l", eL), ("r", eR)):
        idx = groups[f"helper-{side}-eye"]; T = _tris(F, idx); vs = np.unique(T); c0 = V[vs].mean(0)
        fwd = J[f"eye.{side.upper()}____tail"] - J[f"eye.{side.upper()}____head"]; fwd /= np.linalg.norm(fwd)
        ang = np.degrees(np.arccos(np.clip(((V - c0) / (np.linalg.norm(V - c0, axis=1, keepdims=True) + 1e-9)) @ fwd, -1, 1)))
        col = np.where((ang < 10)[:, None], hexrgb("#120c0a"), np.where((ang < 25)[:, None], hexrgb(sp.get("iris", "#4a2c1a")), hexrgb("#d8cfc2")))
        parts.append(_sub(P, T, col, "eye"))
    lash = [i for g, ids in groups.items() if "eyelashes" in g for i in ids]; parts.append(_sub(P, _tris(F, lash), hexrgb("#141010"), "lash", .005))
    # ---- clothes cut from the body mesh itself, so edges follow its finer faces
    bidx = groups["body"]; BT = _tris(F, bidx)
    cov = np.isin(VR, ["torso", "hips"] + (["thigh", "shin"] if sp.get("bottom") else [])) & (V[:, 1] < J["neck01____head"][1] - .3)
    if sp.get("top") or sp.get("cardigan"):
        import scipy.sparse as sps
        E = np.r_[BT[:, [0, 1]], BT[:, [1, 2]], BT[:, [2, 0]]]; nv = len(P); A = sps.coo_matrix((np.ones(len(E) * 2), (np.r_[E[:, 0], E[:, 1]], np.r_[E[:, 1], E[:, 0]])), shape=(nv, nv)).tocsr()
        A = sps.diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A; Q = P.copy()
        chest = cov & (VR == "torso"); kk = np.where(chest, 1.0, .35)[:, None] * cov[:, None]
        for it in range(40): L = A @ Q - Q; Q = Q + kk * (.5 if it % 2 == 0 else -.52) * L   # Taubin: smooths without shrinking
        for sx in (1, -1):   # flatten a small patch at each point of the chest (it would show through fabric)
            box = np.nonzero((VR == "torso") & (V[:, 0] * sx > .4) & (V[:, 1] > J["spine02____head"][1]) & (V[:, 1] < J["neck01____head"][1] - .6))[0]
            if not len(box): continue
            tip = V[box[np.argmax(V[box, 2])]]; d = np.linalg.norm(V - tip, axis=1); wloc = np.clip(1 - d / .95, 0, 1)[:, None] ** .6 * cov[:, None]
            for it in range(160): L = A @ Q - Q; Q = Q + wloc * .6 * L
        P = Q; parts[0].vertices = P[np.unique(_tris(F, groups["body"]))]
    tv = VR[BT]; ty = V[BT][:, :, 1]; tx = V[BT][:, :, 0]; tz = V[BT][:, :, 2]
    neck = J["neck01____head"]; dn = np.linalg.norm(V[BT] - neck, axis=2)
    def pick(regions, cond=None):
        ok = np.isin(tv, list(regions)).all(1)
        if cond is not None: ok &= cond
        return BT[ok]
    sleeves = sp.get("sleeves", "long"); arm_r = {"upperarm"} | ({"forearm"} if sleeves == "long" else set())
    if sp.get("top"):
        neckline = (dn > sp.get("neckR", .75)).all(1) & ~((tz > .3).all(1) & (np.abs(tx) < sp.get("vneck", 0)).all(1) & (ty > neck[1] - 1.4).all(1))
        rootY = J["root____head"][1]; cond = neckline & (ty > rootY + sp.get("hem", .1 if sp.get("cardigan") else -.6)).all(1)
        if sleeves == "short": cond &= ~np.array([_lowhalf(V, t, J, 0) if "upperarm" in set(r) else False for t, r in zip(BT, tv)])
        if sleeves == "long" and sp.get("rolled"): cond &= ~np.array([_past(V, t, J, sp["rolled"]) if "forearm" in set(r) else False for t, r in zip(BT, tv)])
        parts.append(_sub(P, pick({"torso", "neck", "hips", "thigh"} | arm_r | ({"forearm"} if sleeves == "long" else set()), cond), hexrgb(sp["top"]), "top", .095, 60))
    if sp.get("cardigan"):
        opening = (tz > .2).all(1) & (np.abs(tx) < sp.get("opening", .5)).all(1)
        cond = (dn > .82).all(1) & ~opening & (ty > J["root____head"][1] + sp.get("knitHem", -.75)).all(1)
        if sp.get("rolled"): cond &= ~np.array([_past(V, t, J, sp["rolled"]) if "forearm" in set(r) else False for t, r in zip(BT, tv)])
        parts.append(_sub(P, pick({"torso", "neck", "hips", "thigh", "upperarm", "forearm"}, cond), hexrgb(sp["cardigan"]), "knit", .2, 80))
    if sp.get("bottom"):
        cond = (ty < J["spine04____head"][1] + .2).all(1) & ((ty > J["lowerleg01.L____head"][1] + 1.2).all(1) if sp.get("shorts") else True)
        bt_ = pick({"torso", "hips", "thigh"} | ({"shin"} if not sp.get("shorts") else set()), cond); mb = _sub(P, bt_, hexrgb(sp["bottom"]), "bottom", .05, 25)
        if sp.get("loose", 1) and not sp.get("shorts"):   # straight-leg trousers: more ease below the hips
            u = np.unique(bt_); y = V[u][:, 1]; hipy = J["upperleg01.L____head"][1]; k = np.clip((hipy - 1.3 - y) / 2.2, 0, 1) * sp.get("loose", 1)
            nb = _vn(mb.vertices, np.searchsorted(u, bt_)); mb.vertices = mb.vertices + nb * (.22 * k ** .7)[:, None]
        parts.append(mb)
    if sp.get("skirt"): parts.append(_sub(P, _tris(F, groups["helper-skirt"]), hexrgb(sp["skirt"]), "skirt", .05))
    ankle = np.array([min(J["foot.L____head"][1], J["foot.R____head"][1])]) + .35
    for side in ("L", "R"):   # shoes: a smooth hull around each foot below the ankle
        fv = np.nonzero((VR == "foot") & np.char.endswith(dom.astype(str), side) & (V[:, 1] < ankle[0] - .1))[0]
        if len(fv) < 10: continue
        h = trimesh.convex.convex_hull(P[fv] + 0); h = h.subdivide_loop(2); trimesh.smoothing.filter_taubin(h, iterations=10)
        c = h.vertices.mean(0); h.vertices = c + (h.vertices - c) * [1.08, 1.0, 1.06]; h.vertices[:, 1] = np.maximum(h.vertices[:, 1], P[fv][:, 1].min() - .05)
        col = np.tile(hexrgb(sp.get("shoes", "#1c1f22")), (len(h.vertices), 1)); low = h.vertices[:, 1] < P[fv][:, 1].min() + .12; col[low] = hexrgb(sp.get("sole", "#d9d4cc"))
        h.visual = trimesh.visual.ColorVisuals(h, vertex_colors=np.c_[lin(col), np.full(len(col), 255)].astype(np.uint8)); h.metadata["name"] = "shoes"; parts.append(h)
    # ---- hair: a shell over the scalp, grown from the body's own head vertices
    hs = sp.get("hair", "short"); hc = hexrgb(sp.get("hairCol", "#16100d")); wrapc = hexrgb(sp.get("wrap", "#2D919C"))
    if hs != "none":
        eyeY = (eL[1] + eR[1]) / 2; hy = J["head____head"][1]; z = V[:, 2]
        front = np.clip((z - (-.2)) / 1.0, 0, 1); yth = (eyeY + sp.get("hairline", .55)) * front + (hy + .15) * (1 - front)
        side = np.clip((np.abs(V[:, 0]) - .5) / .3, 0, 1) * (z < .9); yth = yth * (1 - side * .55) + (eyeY + .3) * side * .55
        if hs == "wrap": yth = yth + .15 * front
        if hs == "bob": yth = yth - .9 * side * (z < .5)
        edge = np.clip((V[:, 1] - yth) / .28, 0, 1); mask = (VR == "head") & (V[:, 1] > yth - .06) & ~lips
        bt = _tris(F, groups["body"]); keep = mask[bt].sum(1) >= 2; T = bt[keep]
        # darken the scalp skin under the hair so the hairline stays soft
        skinmask = np.clip((V[:, 1] - yth + .1) / .2, 0, 1) * (VR == "head"); parts[0] = _sub(P, _tris(F, groups["body"]), skin * (1 - .6 * skinmask[:, None]) + (hc if hs != "wrap" else skin) * (.6 * skinmask[:, None]), "skin")
        thick = {"short": .07, "bun": .08, "braids": .09, "afro": .12, "puffs": .07, "wrap": .2, "bob": .1}[hs]
        m = _sub(P, T, hc if hs != "wrap" else wrapc, "hair" if hs != "wrap" else "wrap", 0)
        used = np.unique(T); nrm = _vn(P, T)[used]; m.vertices = m.vertices + nrm * (thick * (.12 + .88 * edge[used]))[:, None]
        drape(m, P[used], nrm, thick * .5, 12, .2, 14)
        HM = Gm["head"] @ np.linalg.inv(B["head"]); hcen = J["head____head"] * .45 + J["head____tail"] * .55; hp = (HM @ np.r_[hcen, 1])[:3]
        if hs in ("afro", "wrap", "bob"):
            d = m.vertices - hp; r = np.linalg.norm(d, axis=1, keepdims=True)
            if hs == "bob": side = np.clip(1 - np.abs(d[:, 1:2] / r - .1) * 1.3, 0, 1); m.vertices = hp + d * (1 + .16 * side)
            else: up = np.clip(d[:, 1:2] / r + .35, 0, 1.2); m.vertices = hp + d * (1 + (.3 if hs == "afro" else .26) * up)
        parts.append(m)
        spots = {"bun": [(np.array([0, .35, -.95]), .5)], "puffs": [(np.array([.8, .55, -.25]), .42), (np.array([-.8, .55, -.25]), .42)], "wrap": [(np.array([0, 1.25, -.15]), .75), (np.array([.25, 1.05, .45]), .45)]}.get(hs, [])
        for off, rad in spots:
            c = (HM @ np.r_[hcen + off, 1])[:3]; s_ = trimesh.creation.icosphere(3, rad); s_.vertices += c
            col = hc if hs != "wrap" else wrapc; s_.visual = trimesh.visual.ColorVisuals(s_, vertex_colors=np.tile(np.r_[lin(col), 255].astype(np.uint8), (len(s_.vertices), 1))); s_.metadata["name"] = "hair" if hs != "wrap" else "wrap"; parts.append(s_)
    # ---- metres, feet on the floor, centred on the root
    sc = trimesh.Scene(); y0 = min(p.vertices[:, 1].min() for p in parts if p.metadata["name"] in ("skin", "shoes"))
    root = (Gm["root"] @ np.r_[0, 0, 0, 1])[:3]
    for i, p in enumerate(parts):
        p.vertices = (p.vertices - [root[0], y0, root[2]]) * .1; nm = f'{p.metadata["name"]}_{i}'; sc.add_geometry(p, node_name=nm, geom_name=nm)
    sc.export(path)
    # joints for props (posed, metres)
    pj = {k: (((Gm[k] @ np.r_[0, 0, 0, 1])[:3] - [root[0], y0, root[2]]) * .1).round(4).tolist() for k in ("head", "wrist.L", "wrist.R", "finger2-3.L", "finger2-3.R", "finger1-3.R", "finger1-3.L")}
    pj.update({k + "_tip": ((((Gm[k] @ np.linalg.inv(B[k])) @ np.r_[J[BONES[k]["tail"]], 1])[:3] - [root[0], y0, root[2]]) * .1).round(4).tolist() for k in ("finger2-3.L", "finger2-3.R", "finger1-3.L", "finger1-3.R")})
    pj["wristM.L"] = (Gm["wrist.L"][:3, :3]).round(4).tolist(); pj["wristM.R"] = (Gm["wrist.R"][:3, :3]).round(4).tolist()
    json.dump(pj, open(path.replace(".glb", ".json"), "w")); return path
def _past(V, f, J, frac):   # forearm face nearer the wrist than frac of the forearm length
    side = "L" if V[f][:, 0].mean() > 0 else "R"; e = J[f"lowerarm01.{side}____head"]; w = J[f"wrist.{side}____head"]
    u = ((V[f].mean(0) - e) @ (w - e)) / ((w - e) @ (w - e)); return u > frac
def _lowhalf(V, f, J, _):
    side = "L" if V[f][:, 0].mean() > 0 else "R"; s = J[f"upperarm01.{side}____head"]; e = J[f"lowerarm01.{side}____head"]
    u = ((V[f].mean(0) - s) @ (e - s)) / ((e - s) @ (e - s)); return u > .45
