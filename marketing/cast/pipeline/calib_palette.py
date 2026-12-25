import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import json, subprocess, numpy as np, cv2, os
P = {"navy": "2B3A55", "burgundy": "6E2532", "olive": "5B6B3A", "charcoal": "3A3F44", "white": "E9E9E6", "lilac": "8D7BA8", "forest": "2F5D46",
     "sky": "7FA7C9", "cream": "E3D8C1", "khaki": "A8946B", "brick": "9C3D35", "grey": "8A8F94", "plum": "5A3550", "mauve": "B07C8E", "black": "26282A", "stone": "C9C1B3"}
def s2l(c): c = np.asarray(c) / 255.; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def l2s(c): c = np.clip(c, 0, 1); return 255 * np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
ks = list(P); tgt = {k: s2l([int(P[k][i:i + 2], 16) for i in (0, 2, 4)]) for k in ks}; alb = {k: v.copy() for k, v in tgt.items()}
for it in range(5):
    if os.path.exists("/tmp/sp.png"): os.remove("/tmp/sp.png")
    subprocess.run([BLENDER_PY, "swatch.py", json.dumps([list(map(float, alb[k])) for k in ks]), "/tmp/sp.png", ".12", ".26", ".22", "Standard"], capture_output=True)
    im = cv2.imread("/tmp/sp.png")[..., ::-1]
    for i, k in enumerate(ks):
        got = s2l(np.median(im[12:28, i * 40 + 12:i * 40 + 28].reshape(-1, 3), 0)); alb[k] = np.clip(alb[k] * (tgt[k] / np.maximum(got, 1e-4)) ** .9, .0005, .9)
json.dump({k: [int(round(x)) for x in l2s(alb[k])] for k in ks}, open(HERE + "/palette_cal.json", "w")); print("err", max(float(np.abs(l2s(s2l(np.median(im[12:28, i*40+12:i*40+28].reshape(-1,3),0))) - l2s(tgt[k])).max()) for i, k in enumerate(ks)))
