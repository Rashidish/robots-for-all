import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import cv2, numpy as np
H, AY = 900, 862
def tile_front(name, W):
    im = cv2.imread(WORK + f"/cast_front/{name}.png"); px, py = 300, 450 + .945 * .990 * 439.0
    return cv2.warpAffine(im, np.float32([[1, 0, W / 2 - px], [0, 1, AY - py]]), (W, H), borderMode=cv2.BORDER_REPLICATE)
def tile_turn(f, k, cz, W):
    im = cv2.imread(f); ow = 2.05 * k * 2400 / 900; px = 1200 + (-.475) * 2400 / ow; py = 450 + (.945 + cz) * .990 * 439.0 / k
    im2 = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_CUBIC); px *= k; py *= k
    t = cv2.warpAffine(im2, np.float32([[1, 0, W / 2 - px], [0, 1, AY - py]]), (W, H), borderMode=cv2.BORDER_REPLICATE)
    e = int(W * .13); t[:, :e] = t[:, e:e + 1]; t[:, -e:] = t[:, -e - 1:-e]; return t
TEAM = {"kagiso": ("kagiso_turn.png", 1.13, .12), "thandi": ("thandi_gold.png", 1.0, 0.0), "annelie": ("annelie_turn.png", 1.0, 0.0)}
REF = None
def tile(n, W):
    global REF
    t = (tile_turn(*TEAM[n], W) if n in TEAM else tile_front(n, W)).astype(np.float32)
    bg = np.median(np.concatenate([t[20:80, :int(W * .15)].reshape(-1, 3), t[20:80, -int(W * .15):].reshape(-1, 3)]), 0)
    if REF is None: REF = np.median(tile_front("sipho", 450)[20:80, :60].reshape(-1, 3).astype(np.float32), 0)
    return np.clip(t * (REF / np.maximum(bg, 1)), 0, 255)                          # same backdrop tone in every tile
def strip(names, widths, fade=40):
    out = tile(names[0], widths[0])
    for n, w in zip(names[1:], widths[1:]):
        t = tile(n, w); a = np.linspace(0, 1, fade)[None, :, None]
        seam = out[:, -fade:] * (1 - a) + t[:, :fade] * a; out = np.concatenate([out[:, :-fade], seam, t[:, fade:]], 1)
    return out.astype(np.uint8)
def W(n): return 520 if n in TEAM else (330 if n.startswith("k") else 450)
groups = {"Cast line-up 1 team": ["kagiso", "thandi", "annelie"], "Cast line-up 2 adults": ["johan", "pravesh", "lerato", "sipho"],
          "Cast line-up 3 adults": ["themba", "shireen", "faiek", "nomsa"], "Cast line-up 4 children": ["k1", "k2", "k3", "k4", "k5", "k6"],
          "Cast line-up 5 children": ["k7", "k8", "k9", "k10", "k11", "k12"]}
for title, names in groups.items(): cv2.imwrite(f"/mnt/user-data/outputs/{title}.png", strip(names, [W(n) for n in names]))
order = ["johan", "annelie", "pravesh", "lerato", "k1", "themba", "k2", "k3", "sipho", "kagiso", "thandi", "k4", "k5", "shireen", "k6", "faiek", "k7", "k8", "nomsa", "k9", "k10", "k11", "k12"]
full = strip(order, [520 if n in TEAM else (300 if n.startswith("k") else 380) for n in order]); cv2.imwrite("/mnt/user-data/outputs/Full cast overview.png", full); print(full.shape)
