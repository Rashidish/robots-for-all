# Robots For All jersey: paint the design in body space and write it into the shirt's texture
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import numpy as np, cv2, sys
from scipy.spatial import cKDTree
d = np.load(sys.argv[3] if len(sys.argv) > 3 else "posmap.npz"); P, N, M, B = d["P"], d["N"], d["M"] > 0, d["B"]
tex = sys.argv[1]; out = sys.argv[2]
base = cv2.imread(tex); R = M.shape[0]
if base.shape[0] != R: base = cv2.resize(base, (R, R), interpolation=cv2.INTER_CUBIC)
aomap = cv2.imread(sys.argv[4], cv2.IMREAD_GRAYSCALE) if len(sys.argv) > 4 else None
def hexc(h): h = h.lstrip("#"); return np.array([int(h[4:6], 16), int(h[2:4], 16), int(h[0:2], 16)], np.float32)  # BGR
import json; CAL = json.load(open("calibrated_std.json"))      # colours tuned to render at true brand values under the approved lighting
def rgb(v): return np.array(v[::-1], np.float32)
PETROL, BANNER, INK, TINT, WHITE, GOLD = rgb(CAL["petrol"]), rgb(CAL["banner"]), rgb(CAL["ink"]), rgb(CAL["tint"]), rgb(CAL["white"]), rgb(CAL["gold"])
PANEL = GOLD                                            # lower panel: brand gold (was ink)
idx = np.nonzero(M); p = P[idx].copy(); n = N[idx]
REF = dict(x0=-.2833, x1=.2797, z0=.9065, z1=1.4264)                      # Thandi's shirt frame: the design was laid out on her
px0, px1, pz0, pz1 = p[:, 0].min(), p[:, 0].max(), p[:, 2].min(), p[:, 2].max()
sx = (REF["x1"] - REF["x0"]) / (px1 - px0); sz = (REF["z1"] - REF["z0"]) / (pz1 - pz0)
def norm(q): q = q.copy(); q[:, 0] = q[:, 0] * sx; q[:, 2] = REF["z0"] + (q[:, 2] - pz0) * sz; return q
p = norm(p); B = norm(B); x, y, z = p[:, 0], p[:, 1], p[:, 2]
print("frame scale x %.3f z %.3f" % (sx, sz))
def ss(e0, e1, v): t = np.clip((v - e0) / (e1 - e0), 0, 1); return t * t * (3 - 2 * t)
AA = .0010
# main sweep: ink below a curve rising from the wearer's left hip (+x) to the wearer's right shoulder (-x)
X = np.array([[1, .2, .04], [1, 0, 0], [1, -.22, .0484]]); c0, a, q = np.linalg.solve(X, [.985, 1.105, 1.345])
f = c0 + a * x + q * x * x; dd = z - f
col = np.where(dd[:, None] > 0, PETROL, PANEL).astype(np.float32)
blend = ss(-AA, AA, dd)[:, None]; col = PANEL * (1 - blend) + PETROL * blend
ncomp, lab = cv2.connectedComponents(M.astype(np.uint8)); li = lab[idx]; sleeve_isl = np.zeros(len(x), np.float32)
for c in range(1, ncomp):
    sel = li == c
    if sel.sum() > 2000 and np.median(np.abs(x[sel])) > .2 and np.median(z[sel]) > 1.12: sleeve_isl[sel] = 1
slv = np.maximum(ss(.172, .192, np.abs(x)) * ss(1.12, 1.16, z), sleeve_isl)[:, None]   # sleeves stay petrol
col = col * (1 - slv) + PETROL * slv
def band(lo, hi, taper, colr):
    global col
    th_lo, th_hi = lo * taper, hi * taper
    m = (ss(th_lo - AA, th_lo + AA, dd) * (1 - ss(th_hi - AA, th_hi + AA, dd)) * (taper > .05) * (1 - slv[:, 0]))[:, None]
    col = col * (1 - m) + colr * m
t1 = np.clip((.21 - x) / .22, 0, 1) ** .8 * np.clip((x + .30) / .12, 0, 1)        # swoosh widens toward the shoulder
band(.010, .030, t1, BANNER)
t2 = np.clip((.12 - x) / .25, 0, 1) * np.clip((x + .30) / .14, 0, 1)
band(.040, .047, t2, TINT)
# small lower sweep near the wearer's right hip (-x), inside the ink
g = .905 + (-.05 - x) * 1.05; e = z - g; side = np.clip((-.02 - x) / .06, 0, 1) * np.clip((x + .26) / .03, 0, 1)
for lo, hi, cc in ((-.007, .007, PETROL), (.016, .021, BANNER)):
    m = (ss(lo - AA, lo + AA, e) * (1 - ss(hi - AA, hi + AA, e)) * side)[:, None]; col = col * (1 - m) + cc * m
# collar and cuffs in ink, from distance to the neck and sleeve openings
neck = B[(B[:, 2] > 1.33) & (np.abs(B[:, 0]) < .14)]; sleeve = B[(np.abs(B[:, 0]) > .17) & (B[:, 2] > 1.12)]
print("boundary: neck", len(neck), "sleeve", len(sleeve), "hem", int((B[:, 2] < .97).sum()))
dn = cKDTree(neck).query(p)[0]; dsl = cKDTree(sleeve).query(p)[0]
cm = np.maximum(1 - ss(.020 - AA, .020 + AA, dn), 1 - ss(.016 - AA, .016 + AA, dsl))[:, None]
inner = np.maximum(1 - ss(.0275, .0290, dn), 0) * (1 - cm[:, 0])          # thin banner piping under the collar
col = col * (1 - cm) + INK * cm; col = col * (1 - inner[:, None]) + BANNER * inner[:, None]
# prints: round badge on the wearer's left chest, "From Cardboard to Innovation" across the upper back; ink sits in the knit
def rgba(path, blur):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED).astype(np.float32)
    im[..., :3] *= im[..., 3:4] / 255.; im = cv2.GaussianBlur(im, (0, 0), blur)      # premultiplied, slightly soft edge like real print
    return im
badge = rgba("badge.png", 2.2); back_t = rgba("back_text.png", 2.2)
printa = np.zeros(len(x), np.float32)
def place(img, cx, cz, width, mirror, sel):
    global col
    h, w = img.shape[:2]; height = width * h / w
    u = ((-x if mirror else x) - (cx - width / 2)) / width; v = ((cz + height / 2) - z) / height
    ok = sel & (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
    mx = (u[ok] * (w - 1)).astype(np.float32).reshape(-1, 1); my = (v[ok] * (h - 1)).astype(np.float32).reshape(-1, 1)
    px = np.concatenate([cv2.remap(img, mx[i:i + 30000], my[i:i + 30000], cv2.INTER_LINEAR).reshape(-1, 4) for i in range(0, len(mx), 30000)]) if len(mx) else np.zeros((0, 4), np.float32)
    a = (px[:, 3:4] / 255.) * .94; rgbp = px[:, :3] / np.maximum(px[:, 3:4] / 255., 1e-3)      # 94% ink cover: a little fabric shows through
    # print colours (white and gold chip) go through the same calibration as the fabric
    rgbp = np.where(rgbp.mean(1, keepdims=True) > 200, WHITE, rgbp * (WHITE / 255.))
    col[ok] = col[ok] * (1 - a) + rgbp * a; printa[ok] = np.maximum(printa[ok], a[:, 0])
front = (y < 0) & (n[:, 1] < -.25); back = (y > -.02) & (n[:, 1] > .25)
place(badge, float(sys.argv[5]) if len(sys.argv) > 5 else .088, 1.272, .088, False, front)
place(back_t, 0.0, 1.300, .27, True, back)
# keep the knit: modulate by the fabric's own luminance
bh = cv2.cvtColor(base, cv2.COLOR_BGR2HSV)[idx]; L = cv2.cvtColor(base, cv2.COLOR_BGR2GRAY).astype(np.float32)[idx]; L = L / np.median(L)
L = np.where((np.abs(L - 1) > .16) | (bh[:, 1] > 60), 1.0, np.clip(L, .86, 1.12))   # keep the knit, drop old logos and trims
L = (1 + (L - 1) * (1 - .45 * printa))[:, None]                    # knit still shows through the ink, a little less
if aomap is not None:                                              # the material multiplies by its AO map: divide it out so colours land on target
    ao = cv2.resize(aomap, (R, R)).astype(np.float32)[idx] / 255.; col = col / np.clip(np.median(ao), .5, 1)
res = base.copy(); res[idx] = np.clip(col * L, 0, 255).astype(np.uint8)
# bleed 3 px past the islands so seams don't show
sm = M.astype(np.uint8); img = res.copy()
for _ in range(9):
    dil = cv2.dilate(img * sm[..., None], np.ones((3, 3), np.uint8)); grow = cv2.dilate(sm, np.ones((3, 3), np.uint8))
    new = (grow > 0) & (sm == 0); img[new] = dil[new]; sm = grow
cv2.imwrite(out, img); cv2.imwrite("/tmp/jersey_tex.jpg", cv2.resize(img, (1024, 1024)))
pm = np.zeros((R, R), np.uint8); pm[idx] = (printa * 255).astype(np.uint8); cv2.imwrite(out.replace(".png", "_print.png"), pm)
