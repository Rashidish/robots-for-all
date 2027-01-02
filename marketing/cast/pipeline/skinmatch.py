# Match a person's skin under the Standard (true-colour) lighting to its look under the approved AgX lighting, by adjusting the skin texture.
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import subprocess, numpy as np, cv2, sys, os, shutil
S = sys.argv[1]; PERSON = sys.argv[2].split(); TAG = sys.argv[3]
if not os.path.exists(S + ".orig"): shutil.copy(S, S + ".orig")
COMMON = PERSON + ["hx=.2", "hy=-.03", "hz=.02", "wx=0", "wz=-60", "sim=0", "border=face"]
def render(out, extra):
    subprocess.run([BLENDER_PY, "turnaround.py", out, PACK_DIR + "", "32", "2400", "900"] + COMMON + extra, capture_output=True, cwd=HERE)
    return cv2.imread(out).astype(np.float32)
def s2l(c): c = c / 255.; return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)
def l2s(c): c = np.clip(c, 0, 1); return 255 * np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
o = s2l(cv2.imread(S + ".orig").astype(np.float32)); cv2.imwrite(S, cv2.imread(S + ".orig"))
ref = render(f"/tmp/{TAG}_agx.png", ["view=AgX", "look=AgX - Medium High Contrast", "light=.72", "world=.42"])
hsv = cv2.cvtColor(ref.astype(np.uint8), cv2.COLOR_BGR2HSV)
skin = (hsv[..., 1] > 30) & (hsv[..., 2] > 70) & ((hsv[..., 0] < 25) | (hsv[..., 0] > 165))
hh, ww = skin.shape; box = np.zeros_like(skin); box[int(hh * .38):int(hh * .72), int(ww * .33):int(ww * .67)] = True; skin &= box   # centre of the face only (no hair)
STD = ["view=Standard", "light=.26", "world=.22", "cyc=.96"]; gain = np.ones(3)
def write(gain):
    g = o * gain; L = g.mean(2, keepdims=True); T = np.median(L) * 1.35          # soften the lightest areas (palms) so they don't go pale or pink
    Lc = np.where(L > T, T + (L - T) * .3, L); out = g * (Lc / np.maximum(L, 1e-5))
    hue = np.median(g.reshape(-1, 3), 0); hue = hue / hue.mean(); w = np.clip((L - T) / T, 0, 1) * .6
    out = out * (1 - w) + (out.mean(2, keepdims=True) * hue) * w; cv2.imwrite(S, l2s(out).astype(np.uint8))
for it in range(3):
    got = render(f"/tmp/{TAG}_std.png", STD)
    r = np.median(s2l(ref[skin]), 0) / np.maximum(np.median(s2l(got[skin]), 0), 1e-4)
    print(it, "ref", np.median(ref[skin], 0)[::-1].astype(int), "std", np.median(got[skin], 0)[::-1].astype(int))
    gain *= r ** .95; write(gain)
got = render(f"/tmp/{TAG}_std.png", STD); print("final", np.median(got[skin], 0)[::-1].astype(int), "ref", np.median(ref[skin], 0)[::-1].astype(int), "skin px", int(skin.sum()))
cv2.imwrite(f"/tmp/{TAG}_cmp.png", np.hstack([ref, got]).astype(np.uint8))
