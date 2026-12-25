import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import json, subprocess, numpy as np, cv2, sys
T = {"petrol": "087E8B", "banner": "2D919C", "ink": "1E2A2C", "tint": "74B9BD", "white": "F2F4F4", "gold": "F7C11A"}
def s2l(c): c = np.asarray(c) / 255.; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def l2s(c): c = np.clip(c, 0, 1); return 255 * np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
tgt = {k: s2l([int(v[i:i + 2], 16) for i in (0, 2, 4)]) for k, v in T.items()}
alb = {k: v.copy() for k, v in tgt.items()}; ks = list(T)
import os
for it in range(5):
    if os.path.exists("/tmp/sw.png"): os.remove("/tmp/sw.png")
    subprocess.run([BLENDER_PY, "swatch.py", json.dumps([list(map(float, alb[k])) for k in ks]), "/tmp/sw.png", ".12", ".26", ".22", "Standard"], capture_output=True)
    im = cv2.imread("/tmp/sw.png")[..., ::-1]
    for i, k in enumerate(ks):
        got = s2l(np.median(im[12:28, i * 40 + 12:i * 40 + 28].reshape(-1, 3), 0))
        alb[k] = np.clip(alb[k] * (tgt[k] / np.maximum(got, 1e-4)) ** .9, .0005, .9)
        if it == 4 or it == 0: print(it, k, "got", np.round(l2s(got)).astype(int), "target", np.round(l2s(tgt[k])).astype(int))
json.dump({k: [int(round(x)) for x in l2s(alb[k])] for k in ks}, open("calibrated_std.json", "w")); print(json.load(open("calibrated_std.json")))
