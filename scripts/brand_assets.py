"""Derive web/PWA/PDF logo files from the untouched master image.
Only the area outside the blue disc is made transparent; the artwork is never redrawn."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent
master = Image.open(root / "assets/branding/easyswift-logo-master.jpg").convert("RGB")
a = np.asarray(master).astype(int)
blue = (abs(a[..., 0] - 53) < 14) & (abs(a[..., 1] - 86) < 14) & (abs(a[..., 2] - 158) < 16)
# the disc edge, measured on rows/columns that are mostly brand blue
rows = np.where(blue.sum(1) > 60)[0]
cols = np.where(blue.sum(0) > 60)[0]
x0, x1, y0, y1 = cols[0], cols[-1], rows[0], rows[-1]
cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
r = max(x1 - x0, y1 - y0) / 2 - 1.5
print("disc", cx, cy, r)

def dominant(mask):
    px = a[mask]
    return "#%02X%02X%02X" % tuple(np.median(px, axis=0).astype(int))

yy, xx = np.mgrid[0:a.shape[0], 0:a.shape[1]]
inside = (xx - cx) ** 2 + (yy - cy) ** 2 < (r - 4) ** 2
gold = inside & (a[..., 0] > 220) & (a[..., 2] < 120)
white = inside & (a.min(2) > 245)
print("blue", dominant(blue & inside), "gold", dominant(gold), "white", dominant(white))

S = 4
box = (cx - r, cy - r, cx + r, cy + r)
disc = master.crop(tuple(int(round(v)) for v in box)).convert("RGBA")
m = Image.new("L", (disc.width * S, disc.height * S), 0)
ImageDraw.Draw(m).ellipse((0, 0, m.width - 1, m.height - 1), fill=255)
disc.putalpha(m.resize(disc.size, Image.LANCZOS))
out = root / "apps/web/public/brand"
out.mkdir(parents=True, exist_ok=True)
for n in (32, 64, 180, 192, 512):
    disc.resize((n, n), Image.LANCZOS).save(out / f"logo-{n}.png", optimize=True)
disc.resize((512, 512), Image.LANCZOS).save(out / "logo-512.webp", quality=90)
bg = tuple(np.median(a[blue & inside], axis=0).astype(int))
def on_blue(w, h, d):
    im = Image.new("RGB", (w, h), bg)
    l = disc.resize((d, d), Image.LANCZOS)
    im.paste(l, ((w - d) // 2, (h - d) // 2), l)
    return im
on_blue(512, 512, 512).save(out / "maskable-512.png", optimize=True)
on_blue(180, 180, 180).save(out / "apple-touch-icon.png", optimize=True)
on_blue(1200, 630, 620).save(out / "social.png", optimize=True)
disc.resize((48, 48), Image.LANCZOS).save(root / "apps/web/public/favicon.ico", sizes=[(16, 16), (32, 32), (48, 48)])
