import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
import cv2, numpy as np, sys
p = sys.argv[1]; im = cv2.imread(p + ".orig"); hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
orange = (hsv[..., 0] >= 3) & (hsv[..., 0] <= 28) & (hsv[..., 1] > 70) & (hsv[..., 2] > 70)
orange = cv2.dilate(orange.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
shirt = (hsv[:850, :, 0] > 100) & (hsv[:850, :, 0] < 120) & (hsv[:850, :, 1] > 120)
bh, bs, bv = [np.median(hsv[:850][..., i][shirt]) for i in range(3)]
out = hsv.copy(); out[..., 0][orange] = bh; out[..., 1][orange] = bs
lv = hsv[..., 2].astype(np.float32); out[..., 2][orange] = np.clip(bv + (lv[orange] - lv[orange].mean()) * .3, 0, 255)
res = cv2.cvtColor(out, cv2.COLOR_HSV2BGR)
# logo: feathered copy of plain fabric from inside the same panel
cx, cy, r = 1620, 495, 130; sx = cx - 300
src = res[cy - r:cy + r, sx - r:sx + r].astype(np.float32)
m = np.zeros((2 * r, 2 * r), np.float32); cv2.circle(m, (r, r), r - 14, 1, -1); m = cv2.GaussianBlur(m, (0, 0), 6)[..., None]
dst = res[cy - r:cy + r, cx - r:cx + r].astype(np.float32)
res[cy - r:cy + r, cx - r:cx + r] = (src * m + dst * (1 - m)).astype(np.uint8)
x0, y0, x1, y1 = 1420, 290, 1820, 700
sub = cv2.cvtColor(res[y0:y1, x0:x1], cv2.COLOR_BGR2HSV); ring = ((sub[..., 1] < 120) & (sub[..., 2] > 95)).astype(np.uint8) * 255
mk = np.zeros(im.shape[:2], np.uint8); mk[y0:y1, x0:x1] = cv2.dilate(ring, np.ones((11, 11), np.uint8)); res = cv2.inpaint(res, mk, 11, cv2.INPAINT_TELEA)
# jeans rips
J = res[850:, :1500].copy(); jh = cv2.cvtColor(J, cv2.COLOR_BGR2HSV)
bgm = (jh[..., 1] < 14) & (np.abs(jh[..., 2].astype(int) - 205) < 14)
island = cv2.erode((~bgm).astype(np.uint8), np.ones((15, 15), np.uint8)) > 0
rip = cv2.dilate((island & (jh[..., 1] < 70) & (jh[..., 2] > 175)).astype(np.uint8) * 255, np.ones((9, 9), np.uint8))
res[850:, :1500] = cv2.inpaint(J, rip, 13, cv2.INPAINT_TELEA)
cv2.imwrite(p, res); cv2.imwrite("/tmp/tee4.jpg", cv2.resize(res[100:900, 1050:2048], None, fx=.4, fy=.4))
