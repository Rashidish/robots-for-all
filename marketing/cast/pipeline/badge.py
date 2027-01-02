# Left-chest badge: two half-circle arcs, "Robots For All" curved inside the top arc, robot mark in the centre. White print on petrol.
import os as _os
HERE = _os.path.dirname(_os.path.abspath(__file__))
PACK_DIR = _os.environ.get("MH_PACK", _os.path.join(HERE, "mhpack"))
BLENDER_PY = _os.environ.get("BLENDER_PY", "python")
WORK = _os.environ.get("CAST_WORK", _os.path.join(HERE, "work"))
from PIL import Image, ImageDraw, ImageFont
import numpy as np, math
S = 2400; C = S / 2; W = (255, 255, 255, 255)
img = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(img)
R, sw = 1130, 30
for a0, a1 in ((200, 340), (20, 160)):           # PIL angles: 0 = 3 o'clock, clockwise; top arc 200-340, bottom 20-160
    d.arc([C - R, C - R, C + R, C + R], a0, a1, fill=W, width=sw)
font = ImageFont.truetype("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", 205)
text = "Robots For All"; rt = 905                    # baseline radius
widths = [font.getlength(ch) for ch in text]; track = 10; total = sum(widths) + track * (len(text) - 1)
ang = -math.pi / 2 - (total / rt) / 2              # start angle (screen coords, y down), centred on 12 o'clock
for ch, w in zip(text, widths):
    mid = ang + (w / 2) / rt
    g = Image.new("RGBA", (400, 400), (0, 0, 0, 0)); gd = ImageDraw.Draw(g); gd.text((200, 200), ch, font=font, fill=W, anchor="ms")
    g = g.rotate(-math.degrees(mid + math.pi / 2), resample=Image.BICUBIC, center=(200, 200))
    x, y = C + rt * math.cos(mid), C + rt * math.sin(mid)
    img.alpha_composite(g, (int(x - 200), int(y - 200)))
    ang += (w + track) / rt
# robot mark (top part of the stacked logo, unchanged)
st = Image.open("stacked_t.png").convert("RGBA"); a = np.array(st)[..., 3]
rows = np.nonzero(a.max(1) > 0)[0]; gaps = np.nonzero(np.diff(rows) > 20)[0]
markbot = rows[gaps[0]] if len(gaps) else int(st.height * .7)
mark = st.crop((0, rows[0], st.width, markbot + 1)); bb = mark.getbbox(); mark = mark.crop(bb)
mh = 1120; mark = mark.resize((int(mark.width * mh / mark.height), mh), Image.LANCZOS)
img.alpha_composite(mark, (int(C - mark.width / 2), int(C + 90 - mh / 2)))
img.save("badge.png"); Image.new("RGBA", img.size, (8, 126, 139, 255)).copy().save("/tmp/_bg.png")
bg = Image.new("RGBA", img.size, (8, 126, 139, 255)); bg.alpha_composite(img); bg.convert("RGB").resize((600, 600), Image.LANCZOS).save("/tmp/badge_prev.png")
# back text
f2 = ImageFont.truetype("/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf", 300); t2 = "From Cardboard to Innovation"
w2 = int(f2.getlength(t2)) + 80; b2 = Image.new("RGBA", (w2, 420), (0, 0, 0, 0)); ImageDraw.Draw(b2).text((40, 320), t2, font=f2, fill=W, anchor="ls")
b2 = b2.crop(b2.getbbox()); b2.save("back_text.png"); print("mark", mark.size, "back", b2.size)
