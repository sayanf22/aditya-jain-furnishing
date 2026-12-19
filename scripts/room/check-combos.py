# Checks where two objects meet, for every look of each side (plan.md D2): the page draws the back's look (or
# its edge layer), then the front's look (or its edge layer) at the stack's alpha, so in their shared band the
# room must read alpha * F_front + (1 - alpha) * B_back whatever the two looks are.
#   python scripts/room/check-combos.py                  every pair that shares a band (items with items, the
#                                                         fixed front over each item, each item over the fixed
#                                                         back and floor)
#   python scripts/room/check-combos.py <front> <back>   one pair
#   python scripts/room/check-combos.py --random N       N rooms at 1672 with every item at a random look
# -> .stock/room/combos/<front>-over-<back>-<k>.jpg: per box on the pair's longest band segments (2-4), a 3x
#    tile of the page's composition (the 1672 WebP layers) for every look of the front times every look of the
#    back (own looks included), labelled front/back, at most 36 tiles per sheet;
#    .stock/room/combos/random-<n>.jpg.
# Printed per combination: max |composite - (alpha F + (1 - alpha) B)| in the pair's band, from the layer PNGs,
# and how many band pixels are off by more than 3.
import os
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np

OUT = ".stock/room/combos"
os.makedirs(OUT, exist_ok=True)
args = sys.argv[1:]
st = ll.Stack()
ph = ll.photo()
H, W = ph.shape[:2]
ITEMS = [o["id"] for o in st.objects if o["kind"] == "item"]
NAME = {o["z"]: o["id"] for o in st.objects}


def looks_of(name):
    """An item's own look and every look with a built layer; a fixed object only shows the photo (None)."""
    if name not in ITEMS:
        return [None]
    cfg = ll.config(name)
    return [cfg.ORIG] + [lk for lk in cfg.LOOKS if os.path.exists(f".stock/room/{name}/layer-{lk}.png")]


def webp_layers(looks):
    """The 1672 WebPs the page loads, for the items at a new look."""
    return {i: (st.obj[i]["box"], *ll.read_rgba(f"{ll.PUBLIC}/{i}/{lk}-1672.webp")) for i, lk in looks.items() if lk is not None and lk != ll.config(i).ORIG}


def full(layer):
    """A (box, bgr, a) layer spread over the whole photo."""
    box, bgr, a = layer
    x0, y0, x1, y1 = box
    rgb, al = np.zeros((H, W, 3), np.float32), np.zeros((H, W), np.float32)
    rgb[y0:y1, x0:x1], al[y0:y1, x0:x1] = bgr, a
    return rgb, al


def side(name, look):
    """The object's colour in its bands: its look's layer PNG, or its edge layer at its own look."""
    if name in ITEMS and look != ll.config(name).ORIG:
        return full(ll.item_layer(name, look, st.obj[name]["box"]))[0]
    return full(st.edge(name))[0]


def label(look, name):
    return look if look is not None else name


def check_pair(front, back):
    zf, zb = st.z(front), st.z(back)
    band = st.band & (st.front == zf) & (st.back == zb)
    assert band.any(), f"{front} and {back} share no band"
    a = st.alpha[..., None]
    combos = [(lf, lb) for lf in looks_of(front) for lb in looks_of(back)]
    tiles_for = {}
    boxes = [ll.centre_box(p, 80, 60) for p in ll.segments(band, 4)]
    print(f"{front} over {back}: {band.sum()} band px, {len(combos)} combinations, boxes {boxes}")
    for lf, lb in combos:
        looks = {i: lk for i, lk in ((front, lf), (back, lb)) if i in ITEMS}
        comp = ll.compose(st, ph, looks)
        af = a
        if front in ITEMS and lf != ll.config(front).ORIG and getattr(ll.config(front), "SPILL", None):
            # SPILL (opt-in): the front's layer covers the original's spill above the stack's alpha.
            af = np.maximum(st.alpha, full(ll.item_layer(front, lf, st.obj[front]["box"]))[1])[..., None]
        want = af * side(front, lf) + (1 - af) * side(back, lb)
        d = np.abs(comp - want).max(2)[band]
        page = ll.compose(st, ph, looks, webp_layers(looks))
        dw = np.abs(page - want).max(2)[band]
        print(f"  {label(lf, front)}/{label(lb, back)}: layer PNGs max {d.max():.2f}, over 3: {(d > 3).sum()} px; page WebPs p99 {np.percentile(dw, 99):.1f} max {dw.max():.0f}")
        for k, b in enumerate(boxes):
            tiles_for.setdefault(k, []).append(ll.label(ll.zoom(page, b, 3), f"{label(lf, front)}/{label(lb, back)}"))
    n = 0
    for k, b in enumerate(boxes):
        tiles = tiles_for[k]
        for c in range(0, len(tiles), 36):
            chunk = tiles[c:c + 36]
            sheet = ll.grid(chunk, min(6, len(chunk)))
            head = ll.label(np.full((22, sheet.shape[1], 3), 40, np.uint8), f"{front} over {back}, box {b} at 3x", (4, 15))
            path = f"{OUT}/{front}-over-{back}-{n}.jpg"
            cv2.imwrite(path, np.vstack([head, sheet]), [cv2.IMWRITE_JPEG_QUALITY, 92])
            print(f"  sheet {path}")
            n += 1


if "--random" in args:
    rng = np.random.default_rng(0)
    for n in range(int(args[args.index("--random") + 1])):
        looks = {i: looks_of(i)[rng.integers(len(looks_of(i)))] for i in ITEMS}
        page = ll.compose(st, ph, looks, webp_layers(looks)).clip(0, 255).round().astype(np.uint8)
        ll.label(page, ", ".join(f"{i} {lk}" for i, lk in looks.items()), (8, 24), 0.7)
        path = f"{OUT}/random-{n}.jpg"
        cv2.imwrite(path, page, [cv2.IMWRITE_JPEG_QUALITY, 90])
        print(path, looks)
elif len(args) == 2:
    check_pair(*args)
else:
    found = {}
    for zf, zb in zip(st.front[st.band], st.back[st.band]):
        found[(int(zf), int(zb))] = found.get((int(zf), int(zb)), 0) + 1
    for (zf, zb), px in sorted(found.items(), key=lambda kv: -kv[1]):
        check_pair(NAME[zf], NAME[zb])
