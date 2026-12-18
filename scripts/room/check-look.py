# Checks one look built by build-layers.py (a generalization of .stock/room/curtain-checks.py). One sheet,
# .stock/room/<item>/check-<look>.png:
#   1. original | previous final (optional, a path) | new final, the item's box at 1.5x;
#   2. edges at 3x, photo | new | new with the layer's alpha 0.02 contour, for the config's EDGES and the item's
#      8 longest band segments;
#   3. a light profile per PROFILE box, original (grey) vs new (magenta), blur-16 luminance over the item's
#      pixels; fit2 items also show the fitted light of the original (cyan).
# Printed: the 1672 WebP layer over the photo with the edge layers vs final-<look>.png (inside, bands); that
# composite vs the photo outside the item; clipping; the brightest column/row; the builder's shift and gains.
#
#   python scripts/room/check-look.py <item> <look> [prev-final.png]
#   python scripts/room/check-look.py <item> --profile   (the original's light only, for writing a LIGHT prompt)
import json
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np

args = sys.argv[1:]
item = args.pop(0)
cfg = ll.config(item)
st = ll.Stack()
ph = ll.photo()
H, W = ph.shape[:2]
k = st.z(item)
LAB = st.labels == k
BOX = st.obj[item]["box"]
OUT = f".stock/room/{item}"
INTERIOR, AS_FRONT, AS_BACK = st.item(item)
BANDS = AS_FRONT | AS_BACK
lum = lambda im: im[..., 2] * 0.2126 + im[..., 1] * 0.7152 + im[..., 0] * 0.0722
blur_lum = lambda im: cv2.GaussianBlur(cv2.cvtColor(im.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY).astype(np.float32), (0, 0), 16)


def profile(L, box, kind):
    """Mean of L over the item's pixels in box, per column ('cols') or per row ('rows'); nan where none."""
    x0, y0, x1, y1 = box
    m = LAB[y0:y1, x0:x1]
    v = np.where(m, L[y0:y1, x0:x1], 0)
    ax = 0 if kind == "cols" else 1
    n = m.sum(ax)
    return np.where(n > 0, v.sum(ax) / np.maximum(n, 1), np.nan)


if "--profile" in args:
    # The original's light only: where it comes from, which edges glow and how wide, where the shade is.
    broad, _ = ll.broad_light(ph, LAB, cfg.BROAD)
    L = lum(broad)[LAB]
    ys, xs = np.nonzero(LAB)
    order = np.argsort(L)
    fifth = max(1, len(L) // 5)
    dark, bright = order[:fifth], order[-fifth:]
    shade, glow = broad[LAB][dark].mean(0), broad[LAB][bright].mean(0)
    A = np.stack([np.ones(len(xs)), xs - xs.mean(), ys - ys.mean()], 1)
    c = np.linalg.lstsq(A, L, rcond=None)[0]
    print(f"{item} {cfg.ORIG} ({cfg.BROAD}): {LAB.sum()} px; light grows {abs(c[1]) * 100:.1f} per 100 px towards the {'right' if c[1] > 0 else 'left'}, "
          f"{abs(c[2]) * 100:.1f} per 100 px towards the {'bottom' if c[2] > 0 else 'top'}")
    print(f"  shade (darkest fifth) RGB {shade[::-1].round(1).tolist()} around x {xs[dark].mean():.0f}, y {ys[dark].mean():.0f}; "
          f"glow (brightest fifth) RGB {glow[::-1].round(1).tolist()} around x {xs[bright].mean():.0f}, y {ys[bright].mean():.0f}")
    print(f"  glow / shade R,G,B: {(glow / shade)[::-1].round(3).tolist()}")
    bl = blur_lum(ph)
    for kind, boxes in cfg.PROFILE.items():
        for box in boxes:
            p = profile(bl, box, kind)
            ok = ~np.isnan(p)
            q = p[ok]
            at = np.arange(box[0] if kind == "cols" else box[1], box[2] if kind == "cols" else box[3])[ok]
            mid = q.min() + 0.5 * (q.max() - q.min())
            ends = []
            for name, seq in (("start", q), ("end", q[::-1])):
                w = int(np.argmax(seq <= mid)) if (seq <= mid).any() else len(seq)
                ends.append(f"{name} glow {w} px (at {seq[0]:.0f})")
            print(f"  {kind} {box}: min {q.min():.0f} at {at[q.argmin()]}, max {q.max():.0f} at {at[q.argmax()]}; " + ", ".join(ends))
    sys.exit(0)

look = args.pop(0)
prev = args.pop(0) if args else None
final = cv2.imread(f"{OUT}/final-{look}.png").astype(np.float32)
with open(f"{OUT}/build-{look}.json") as fh:
    info = json.load(fh)

# The 1672 WebP over the photo with the edge layers, as the page composes it.
box = BOX
bgr, a = ll.read_rgba(f"{ll.PUBLIC}/{item}/{look}-1672.webp")
comp = ll.compose(st, ph, {item: look}, {item: (box, bgr, a)})
d = np.abs(comp - final).max(2)
dl = np.abs(lum(comp - final))
out = ~(INTERIOR | BANDS)
dp = np.abs(comp - ph).max(2)
clip = (final[LAB] >= 254.5).all(1).mean() * 100
print(f"{item} {look}: WebP composite vs final (largest channel): inside ({INTERIOR.sum()} px) mean {d[INTERIOR].mean():.2f} p99 {np.percentile(d[INTERIOR], 99):.1f} max {d[INTERIOR].max():.0f}; "
      f"bands ({BANDS.sum()} px) mean {d[BANDS].mean():.2f} p99 {np.percentile(d[BANDS], 99):.1f}; luminance: inside p99 {np.percentile(dl[INTERIOR], 99):.1f}")
print(f"  composite vs photo outside the item: max {dp[out].max():.1f}; pixels at 255 on all channels in the item: {clip:.3f}%")
if prev:
    pv = cv2.imread(prev).astype(np.float32)
    dv = np.abs(final - pv).max(2)
    deep = ll.ero(LAB, 6)
    print(f"  vs {prev}: item interior 6 px in ({deep.sum()} px) mean {dv[deep].mean():.2f} p99 {np.percentile(dv[deep], 99):.1f}; outside the item max {dv[out].max():.0f}")
gains = f", ring gain B,G,R {info['ring_gain_bgr']} ({info['ring_px']} px)" if "ring_gain_bgr" in info else ", no ring gain"
print(f"  shift {info['shift']} " + " ".join(f"{n} {x:+.2f},{y:+.2f}" for n, x, y in info["shifts"]) + gains + f", s {info['s']}")

# 1. Side by side.
ims = [("original", ph)] + ([("previous", cv2.imread(prev).astype(np.float32))] if prev else []) + [("new", final)]
tiles = [ll.label(ll.zoom(im, BOX, 1.5), n) for n, im in ims]
wide = (BOX[2] - BOX[0]) > 1.2 * (BOX[3] - BOX[1])
part1 = ll.vstack(tiles, 6) if wide else np.hstack(sum([[t, np.full((t.shape[0], 8, 3), 40, np.uint8)] for t in tiles], [])[:-1])

# 2. Edges at 3x.
alpha = np.zeros((H, W), np.float32)
alpha[box[1]:box[3], box[0]:box[2]] = a
boxes = [tuple(b) for b in cfg.EDGES] + [ll.centre_box(p, 60, 50) for p in ll.segments(BANDS, 8)]
rows = []
for b in boxes:
    p = ll.zoom(ph, b, 3)
    n = ll.zoom(final, b, 3)
    e = n.copy()
    m = (cv2.resize(alpha[b[1]:b[3], b[0]:b[2]], (p.shape[1], p.shape[0]), interpolation=cv2.INTER_NEAREST) > 0.02).astype(np.uint8)
    cs, _ = cv2.findContours(m, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
    cv2.drawContours(e, cs, -1, (255, 0, 255), 1)
    g = np.full((p.shape[0], 6, 3), 40, np.uint8)
    rows.append(ll.label(np.hstack([p, g, n, g, e]), f"{b[0]},{b[1]}"))
part2 = ll.grid(rows, 3)

# 3. Light profiles.
lo, ln = blur_lum(ph), blur_lum(final)
fit = lum(ll.eval_fit(info["fit"], (0, 0, W, H))) if "fit" in info else None
charts = []
for kind, bxs in cfg.PROFILE.items():
    for b in bxs:
        lines = [(profile(lo, b, kind), (200, 200, 200)), (profile(ln, b, kind), (255, 0, 255))] + ([(profile(fit, b, kind), (255, 255, 0))] if fit is not None else [])
        allv = np.concatenate([v[~np.isnan(v)] for v, _ in lines])
        lo_v, hi_v = float(allv.min()) - 2, float(allv.max()) + 2
        cw, chh, m = 700, 200, 30
        c = np.full((chh + 2 * m, cw + 2 * m, 3), 30, np.uint8)
        for v, col in lines:
            ok = ~np.isnan(v)
            xs = np.nonzero(ok)[0]
            pts = np.stack([m + xs * cw / max(len(v) - 1, 1), m + chh - (v[ok] - lo_v) / (hi_v - lo_v) * chh], 1).round().astype(np.int32)
            cv2.polylines(c, [pts], False, col, 1, cv2.LINE_AA)
        start = b[0] if kind == "cols" else b[1]
        ll.label(c, f"{kind} {b}: {lo_v:.0f}-{hi_v:.0f}, original grey, new magenta" + (", fitted light cyan" if fit is not None else ""), (m, 18), 0.42)
        ll.label(c, f"{start}", (m, chh + 2 * m - 6), 0.4)
        ll.label(c, f"{start + len(lines[0][0])}", (cw, chh + 2 * m - 6), 0.4)
        charts.append(c)
        po, pn = lines[0][0], lines[1][0]
        print(f"  {kind} {b}: brightest {'column' if kind == 'cols' else 'row'} original {start + int(np.nanargmax(po))}, new {start + int(np.nanargmax(pn))}; "
              f"mean original {np.nanmean(po):.0f}, new {np.nanmean(pn):.0f}")
part3 = np.hstack(sum([[c, np.full((c.shape[0], 10, 3), 40, np.uint8)] for c in charts], [])[:-1]) if len(charts) <= 2 else ll.grid(charts, 2)

cv2.imwrite(f"{OUT}/check-{look}.png", ll.vstack([part1, part2, part3], 14))
print(f"  sheet {OUT}/check-{look}.png")
