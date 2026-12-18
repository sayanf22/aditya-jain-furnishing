# Builds the interactive room's cushion looks into public/demo/room/ from the client's room photo
# (intaractive_home/image.png, 1672x941) and the generated looks (scripts/room/generate-cushions.mjs).
# Method: the "room-photo-edits" Kiro skill (~/.kiro/skills/room-photo-edits/SKILL.md).
#   1. The raw is the sofa part of the photo (CROP, enlarged to 1280x720). It is aligned to the photo
#      (the model can shift a picture by a pixel or two; measured on the sofa, wall and curtains around
#      the cushions, not on the cushions) and scaled back down into the photo.
#   2. Only the four cushions come from it (a look re-covers the printed pair in front and the plain
#      pair behind): the client's own cutout of them (cushions-mask.png), plus wherever the new covers
#      reach past it, plus a 2 px margin, softened at the edge. Every other pixel stays the client's
#      own, so the sofa and the rest of the room never change when a look is picked.
#   3. The raw's exposure is matched to the photo, per colour channel, in a ring of sofa around the cushions.
#   4. Each look is a transparent layer over a fixed box around the cushions (LAYER), so the site lays it
#      over whichever curtain photo is shown. WebP at the photo widths 640, 960, 1280 and 1672, and a 96 px
#      swatch: the print with the plain fabric in its lower-right half (the site shows it as a circle).
#
#   python scripts/room/build-cushions.py [look ...]   (default: every look in LOOKS)
#   -> public/demo/room/cushions-<look>-<w>.webp, cushions-<look>-swatch.webp, cushions-mono-swatch.webp
#      .stock/room/cushions/final-<look>.png (the whole photo), cmp-<look>.png and edges-<look>.png (checks)
import os
import sys
sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np
from PIL import Image

SRC = "intaractive_home/image.png"
MASK = "scripts/room/cushions-mask.png"
RAW = ".stock/room/cushions"
OUT = "public/demo/room"
CROP = (409, 281, 1257, 758)  # as in cushion-request.py
LAYER = (494, 440, 1174, 598)  # x0, y0, x1, y1 in the photo: the box every cushion layer covers
WIDTHS = [640, 960, 1280, 1672]
# In the 1280x720 request space: the middle of the left printed cushion's face, and the upper, outer
# part of the plain cushion behind it (inside it, clear of the printed one).
SWATCH_PRINT = (344, 301, 440, 397)
SWATCH_PLAIN = (195, 285, 260, 350)
LOOKS = ["abstract", "jacobean", "floral", "kilim", "lines", "botanical"]  # the generated looks, in their order on the site after the client's own
SAME = {"kilim"}  # looks whose cushions behind are in the same print: their swatch is the print only

photo = cv2.imread(SRC).astype(np.float32)
H, W = photo.shape[:2]
assert (W, H) == (1672, 941)
old = cv2.imread(MASK, cv2.IMREAD_GRAYSCALE) > 127
x0, y0, x1, y1 = CROP
cw, ch = x1 - x0, y1 - y0
disk = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
grow = lambda m, r: cv2.dilate(m.astype(np.uint8), disk(r)) > 0
lx0, ly0, lx1, ly1 = LAYER


def align(raw):
    """The raw's shift against the photo (request space), from the area around the cushions only."""
    ref = cv2.imread(f"{RAW}/request-room.png").astype(np.float32)
    g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 1.0)
    keep = ~grow(cv2.resize(old[y0:y1, x0:x1].astype(np.uint8), (1280, 720), interpolation=cv2.INTER_NEAREST) > 0, 14)
    shifts = []
    for name, (a, b) in {"left": (0, 640), "right": (640, 1280)}.items():
        win = np.zeros((720, 1280), np.uint8)
        win[120:620, a:b] = 255
        win[~keep] = 0
        warp = np.eye(2, 3, dtype=np.float32)
        _, warp = cv2.findTransformECC(g(ref), g(raw), warp, cv2.MOTION_TRANSLATION, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), win, 1)
        shifts.append((name, float(warp[0, 2]), float(warp[1, 2])))
    print("   shift of the raw (request px):", ", ".join(f"{n} {dx:+.2f},{dy:+.2f}" for n, dx, dy in shifts))
    dx = float(np.mean([s[1] for s in shifts]))
    dy = float(np.mean([s[2] for s in shifts]))
    # ECC's warp maps the reference onto the raw; resample the raw back onto the reference.
    m = np.float32([[1, 0, dx], [0, 1, dy]])
    return cv2.warpAffine(raw, m, (1280, 720), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)


def save_webp(rgba, path, quality=88):
    Image.fromarray(rgba, "RGBA").save(path, "WEBP", quality=quality, method=6)


def layer_at(rgb, alpha, w):
    """The layer box at photo width w: premultiplied resize, so the soft edge keeps its colour."""
    box_rgb, box_a = rgb[ly0:ly1, lx0:lx1], alpha[ly0:ly1, lx0:lx1]
    if w != W:
        s = w / W
        size = (round((lx1 - lx0) * s), round((ly1 - ly0) * s))
        pre = cv2.resize(box_rgb * box_a[..., None], size, interpolation=cv2.INTER_AREA)
        box_a = cv2.resize(box_a, size, interpolation=cv2.INTER_AREA)
        box_rgb = np.where(box_a[..., None] > 1e-4, pre / np.maximum(box_a[..., None], 1e-4), 0)
    rgba = np.dstack([np.clip(box_rgb, 0, 255)[..., ::-1], box_a * 255]).round().astype(np.uint8)
    return rgba


def swatch(im, path, single=False):
    """96 px: the print, with the plain fabric in the lower-right half (anti-aliased diagonal), or the
    print only when the cushions behind are in it too."""
    take = lambda b: cv2.resize(im[b[1]:b[3], b[0]:b[2]].clip(0, 255).astype(np.uint8), (96, 96), interpolation=cv2.INTER_AREA if b[2] - b[0] >= 96 else cv2.INTER_CUBIC)
    p, q = take(SWATCH_PRINT).astype(np.float32), take(SWATCH_PLAIN).astype(np.float32)
    yy, xx = np.mgrid[0:384, 0:384]
    t = cv2.resize(((xx + yy) > 384).astype(np.float32), (96, 96), interpolation=cv2.INTER_AREA)[..., None] * (0 if single else 1)
    out = (p * (1 - t) + q * t).round().astype(np.uint8)
    Image.fromarray(cv2.cvtColor(out, cv2.COLOR_BGR2RGB)).save(path, "WEBP", quality=85, method=6)


def checks(look, out, alpha):
    """Side by side (original over new, 2x) and edge close-ups (4x: photo | new | where the layer starts)."""
    box = (495, 440, 1175, 600)
    z = lambda im, k, b: cv2.resize(im[b[1]:b[3], b[0]:b[2]], ((b[2] - b[0]) * k, (b[3] - b[1]) * k), interpolation=cv2.INTER_LANCZOS4)
    gap = lambda w: np.full((6, w, 3), 40, np.uint8)
    a = z(photo, 2, box).clip(0, 255).astype(np.uint8)
    b = z(out, 2, box).clip(0, 255).astype(np.uint8)
    cv2.imwrite(f"{RAW}/cmp-{look}.png", np.vstack([a, gap(a.shape[1]), b]))
    boxes = [
        (505, 452, 565, 492), (515, 525, 575, 581), (580, 452, 640, 492), (590, 530, 650, 586), (700, 452, 760, 492), (640, 545, 700, 586),
        (720, 530, 780, 586), (915, 530, 975, 586), (1030, 452, 1090, 492), (1040, 530, 1100, 586), (1100, 452, 1160, 492), (1105, 530, 1165, 586),
    ]
    rows = []
    for bx in boxes:
        p = z(photo, 4, bx).clip(0, 255).astype(np.uint8)
        n = z(out, 4, bx).clip(0, 255).astype(np.uint8)
        e = n.copy()
        cs, _ = cv2.findContours((cv2.resize(alpha[bx[1]:bx[3], bx[0]:bx[2]], (p.shape[1], p.shape[0]), interpolation=cv2.INTER_NEAREST) > 0.02).astype(np.uint8), cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
        cv2.drawContours(e, cs, -1, (255, 0, 255), 1)
        g = np.full((p.shape[0], 6, 3), 40, np.uint8)
        row = np.hstack([p, g, n, g, e])
        cv2.putText(row, f"{bx[0]},{bx[1]}", (4, 14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 255), 1, cv2.LINE_AA)
        rows.append(row)
    half = (len(rows) + 1) // 2
    cols = [np.vstack(sum([[r, gap(r.shape[1])] for r in rows[i:i + half]], [])) for i in (0, half)]
    hgt = max(c.shape[0] for c in cols)
    cols = [np.vstack([c, np.full((hgt - c.shape[0], c.shape[1], 3), 40, np.uint8)]) for c in cols]
    cv2.imwrite(f"{RAW}/edges-{look}.png", np.hstack([cols[0], np.full((hgt, 10, 3), 40, np.uint8), cols[1]]))


def build(look):
    raw = cv2.imread(f"{RAW}/raw-{look}.png").astype(np.float32)
    assert raw.shape[:2] == (720, 1280), raw.shape
    print(look)
    raw = align(raw)
    gen = photo.copy()
    gen[y0:y1, x0:x1] = cv2.resize(raw, (cw, ch), interpolation=cv2.INTER_AREA)

    # Where the new covers are: the old cutout, plus pixels just outside it that the model changed a lot
    # (a cover drawn a little larger), holes filled.
    diff = cv2.GaussianBlur(np.abs(gen - photo).max(2), (3, 3), 0)
    region = old | ((diff > 28) & grow(old, 8))
    contours, _ = cv2.findContours(region.astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    contours = [c for c in contours if cv2.contourArea(c) > 200]
    region = np.zeros((H, W), np.uint8)
    cv2.drawContours(region, contours, -1, 1, cv2.FILLED)
    region = region > 0
    print(f"   cover area: {int(region.sum())} px (the client's cutout {int(old.sum())} px), {len(contours)} shapes")

    # Exposure: the model's sofa and wall around the covers against the photo's.
    ring = grow(region, 12) & ~grow(region, 4) & (diff < 30)
    gain = np.array([np.median(photo[..., c][ring]) / max(np.median(gen[..., c][ring]), 1) for c in range(3)], np.float32)
    print("   exposure gain B,G,R in the ring:", np.round(gain, 3).tolist(), f"({int(ring.sum())} px)")
    gen = gen * gain

    alpha = cv2.GaussianBlur(grow(region, 2).astype(np.float32), (0, 0), 1.2)
    assert alpha[:ly0].max() < 1 / 255 and alpha[ly1:].max() < 1 / 255 and alpha[:, :lx0].max() < 1 / 255 and alpha[:, lx1:].max() < 1 / 255, "LAYER box too small"
    out = gen * alpha[..., None] + photo * (1 - alpha[..., None])
    cv2.imwrite(f"{RAW}/final-{look}.png", out.clip(0, 255).round().astype(np.uint8))
    checks(look, out, alpha)

    # The layer holds the new pixels themselves (straight alpha): the browser lays them over the photo
    # with the alpha, which gives `out` again. (Storing `out` would blend the photo in twice at the soft edge.)
    cv2.imwrite(f"{RAW}/layer-{look}.png", np.dstack([gen[ly0:ly1, lx0:lx1], alpha[ly0:ly1, lx0:lx1] * 255]).clip(0, 255).round().astype(np.uint8))
    for w in WIDTHS:
        rgba = layer_at(gen, alpha, w)
        path = f"{OUT}/cushions-{look}-{w}.webp"
        save_webp(rgba, path)
        print(f"   {w}: layer {rgba.shape[1]}x{rgba.shape[0]}, {os.path.getsize(path) / 1024:.1f} KB")
    swatch(raw * gain, f"{OUT}/cushions-{look}-swatch.webp", look in SAME)


looks = sys.argv[1:] or LOOKS
for look in looks:
    build(look)
# The client's own cushions (the photo as it is): their swatch only; the site shows no layer for them.
swatch(cv2.imread(f"{RAW}/request-room.png").astype(np.float32), f"{OUT}/cushions-mono-swatch.webp")
