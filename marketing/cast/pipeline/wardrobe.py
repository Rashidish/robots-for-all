# Make an everyday variant of an asset-pack outfit: recolour its top and/or bottom, drop old logos and trims, keep the fabric's knit and weave.
# usage: wardrobe.py SUIT VARIANT top=<colour|keep> bottom=<colour|keep|darkdenim|lightdenim> [pattern=1]
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import sys, os, json, shutil, uuid, glob, cv2, numpy as np
PACK = PACK_DIR + "/clothes"; SUIT, VAR = sys.argv[1], sys.argv[2]; A = dict(a.split("=") for a in sys.argv[3:])
CAL = json.load(open(HERE + "/palette_cal.json")); info = json.load(open(HERE + f"/{SUIT}.json")); L = np.load(HERE + f"/{SUIT}.npy")
src = os.path.join(PACK, SUIT); name = f"{SUIT}_{VAR}"; dst = os.path.join(PACK, name); os.makedirs(dst, exist_ok=True)
for f in os.listdir(src):
    if f.endswith(".orig") or f.endswith(".thumb"): continue
    nf = f.replace(SUIT, name)
    if f.endswith((".mhclo", ".mhmat")):
        t = open(os.path.join(src, f), encoding="utf-8", errors="ignore").read().replace(SUIT, name)
        t = "\n".join(("uuid " + str(uuid.uuid4())) if ln.startswith("uuid ") else ln for ln in t.split("\n")); open(os.path.join(dst, nf), "w").write(t)
    elif "diffuse" not in f: shutil.copy(os.path.join(src, f), os.path.join(dst, nf))
dpath = glob.glob(os.path.join(src, "*diffuse*.png"))[0]; orig = dpath + ".orig" if os.path.exists(dpath + ".orig") else dpath
im = cv2.imread(orig).astype(np.float32); hsv = cv2.cvtColor(im.astype(np.uint8), cv2.COLOR_BGR2HSV); gray = cv2.cvtColor(im.astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32)
aof = glob.glob(os.path.join(src, "*_ao.png")); ao = cv2.resize(cv2.imread(aof[0], 0), (L.shape[1], L.shape[0])).astype(np.float32) / 255 if aof else None
parts = sorted(info["parts"], key=lambda p: -p["faces"]); top = max(parts, key=lambda p: p["z"]); bottoms = [p for p in parts if p["id"] != top["id"]]
def bgr(c): v = CAL[c]; return np.array(v[::-1], np.float32)
def recolour(pid, colour, pattern):
    m = L == pid; g = gray[m] / np.median(gray[m]); s = hsv[..., 1][m]
    if pattern: g = np.clip(g, .55, 1.4)
    else: g = np.where((np.abs(g - 1) > .16) | (s > 70), 1.0, np.clip(g, .86, 1.12))   # knit only: old prints, logos, trims removed
    c = bgr(colour)[None, :] * g[:, None]
    if ao is not None: c = c / np.clip(np.median(ao[m]), .5, 1)
    im[m] = np.clip(c, 0, 255)
def clean_denim(pid, scale):
    m = (L == pid).astype(np.uint8); sub = im.astype(np.uint8); sh = cv2.cvtColor(sub, cv2.COLOR_BGR2HSV)
    rip = cv2.dilate(((m > 0) & (((sh[..., 1] < 70) & (sh[..., 2] > 175)) | ((sh[..., 0] >= 3) & (sh[..., 0] <= 28) & (sh[..., 1] > 110)))).astype(np.uint8) * 255, np.ones((9, 9), np.uint8))
    fixed = cv2.inpaint(sub, rip, 11, cv2.INPAINT_TELEA).astype(np.float32); im[m > 0] = fixed[m > 0] * scale
recolour(top["id"], A.get("top", "white"), A.get("pattern") == "1") if A.get("top", "white") != "keep" else None
for p in bottoms:
    b = A.get("bottom", "keep")
    if b in ("keep", "darkdenim", "lightdenim"): clean_denim(p["id"], {"keep": 1.0, "darkdenim": .62, "lightdenim": 1.12}[b])
    else: recolour(p["id"], b, False)
# bleed colours a few texels past each island so seams stay clean
mask = (L >= 0).astype(np.uint8); out = im.astype(np.uint8)
for _ in range(6):
    dil = cv2.dilate(out * mask[..., None], np.ones((3, 3), np.uint8)); grow = cv2.dilate(mask, np.ones((3, 3), np.uint8)); new = (grow > 0) & (mask == 0); out[new] = dil[new]; mask = grow
cv2.imwrite(os.path.join(dst, os.path.basename(dpath).replace(SUIT, name)), out); cv2.imwrite(f"/tmp/w_{name}.jpg", cv2.resize(out, (400, 400))); print("made", name)
