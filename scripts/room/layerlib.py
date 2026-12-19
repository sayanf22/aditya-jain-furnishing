# Shared by build-layers.py, check-look.py, check-combos.py and request-prep.py: the depth stack made by
# stack.py (labels, alpha, bands, edge layers, layers.json), the item configs (scripts/room/items/<item>.py)
# and the composition rule of plan.md D2, so that the builder, the checks and the page all compose alike:
#   draw the photo; then for each object in depth order: an item showing a new look draws that look's layer;
#   otherwise, if any item shows a new look, the object draws its edge layer; otherwise nothing.
import functools
import importlib.util
import json
import sys
sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np
from PIL import Image

SRC = "intaractive_home/image.png"
STACK = "scripts/room/stack"
EDGES = "public/demo/room/edges"
LAYERS_JSON = "components/home/room/layers.json"
PUBLIC = "public/demo/room"
WIDTHS = [640, 960, 1280, 1672]

disk = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
dil = lambda m, r: cv2.dilate(m.astype(np.uint8), disk(r)) > 0 if r > 0 else m.astype(bool)
ero = lambda m, r: cv2.erode(m.astype(np.uint8), disk(r)) > 0 if r > 0 else m.astype(bool)


def photo():
    im = cv2.imread(SRC).astype(np.float32)
    assert im.shape[:2] == (941, 1672), im.shape
    return im


@functools.cache
def config(item):
    spec = importlib.util.spec_from_file_location(f"item_{item.replace('-', '_')}", f"scripts/room/items/{item}.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class Stack:
    def __init__(self):
        self.labels = cv2.imread(f"{STACK}/labels.png", cv2.IMREAD_GRAYSCALE)
        self.alpha = cv2.imread(f"{STACK}/alpha.png", cv2.IMREAD_GRAYSCALE).astype(np.float32) / 255
        self.back = cv2.imread(f"{STACK}/back.png", cv2.IMREAD_GRAYSCALE)
        self.front = cv2.imread(f"{STACK}/front.png", cv2.IMREAD_GRAYSCALE)
        self.band = self.back != 255
        with open(LAYERS_JSON) as fh:
            self.json = json.load(fh)
        self.objects = self.json["objects"]
        self.obj = {o["id"]: o for o in self.objects}
        self.H, self.W = self.labels.shape
        self._edges = {}

    def z(self, name):
        return self.obj[name]["z"]

    def item(self, name):
        """The item's own pixels outside its bands, and its bands (where it is the front, where it is the back)."""
        k = self.z(name)
        as_front = self.band & (self.front == k)
        as_back = self.band & (self.back == k)
        interior = (self.labels == k) & ~self.band
        return interior, as_front, as_back

    def clean(self, name, inset=3):
        """The item's pixels at least `inset` px from any other label (the source of its band fill)."""
        k = self.z(name)
        own = (self.labels == k).astype(np.uint8)
        return cv2.distanceTransform(own, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) >= inset

    def edge(self, name):
        """The object's edge layer at 1672 (box, BGR float, alpha float) or None."""
        if name not in self._edges:
            box = self.obj[name]["edge"]
            self._edges[name] = (box, *read_rgba(f"{EDGES}/{name}-1672.webp")) if box else None
        return self._edges[name]


def read_rgba(path):
    """BGR and alpha (0-1) as float32 from a PNG or WebP with alpha (straight)."""
    a = np.asarray(Image.open(path).convert("RGBA")).astype(np.float32)
    return a[..., 2::-1].copy(), a[..., 3] / 255


def item_layer(item, look, box):
    bgr, a = read_rgba(f".stock/room/{item}/layer-{look}.png")
    assert a.shape == (box[3] - box[1], box[2] - box[0]), (item, look, a.shape, box)
    return box, bgr, a


def over(img, layer):
    box, bgr, a = layer
    x0, y0, x1, y1 = box
    img[y0:y1, x0:x1] = bgr * a[..., None] + img[y0:y1, x0:x1] * (1 - a[..., None])


def compose(st, base, looks, layers=None):
    """The composition rule. looks: {item: look}; an item at its ORIG (or absent) shows the photo.
    layers: {item: (box, bgr, a)} to use instead of the item's layer PNG (previews)."""
    layers = layers or {}
    new = {i: l for i, l in looks.items() if l is not None and l != config(i).ORIG}
    img = base.copy()
    if not new:
        return img
    for o in st.objects:
        if o["id"] in new:
            over(img, layers.get(o["id"]) or item_layer(o["id"], new[o["id"]], o["box"]))
        elif st.edge(o["id"]):
            over(img, st.edge(o["id"]))
    return img


def broad_light(im, mask, kind):
    """The broad light per channel: a blur 16 (x 1.306, the photo's scale over 1280) or a 2-D quadratic
    least-squares fit over the mask ('fit2'), with the fit's coefficients."""
    H, W = mask.shape
    if kind == "blur16":
        return np.dstack([cv2.GaussianBlur(im[..., c], (0, 0), 16 * max(W / 1280, H / 720)) for c in range(3)]), None
    assert kind == "fit2", kind
    ys, xs = np.nonzero(mask)
    norm = [float(xs.mean()), float(ys.mean()), float(max(np.ptp(xs), 1) / 2), float(max(np.ptp(ys), 1) / 2)]
    coef = [np.linalg.lstsq(quad((xs - norm[0]) / norm[2], (ys - norm[1]) / norm[3]), im[ys, xs, c], rcond=None)[0] for c in range(3)]
    fit = {"norm": norm, "coef": [c.tolist() for c in coef]}
    return eval_fit(fit, (0, 0, W, H)), fit


def quad(u, v):
    return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], -1)


def eval_fit(fit, box):
    x0, y0, x1, y1 = box
    n = fit["norm"]
    gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)
    B = quad((gx - n[0]) / n[2], (gy - n[1]) / n[3])
    return np.dstack([B @ np.float32(c) for c in fit["coef"]]).astype(np.float32)


def fill_from(img, clean, target, sigmas=(2.5, 5, 10, 20), own=None):
    """Normalized Gaussian convolution of img over `clean`, at the `target` pixels (widened where thin).
    own (opt-in, BAND_OWN in items/<item>.py): target pixels that keep img's own values instead. A fill from the
    clean interior reaches across the edge, so on an edge that darkens towards its outline (the rug's face above
    its floor shadow) it lifts the darker bottom rows into a light line; img's own values keep them."""
    H, W = clean.shape
    out_full = np.zeros(img.shape, np.float32)
    if not target.any():
        return out_full
    ys, xs = np.nonzero(target)
    m = int(3 * sigmas[-1])
    y0, y1, x0, x1 = max(0, ys.min() - m), min(H, ys.max() + m + 1), max(0, xs.min() - m), min(W, xs.max() + m + 1)
    w = clean[y0:y1, x0:x1].astype(np.float32)
    im = img[y0:y1, x0:x1]
    out = np.zeros(im.shape, np.float32)
    done = np.zeros(w.shape, bool)
    for s in sigmas:
        num = cv2.GaussianBlur(im * w[..., None], (0, 0), s)
        den = cv2.GaussianBlur(w, (0, 0), s)
        ok = ~done & (den >= (0.05 if s != sigmas[-1] else 1e-6))
        out[ok] = num[ok] / den[ok, None]
        done |= ok
    out_full[y0:y1, x0:x1] = out
    if own is not None:
        out_full[own] = img[own]
    return out_full


def front_face(gen, ph, lab, under, ramp=(30, 8), max_shift=8.0, win=61):
    """Moves the raw's front edge onto the photo's, column by column (opt-in, FRONT_FACE in items/<item>.py).
    A whole-photo request can draw the item a few px larger at its front; the outline then cuts off the face's
    dark bottom rows and leaves its lit top right above the photo's floor shadow. In each column whose lowest
    item pixel sits on `under`, the shift (0 to max_shift px, 0.25 px steps) is the one whose luminance profile
    across the edge (8 px in to 6 px out, averaged over `win` columns) best matches the photo's (normalized
    cross-correlation). Rows from ramp[1] px in to 3 px out sample the raw that much lower; the shift eases to 0
    at ramp[0] px in, so the rest of the item is unchanged. Returns the moved gen and the shift per column."""
    H, W = lab.shape
    lum = lambda im: im[..., 2] * 0.2126 + im[..., 1] * 0.7152 + im[..., 0] * 0.0722
    has = lab.any(0)
    last = np.where(has, H - 1 - np.argmax(lab[::-1], 0), -1)
    x_all = np.arange(W)
    cols = x_all[has & (last - ramp[0] >= 0) & (last + max_shift + 8 < H)]
    cols = cols[under[last[cols] + 1, cols]]
    shift = np.zeros(W, np.float32)
    if len(cols) < win:
        return gen, shift
    f = np.arange(-8, 6 + max_shift + 1e-3, 0.25)
    yy = last[cols][:, None] + f[None, :]
    y0 = np.floor(yy).astype(int)
    t = (yy - y0).astype(np.float32)
    prof = lambda L: L[y0, cols[:, None]] * (1 - t) + L[y0 + 1, cols[:, None]] * t
    k = np.ones(win, np.float32) / win
    smooth = lambda A: np.stack([np.convolve(np.pad(A[:, j], win // 2, mode="edge"), k, "valid") for j in range(A.shape[1])], 1)
    P, R = smooth(prof(lum(ph))), smooth(prof(lum(gen)))
    n = int(round(14 / 0.25)) + 1
    z = lambda A: (A - A.mean(1, keepdims=True)) / np.maximum(A.std(1, keepdims=True), 1e-3)
    pw = z(P[:, :n])
    cc = np.stack([(pw * z(R[:, s:s + n])).mean(1) for s in range(int(max_shift / 0.25) + 1)], 1)
    sh = smooth((cc.argmax(1) * 0.25).astype(np.float32)[:, None])[:, 0]
    out = gen.copy()
    T, F = ramp
    rows = np.arange(H, dtype=np.float32)
    for x, s in zip(cols, sh):
        ys = np.arange(last[x] - T, last[x] + 4)
        w = np.clip((ys - last[x] + T) / (T - F), 0, 1)
        src = ys + s * w * w * (3 - 2 * w)
        for c in range(3):
            out[ys, x, c] = np.interp(src, rows, gen[:, x, c])
    shift[cols] = sh
    return out, shift


def edge_pull(gen, lab, zones, span=12, kmin=1.0, kmax=4.0, win=21, old=None, use_old=False):
    """Pulls the raw's fabric out to the item's outline along nearly straight outer edges (opt-in, EDGE_PULL in
    items/<item>.py), side "left" for an edge on the item's left, "right" on its right, "top" along its top.
    A whole-photo request draws the edge of a curtain a few px inside the photo's in places, and keeps the old
    wallpaper there (velvet-fuchsia, the left heading: the leaf's olive at x 587-589; jacquard-blue, the right hem: a
    dark green line 2 px in), which a new wallpaper shows as a line along the curtain. Per row, inwards from the
    outline's outermost column: a pixel is fabric when it is closer to the fabric (the median 10-16 px in, 7 rows)
    than to the raw's own wall just outside (3-6 px out); k is the first of two fabric columns, then a running
    median over `win` rows, clipped to kmin-kmax. The `span` px inside the outline sample the raw from k + i (span -
    k) / span px in, so the fabric reaches the outline and eases into the raw's own at `span`; nothing else changes.
    zones: a list of (side, x0, x1, y0, y1); side "top" (a top edge, pulled up from below) works on the transpose,
    with `old` (the photo) as what the raw kept instead of the wall outside (above a heading is the black rod, so the
    old peach heading is nearer the fabric than the rod), and kmin 0, so a top the raw drew right stays as it is.
    Returns the moved gen and the mean k per zone."""
    out = gen.copy()
    info = {}
    for n, (side, x0, x1, y0, y1) in enumerate(zones):
        if side == "top":
            # A heading's folds run down, so a pull up per column hardly shows: a 3-column median keeps the small
            # bumps between the rings (velvet-fuchsia: 4 columns at x 590-593).
            t, i_t = edge_pull(out.transpose(1, 0, 2).copy(), lab.T.copy(), [("left", y0, y1, x0, x1)], span, 0.0, kmax, 3,
                               old=old.transpose(1, 0, 2), use_old=True)
            out = t.transpose(1, 0, 2).copy()
            info[f"top {x0}-{x1}"] = i_t.get("left 0")
            continue
        step = 1 if side == "left" else -1
        rows, edges, ks = [], [], []
        for y in range(y0, y1):
            c = np.nonzero(lab[y, x0:x1])[0]
            if c.size < span + 6:
                continue
            e = x0 + (c.min() if side == "left" else c.max())
            at = lambda a, b: [e + step * i for i in range(a, b)]
            r = slice(max(0, y - 3), y + 4)
            fab = np.median(out[r][:, at(10, 17)].reshape(-1, 3), 0)
            wal = np.median(out[r][:, at(-6, -2)].reshape(-1, 3), 0)
            isfab = [np.abs(out[y, x] - fab).max() < np.abs(out[y, x] - (old[y, x] if use_old else wal)).max() for x in at(0, 10)]
            k = next((i for i in range(9) if isfab[i] and isfab[i + 1]), 0)
            rows.append(y)
            edges.append(e)
            ks.append(k)
        if not rows:
            continue
        ks = np.array(ks, np.float32)
        h = win // 2
        ks = np.array([np.median(ks[max(0, j - h):j + h + 1]) for j in range(len(ks))], np.float32)
        ks = np.clip(ks, kmin, kmax)
        # Then a Gaussian over rows (sigma win / 4), so k changes smoothly: a step in k is a step in the fabric's folds.
        sig = max(win / 4, 0.5)
        g = np.exp(-0.5 * (np.arange(-3 * int(np.ceil(sig)), 3 * int(np.ceil(sig)) + 1) / sig) ** 2)
        ks = (np.convolve(np.pad(ks, len(g) // 2, mode="edge"), g / g.sum(), "valid")).astype(np.float32)
        i = np.arange(span + 1, dtype=np.float32)
        for y, e, k in zip(rows, edges, ks):
            xd = e + step * i.astype(int)
            xs = e + step * (k + i * (span - k) / span)
            for ch in range(3):
                line = out[y, :, ch].copy()
                out[y, xd, ch] = np.interp(xs, np.arange(len(line), dtype=np.float32), line)
        info[f"{side} {n}"] = round(float(ks.mean()), 2)
    return out, info


def spill_weight(st, ph, item, backs, px=2.5, floor=3.0, max_alpha=0.75, smooth=0.6):
    """Where the photo shows the item's own colour just outside its outline (opt-in, SPILL in items/<item>.py).
    The original's colour spills 1-2 px onto the objects behind it (the mustard ottoman's on the rug and the sofa
    base), where the stack's alpha is about 0, so the back's edge layer keeps it under every new look. Per pixel of
    a back within `px` of the item and in the item's band (so nothing outside the item and its bands changes): the spill is the Lab a*b* of what the page shows there with the backs at their
    own looks (the photo and their edge layers), less the back's own colour 4-10 px out, along the direction from
    that colour to the item's 3-8 px in (`backs`: the objects behind the item to look at). The weight is the alpha that leaves `floor` of it, at most max_alpha.
    Depends on the photo and the stack only, so it is the same for every look."""
    k = st.z(item)
    lab = st.labels == k
    dist_out = cv2.distanceTransform((~lab).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    dist_in = cv2.distanceTransform(lab.astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    base = ph.copy()
    for o in st.objects:
        if o["z"] < k and st.edge(o["id"]):
            over(base, st.edge(o["id"]))
    to_ab = lambda im: cv2.cvtColor((np.clip(im, 0, 255) / 255).astype(np.float32), cv2.COLOR_BGR2LAB)[..., 1:]
    ab, ab_base = to_ab(ph), to_ab(base)
    spill = np.zeros(lab.shape, np.float32)
    near = np.zeros(lab.shape, bool)
    for name in backs:
        bk = st.labels == st.z(name)
        here = bk & (dist_out > 0) & (dist_out <= px) & st.band & (st.front == k)  # only the item's own bands
        bg = fill_from(ab.copy(), bk & (dist_out >= 4) & (dist_out <= 10), here, sigmas=(3, 6, 12))
        it = fill_from(ab.copy(), lab & (dist_in >= 3) & (dist_in <= 8), here, sigmas=(3, 6, 12))
        v = it - bg
        v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-6)
        spill = np.where(here, np.maximum(((ab_base - bg) * v).sum(-1), 0), spill)
        near |= here
    w = np.where(near & (spill > floor), np.clip(1 - floor / np.maximum(spill, 1e-3), 0, max_alpha), 0).astype(np.float32)
    if smooth:
        # Normalized over the near pixels, so the weight runs smoothly along the outline instead of pixel by pixel.
        m = near.astype(np.float32)
        w = np.where(near, cv2.GaussianBlur(w * m, (0, 0), smooth) / np.maximum(cv2.GaussianBlur(m, (0, 0), smooth), 1e-3), 0)
        w = np.minimum(w, max_alpha).astype(np.float32)
    return w, near, lab, dist_in


def spill_cover(ph, rgb, a, spill, shade=(0.45, 1.1)):
    """The item's layer (full-photo BGR and alpha) over the spill_weight() pixels: alpha up to the weight, in the
    new look's own colour 1-3 px inside the outline, shaded by the photo's luminance there over that edge's, so the
    dark seam under the ottoman's rim stays dark and the lit side stays lit. Over a new back look the same pixels
    are the look's soft outer edge."""
    w, near, lab, dist_in = spill
    edge = lab & (dist_in >= 1) & (dist_in <= 3)
    lum = lambda im: im[..., 2] * 0.2126 + im[..., 1] * 0.7152 + im[..., 0] * 0.0722
    L = lum(ph)
    fab = fill_from(rgb, edge, near, sigmas=(1.5, 3, 6))
    L_edge = fill_from(np.repeat(L[..., None], 3, -1), edge, near, sigmas=(1.5, 3, 6))[..., 0]
    # The photo's luminance there, smoothed along the outline (normalized over the near pixels), so the back's own
    # texture (the rug's dark lines) does not print into the new edge as dark ticks.
    m = near.astype(np.float32)
    L_near = cv2.GaussianBlur(L * m, (0, 0), 2) / np.maximum(cv2.GaussianBlur(m, (0, 0), 2), 1e-3)
    fab = np.clip(fab * np.clip(L_near / np.maximum(L_edge, 1), *shade)[..., None], 0, 255)
    na = np.maximum(a, w)
    t = np.where(na > 0, (na - a) / np.maximum(na, 1e-6), 0)[..., None]
    return rgb * (1 - t) + fab * t, na.astype(np.float32)


def resize_rgba(bgr, a, size):
    """Premultiplied resize (also used by build-layers.py), so soft edges keep their colour."""
    pre = cv2.resize(bgr * a[..., None], size, interpolation=cv2.INTER_AREA)
    a = cv2.resize(a, size, interpolation=cv2.INTER_AREA)
    bgr = np.where(a[..., None] > 1e-4, pre / np.maximum(a[..., None], 1e-4), 0)
    return bgr, a


def to_rgba8(bgr, a):
    return np.dstack([np.clip(bgr, 0, 255)[..., ::-1], np.clip(a, 0, 1) * 255]).round().astype(np.uint8)


def segments(mask, n, min_px=20):
    """Up to n pieces of a band mask: its connected parts, the largest split along their long axis until there
    are n (or none is left over 2 * min_px). Returns pixel lists (ys, xs), largest first."""
    k, lab = cv2.connectedComponents(mask.astype(np.uint8), connectivity=8)
    parts = [np.nonzero(lab == i) for i in range(1, k)]
    parts = [p for p in parts if len(p[0]) >= min_px]
    while 0 < len(parts) < n:
        parts.sort(key=lambda p: -len(p[0]))
        ys, xs = parts[0]
        if len(ys) < 2 * min_px:
            break
        long_x = np.ptp(xs) >= np.ptp(ys)
        t = xs if long_x else ys
        cut = np.median(t)
        lo, hi = t <= cut, t > cut
        if not lo.any() or not hi.any():
            break
        parts = parts[1:] + [(ys[lo], xs[lo]), (ys[hi], xs[hi])]
    parts.sort(key=lambda p: -len(p[0]))
    return parts[:n]


def centre_box(part, w, h, W=1672, H=941):
    """A w x h box centred on the part's pixel nearest its centroid, kept inside the photo."""
    ys, xs = part
    i = int(np.argmin((xs - xs.mean()) ** 2 + (ys - ys.mean()) ** 2))
    x0 = int(np.clip(xs[i] - w // 2, 0, W - w))
    y0 = int(np.clip(ys[i] - h // 2, 0, H - h))
    return (x0, y0, x0 + w, y0 + h)


def zoom(im, box, k, interp=cv2.INTER_LANCZOS4):
    x0, y0, x1, y1 = box
    return cv2.resize(im[y0:y1, x0:x1], (round((x1 - x0) * k), round((y1 - y0) * k)), interpolation=interp).clip(0, 255).astype(np.uint8)


def label(img, text, at=(4, 14), scale=0.45):
    cv2.putText(img, text, at, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 0, 0), 3, cv2.LINE_AA)
    cv2.putText(img, text, at, cv2.FONT_HERSHEY_SIMPLEX, scale, (0, 255, 255), 1, cv2.LINE_AA)
    return img


def grid(tiles, cols, gap=6, bg=40):
    """Tiles in rows of `cols`, each in a cell of the largest tile's size."""
    h, w = max(t.shape[0] for t in tiles), max(t.shape[1] for t in tiles)
    rows = (len(tiles) + cols - 1) // cols
    out = np.full((rows * h + (rows - 1) * gap, cols * w + (cols - 1) * gap, 3), bg, np.uint8)
    for i, t in enumerate(tiles):
        r, c = divmod(i, cols)
        out[r * (h + gap):r * (h + gap) + t.shape[0], c * (w + gap):c * (w + gap) + t.shape[1]] = t
    return out


def vstack(parts, gap=10, bg=40):
    w = max(p.shape[1] for p in parts)
    pad = lambda p: np.hstack([p, np.full((p.shape[0], w - p.shape[1], 3), bg, np.uint8)]) if p.shape[1] < w else p
    out = []
    for p in parts:
        out += [pad(p), np.full((gap, w, 3), bg, np.uint8)]
    return np.vstack(out[:-1])
