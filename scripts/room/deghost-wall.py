# Repairs a wallpaper raw before build-layers.py wall. The model redraws the whole room, and the objects in front
# of the wall come back a few px off, each by its own amount (palms-green: the lamp 10 photo px left, the rod 8,
# the right curtain 7, the pot plant 4 right), while the window and the sofa stay put. Over a new wallpaper those
# offsets show as doubled edges: a cream sliver beside the shade, an orange one beside the pot, a peach one beside
# the left curtain. At request scale (1280x720):
#   1. Local alignment. Per object in front of the wall (the stack's cut parts above the skirting, and the
#      cushions), the translation that best matches the raw to the photo there (a +-14 px search, then ECC); the
#      raw is warped by a smooth field that is each object's shift on and near it and falls to 0 over about
#      2 SIGMA px of wallpaper, so the model's object, and the shadow it drew with it, sit where the photo has them.
#   2. Ghost refill. A wall pixel within GHOST_D px of an object that is still close to that object's colour (from
#      2 px inside it, in the photo or the raw) and far from the new wallpaper around it, in a strip that reaches
#      the object, marks a ghost; the wall out to the ghost's reach along that stretch of edge is refilled with the
#      wallpaper beside it: low frequencies from an inpaint of the wall side, the fine texture from the raw
#      mirrored across the strip's edge.
#
#   python scripts/room/deghost-wall.py <look>
#   -> .stock/room/wall/raw-<look>-model.png (the model's raw, kept), raw-<look>.png (repaired),
#      deghost-<look>.jpg (photo | model | repaired, 3x, around the largest shifts and strips), deghost-<look>.json
# Needs the stack's part cuts (.stock/room/stack/part-*.npy, written by stack.py).
import hashlib
import json
import os
import shutil
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np

look = sys.argv[1]
OUT = ".stock/room/wall"
GHOST_D = 9  # request px (about 12 photo px)
SEARCH = 14  # request px
SIGMA = 14  # request px: the warp keeps an object's shift to about SIGMA px out, then fades over the next SIGMA
MOVING = ["rod-body", "finial-left", "finial-right", "plant", "left-table", "lamp", "pot-plant", "right-table", "left", "right", "sofa", "cushions"]
# The finials move on their own (FEAT-005): every raw drew the rod's ends a little off its body (texture-greige: the
# left finial 2 request px left, the right one 5 px right), so a whole-rod shift left a dark crescent beside each
# finial over the new wallpaper. Each finial gets its own shift, weighted FINIAL_W over the rod body's within about
# FINIAL_SIGMA px, so it holds on the finial and its rod end (a shift along the rod does not show).
FINIAL_X = (600, 1066)  # photo x: the rod body lies between
FINIAL_W, FINIAL_SIGMA, FINIAL_RING, FINIAL_RING_PRINT, FINIAL_CLEAR = 20.0, 6.0, 12.0, 6.0, 15.0
PRINT_AS_OBJECT = [(1222, 586, 1240, 635)]  # photo px: the print's stem by the right table, which the raws draw as a leg
# photo px: every raw drew the right back cushion's corner 3-6 px past the stack's cushion (x 1152-1160, y 464-470), a
# peach or white nib beside each cushion look's corner (room-fix, 20 Dec). Refilled as wall, like the stem.
CUSHION_TIP = [(1150, 463, 1161, 471)]
model = f"{OUT}/raw-{look}-model.png"
digest = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
prev = json.load(open(f"{OUT}/deghost-{look}.json")) if os.path.exists(f"{OUT}/deghost-{look}.json") else {}
# raw-<look>.png is the model's own unless it is the repaired file this script wrote last (a new request with
# --again replaces it with a new model raw).
if not os.path.exists(model) or digest(f"{OUT}/raw-{look}.png") != prev.get("repaired_sha256"):
    shutil.copyfile(f"{OUT}/raw-{look}.png", model)
raw = cv2.imread(model).astype(np.float32)
st = ll.Stack()
PH, PW = st.labels.shape
ph = cv2.resize(ll.photo(), (1280, 720), interpolation=cv2.INTER_AREA).astype(np.float32)
lab = cv2.resize(st.labels, (1280, 720), interpolation=cv2.INTER_NEAREST)
H, W = lab.shape
wall = lab == st.z("wall")
# Ghost sources: the objects in front that the model redraws. Not the window and skirting ('back'): under the
# sill, between the curtains, the model keeps a plain strip of the old wall that has no new wallpaper beside it.
obj = np.isin(lab, [st.z(n) for n in ("front", "sofa", "curtains", "cushions")])
above = (np.arange(H) < round(634 * H / PH))[:, None] & np.ones((H, W), bool)


def part(name):
    if name in ("rod-body", "finial-left", "finial-right"):
        m, px = part("rod"), np.arange(W)[None, :] * PW / W
        return m & {"finial-left": px < FINIAL_X[0], "finial-right": px > FINIAL_X[1], "rod-body": (px >= FINIAL_X[0]) & (px <= FINIAL_X[1])}[name]
    if name == "cushions":
        m = cv2.imread("scripts/room/cushions-mask.png", cv2.IMREAD_GRAYSCALE)
        return (cv2.resize(m, (W, H), interpolation=cv2.INTER_AREA) > 127) & above
    m2 = np.unpackbits(np.load(f".stock/room/stack/part-{name}.npy"))[: PH * 2 * PW * 2].reshape(PH * 2, PW * 2)
    return (cv2.resize(m2.astype(np.float32), (W, H), interpolation=cv2.INTER_AREA) > 0.5) & above


def shift_of(m):
    """(dx, dy, error at 0, error at the shift): the raw at (x + dx, y + dy) matches the photo at (x, y) on m."""
    ys, xs = np.nonzero(m)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    R = SEARCH
    rp = np.pad(raw, ((R, R), (R, R), (0, 0)), mode="edge")
    P, mc = ph[y0:y1, x0:x1], m[y0:y1, x0:x1]
    err = {}
    for dy in range(-R, R + 1):
        for dx in range(-R, R + 1):
            sub = rp[y0 + R + dy:y1 + R + dy, x0 + R + dx:x1 + R + dx]
            err[(dx, dy)] = float(np.abs(sub - P).max(2)[mc].mean())
    best = min(err.values())
    # The smallest shift within 2% of the best (long, plain objects match almost as well a little along them).
    dx, dy = min((k for k, e in err.items() if e <= best * 1.02), key=lambda k: k[0] ** 2 + k[1] ** 2)
    g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im.clip(0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY), (0, 0), 1.0)
    pad = R + 4
    X0, Y0, X1, Y1 = max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad), min(H, y1 + pad)
    warp = np.float32([[1, 0, dx], [0, 1, dy]])
    try:
        _, warp = cv2.findTransformECC(g(ph[Y0:Y1, X0:X1]), g(raw[Y0:Y1, X0:X1]), warp, cv2.MOTION_TRANSLATION,
                                       (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 100, 1e-5), m[Y0:Y1, X0:X1].astype(np.uint8) * 255, 3)
        fx, fy = float(warp[0, 2]), float(warp[1, 2])
        if abs(fx - dx) <= 1.5 and abs(fy - dy) <= 1.5:
            dx, dy = fx, fy
    except cv2.error:
        pass
    return float(dx), float(dy), err[(0, 0)], best


# 1. Local alignment.
num = np.zeros((H, W, 2), np.float32)
den = np.full((H, W), 0.02, np.float32)  # far from every object the field is 0
moving = np.zeros((H, W), bool)
shifts = {}
for name in MOVING:
    m = part(name)
    if m.sum() < 30:
        continue
    dx, dy, e0, e1 = shift_of(m)
    shifts[name] = [round(dx, 2), round(dy, 2), round(e0, 1), round(e1, 1)]
    dm = cv2.distanceTransform((~m).astype(np.uint8), cv2.DIST_L2, 5)
    w = FINIAL_W * np.exp(-(dm / FINIAL_SIGMA) ** 2) if name.startswith("finial-") else np.exp(-(dm / SIGMA) ** 2)
    num += w[..., None] * np.float32([dx, dy])
    den += w
    moving |= m
# Everything else that is not wall (the window, the skirting, the floor) holds still.
still = ~wall & ~moving
den += np.exp(-(cv2.distanceTransform((~still).astype(np.uint8), cv2.DIST_L2, 5) / SIGMA) ** 2)
field = num / den[..., None]
gy, gx = np.mgrid[0:H, 0:W].astype(np.float32)
warped = cv2.remap(raw, gx + field[..., 0], gy + field[..., 1], cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
for name, (dx, dy, e0, e1) in shifts.items():
    print(f"  {name:12s} raw off by {dx:+.2f}, {dy:+.2f} request px (photo {dx * PW / W:+.1f}, {dy * PH / H:+.1f}); error {e0} -> {e1}")


def nearest(src):
    """For every pixel, the flat index of the nearest pixel of src, and the distance to it."""
    d, lb = cv2.distanceTransformWithLabels((~src).astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    ys, xs = np.nonzero(src)
    idx = np.zeros(lb.max() + 1, np.int64)
    idx[1:len(ys) + 1] = ys * W + xs
    return idx[lb], d


# 2. Ghost refill.
core = cv2.erode(obj.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
near_core, _ = nearest(core)
# The object's colour 2 px inside it, in the photo and as the model drew it (texture-greige: the model lit the
# left curtain's edge where the photo has it in shade, so only its own colour matches the ghost).
objcol = ph.reshape(-1, 3)[near_core.ravel()].reshape(H, W, 3)
objraw = warped.reshape(-1, 3)[near_core.ravel()].reshape(H, W, 3)
near_obj, d_obj = nearest(obj)
far = wall & (d_obj > GHOST_D) & (d_obj <= 2 * GHOST_D + 8)
k = (2 * 3 * GHOST_D + 1,) * 2
cnt = np.maximum(cv2.blur(far.astype(np.float32), k), 1e-3)[..., None]
wmean = cv2.blur(np.where(far[..., None], warped, 0), k) / cnt
wstd = np.sqrt(np.maximum(cv2.blur(np.where(far[..., None], warped ** 2, 0), k) / cnt - wmean ** 2, 0)).max(2)
# Far from the wallpaper: 2.5 times its own spread around there, 20-40 (a plain texture 20, a print 40). The
# raw's own object colour only on a plain ground: on a print (palms) it matches leaves of the print near the plant.
limit = np.clip(2.5 * wstd, 20, 40)
plain = limit < 40
to_obj = np.abs(warped - objcol).max(2)
to_obj = np.where(plain, np.minimum(to_obj, np.abs(warped - objraw).max(2)), to_obj)
to_wall = np.abs(warped - wmean).max(2)
zone = wall & (d_obj <= GHOST_D)
cand = zone & (to_obj < 40) & (to_wall > limit) & (to_obj < 0.6 * to_wall)
# A ghost is a strip grown out of an object's edge: the candidate pieces of 6 px or more that reach to within
# 3.5 px of the object (the stack's bands, 2 photo px, are refilled by the builder anyway).
# Not in a closed gap (between the right table's legs and the sofa arm, among the plant's leaves): there is no
# clean wallpaper within 4 px of it to fill it from, and the model's own shading there is fine.
n, cc, stats, _ = cv2.connectedComponentsWithStats(cand.astype(np.uint8), connectivity=8)
touch = np.unique(cc[cand & (d_obj <= 3.5)])
_, d_far = nearest(wall & (d_obj > GHOST_D))
open_ = np.full(n, np.inf, np.float32)
np.minimum.at(open_, cc[cand], d_far[cand])
ghost0 = np.isin(cc, [i for i in touch if i > 0 and stats[i, 4] >= 6 and open_[i] <= 4])
# Pieces leave a ragged hem beside a curtain (the model's wider hem, partly matched): each curtain edge pixel takes
# the reach of the ghost beside it, the largest within 4 px along the edge, and every wall pixel out to that reach
# is refilled, then a 1 px fringe. Only the curtains: between the table legs and the plant's leaves the wall is a
# small gap with no clean wallpaper to fill it from.
g0 = ghost0 & (lab == st.z("curtains")).ravel()[near_obj]
reach = np.zeros(H * W, np.float32)
np.maximum.at(reach, near_obj[g0], d_obj[g0])
reach = cv2.dilate(reach.reshape(H, W), np.ones((9, 9), np.uint8)).ravel()[near_obj]
ghost = zone & plain & (reach > 0) & (d_obj <= reach + 1)
# Beside the curtains' outer hems the model draws each hem 2-5 px wider than the photo has it, with its own shadow
# line beside it, too close to the wallpaper's colour to be a candidate (texture-greige, left hem: a pale strip at
# photo x 578-580 and a dark line at 576; texture-silver: a pale strip at x 574-578; floral-gold: a pale line 2 px
# out, luminance 111 on the charcoal ground's 78). The wallpaper is pulled in to the hem: per row, the wall's first
# span px beside the curtain sample the raw from k + i (span - k) / span px out, so the model's hem is pushed under
# the curtain and the paper eases into the raw at span. (A mirrored refill drew chevrons out of the palms' diagonal
# veins and paired texture-silver's flecks across the strip.) k is HEM_PX on a print, HEM_PX_PLAIN on a plain ground,
# whose pale hems reach further out; the span is HEM_SPAN, 6 px longer on a plain ground.
HEM_PX = 4
HEM_PX_PLAIN = 6
HEM_SPAN = 16  # photo px
cur = lab == st.z("curtains")
d_cur = cv2.distanceTransform((~cur).astype(np.uint8), cv2.DIST_L2, 3)
cols = np.arange(W)[None, :]
outer = (cols < 600 * W / PW) | (cols > 1080 * W / PW)
hem = wall & outer & (d_cur <= HEM_PX * W / PW)
print_hem = plain[hem].mean() < 0.5
k = (HEM_PX if print_hem else HEM_PX_PLAIN) * W / PW
span = (HEM_SPAN if print_hem else HEM_SPAN + 6) * W / PW
i = np.arange(int(np.ceil(span)) + 1, dtype=np.float32)
for side, (x0, x1) in (("left", (0, round(600 * W / PW))), ("right", (round(1080 * W / PW), W))):
    for y in range(round(42 * H / PH), round(447 * H / PH)):
        c = np.nonzero(cur[y, x0:x1])[0]
        if not c.size:
            continue
        e = x0 + (c.min() - 1 if side == "left" else c.max() + 1)  # the wall's first column beside the curtain
        step = -1 if side == "left" else 1
        xd = e + step * i.astype(int)
        if xd.min() < 0 or xd.max() >= W or not wall[y, xd].all():
            continue
        xs = e + step * (k + i * (span - k) / span)
        for ch in range(3):
            warped[y, xd, ch] = np.interp(xs, np.arange(W, dtype=np.float32), warped[y, :, ch])
print(f"wall {look}: outer hems {100 * plain[hem].mean():.0f}% plain: pulled in by {k * PW / W:.0f} photo px over {span * PW / W:.0f}")
ghost = zone & (cv2.dilate((ghost | ghost0).astype(np.uint8), np.ones((3, 3), np.uint8)) > 0)
# The print's dark red stem just left of the right table's front-left leg (photo x 1226-1238, down to the skirting):
# every raw redrew it as a fourth, brown table leg that stops at the skirting (FEAT-005). It is wallpaper: refilled.
# Round each finial the raws draw a soft dark crescent (the finial redrawn a little larger, or its own shadow, which the
# photo does not have: there the wall beside the finial is a pale halo), too light to be a ghost candidate: the wall
# within FINIAL_RING photo px of each finial is refilled (FEAT-005).
# The ring takes the request pixels the nearest-neighbour labels call rod too: the warp drags the raw's finial edge onto
# them, and at photo scale they are wall.
ring = np.zeros((H, W), bool)
for nm in ("finial-left", "finial-right"):
    d_f = cv2.distanceTransform((~part(nm)).astype(np.uint8), cv2.DIST_L2, 5)
    r_f = np.where(plain, FINIAL_RING, FINIAL_RING_PRINT) * W / PW  # on a print a wide smooth ring would erase the print
    ring |= (d_f > 0) & (d_f <= r_f) & (~obj | (lab == st.z("front")))
ghost |= ring
# ...whose low frequencies come from the wallpaper beyond FINIAL_CLEAR photo px of the finials (some raws drew a soft
# shadow round the left finial, out to about 10 px, that an inpaint from the ring's edge carries in).
far_f = np.ones((H, W), bool)
for nm in ("finial-left", "finial-right"):
    far_f &= cv2.distanceTransform((~part(nm)).astype(np.uint8), cv2.DIST_L2, 5) > FINIAL_CLEAR * W / PW
# Per look, REFILL in items/wall.py: boxes of wall where the raw drew an object wider than the photo has it.
for x0, y0, x1, y1 in PRINT_AS_OBJECT + CUSHION_TIP + getattr(ll.config("wall"), "REFILL", {}).get(look, []):
    ghost[round(y0 * H / PH):round(y1 * H / PH), round(x0 * W / PW):round(x1 * W / PW)] |= wall[round(y0 * H / PH):round(y1 * H / PH), round(x0 * W / PW):round(x1 * W / PW)]
known = wall & ~ghost
low = cv2.inpaint(warped.clip(0, 255).astype(np.uint8), (~known).astype(np.uint8), 5, cv2.INPAINT_TELEA).astype(np.float32)
near_known, _ = nearest(known)
qy, qx = np.divmod(near_known, W)
py, px = np.mgrid[0:H, 0:W]
ry, rx = np.clip(2 * qy - py, 0, H - 1), np.clip(2 * qx - px, 0, W - 1)
mir = np.where(known[ry, rx][..., None], warped[ry, rx], warped[qy, qx])
blur = lambda im: cv2.GaussianBlur(im, (0, 0), 1.6)
fine = mir - blur(mir)
# In the finial rings the mirrored texture can bring the raw's own crescent back from beyond the ring: grain only (+-6).
fine = np.where(ring[..., None], np.clip(fine, -6, 6), fine)
src_f = (wall & far_f & ~ghost).astype(np.float32)
low_f = cv2.GaussianBlur(warped * src_f[..., None], (0, 0), 6) / np.maximum(cv2.GaussianBlur(src_f, (0, 0), 6), 1e-4)[..., None]
low = np.where(ring[..., None], low_f, low)
fill = blur(low) + fine
soft = cv2.GaussianBlur(ghost.astype(np.float32), (0, 0), 0.8)
soft = np.maximum(soft, np.minimum(1, 1.6 * cv2.GaussianBlur(ring.astype(np.float32), (0, 0), 2.5)))  # the rings fade out over ~4 px
soft = soft[..., None] * (wall | ring)[..., None]
out = warped * (1 - soft) + fill * soft

# 2b. The plain strip under the sill (opt-in per look, APRON_CLEAN in items/wall.py). Between the curtains, under the
# sill and above the sofa's back, every raw keeps a plain strip; texture-silver and floral-gold drew faint ghosts of the
# back cushions' tops in it (dashes 5-15 photo px wide, 3-8 px above the sofa), which no wallpaper beside it can refill.
# Per row, each wall pixel of the strip takes the median of the strip's wall pixels within APRON_HALF photo px, plus
# the raw's own grain (+-2); the strip's light from top to bottom stays the raw's.
APRON, APRON_HALF = (722, 427, 956, 446), 20  # photo px
if look in getattr(ll.config("wall"), "APRON_CLEAN", []):
    ax0, ay0, ax1, ay1 = round(APRON[0] * W / PW), round(APRON[1] * H / PH), round(APRON[2] * W / PW), round(APRON[3] * H / PH)
    az, sub = wall[ay0:ay1, ax0:ax1], out[ay0:ay1, ax0:ax1].copy()
    half = round(APRON_HALF * W / PW)
    med = sub.copy()
    for yy in range(sub.shape[0]):
        for xx in range(sub.shape[1]):
            m = az[yy, max(0, xx - half):xx + half + 1]
            if az[yy, xx] and m.any():
                med[yy, xx] = np.median(sub[yy, max(0, xx - half):xx + half + 1][m], 0)
    grain = np.clip(sub - cv2.GaussianBlur(sub, (0, 0), 1.0), -2, 2)
    out[ay0:ay1, ax0:ax1] = np.where(az[..., None], med + grain, sub)
    print(f"wall {look}: strip under the sill smoothed, max change {np.abs(out[ay0:ay1, ax0:ax1] - sub).max():.0f}")

# 3. Colour match (opt-in per look, MATCH = {look: strength} in items/wall.py), for a look whose model raws keep
# drawing a colour the client's paper does not have (palms-green: golden fronds in all five requests, b +10 to +16
# on the lightest third against the client's photo). The wall's a and b are moved, per lightness, towards the
# client's reference as it would look in this room: the reference under the room's warm cast (the common cast fitted
# on the room's neutrals, B/G 0.936 R/G 1.111 at L50 to 0.974 / 1.044 at L90), at the wall's exposure, matched rank
# for rank in 16 lightness bands. Lightness, pattern and texture stay the model's; only colour moves.
match = getattr(ll.config("wall"), "MATCH", {}).get(look, 0)
if match:
    to_lab = lambda im: cv2.cvtColor(np.clip(im / 255, 0, 1).astype(np.float32), cv2.COLOR_BGR2LAB)
    ref = cv2.imread(f"{OUT}/ref-{look}.png").astype(np.float32)
    t = np.clip((to_lab(ref)[..., 0] - 50) / 40, 0, 1)
    ref[..., 0] *= 0.936 + (0.974 - 0.936) * t
    ref[..., 2] *= 1.111 + (1.044 - 1.111) * t
    Y = lambda im: im[..., 0] * 0.0722 + im[..., 1] * 0.7152 + im[..., 2] * 0.2126
    ref = np.clip(ref * (np.median(Y(out)[wall]) / max(np.median(Y(ref)), 1)), 0, 255)
    rl, ol = to_lab(ref).reshape(-1, 3), to_lab(out)
    w = ol[wall]
    q = np.linspace(0, 1, 17)
    rq, wq = np.quantile(rl[:, 0], q), np.quantile(w[:, 0], q)
    centre, delta = [], []
    for i in range(16):
        rs = rl[(rl[:, 0] >= rq[i]) & (rl[:, 0] <= rq[i + 1])]
        ws = w[(w[:, 0] >= wq[i]) & (w[:, 0] <= wq[i + 1])]
        centre.append(np.median(ws[:, 0]))
        delta.append(np.median(rs[:, 1:], 0) - np.median(ws[:, 1:], 0))
    centre, delta = np.array(centre), np.array(delta)
    shift = np.stack([np.interp(ol[..., 0], centre, delta[:, c]) for c in (0, 1)], -1) * match
    ol[..., 1:] += np.where(wall[..., None], shift, 0)
    out = cv2.cvtColor(ol, cv2.COLOR_LAB2BGR) * 255
    print(f"wall {look}: colour match {match}, a/b shift per lightness band: " + " ".join(f"{d[0]:+.1f}/{d[1]:+.1f}" for d in delta * match))
cv2.imwrite(f"{OUT}/raw-{look}.png", out.clip(0, 255).round().astype(np.uint8))

n, cc, stats, _ = cv2.connectedComponentsWithStats(ghost.astype(np.uint8), connectivity=8)
comps = sorted([(int(stats[i, 4]), stats[i, :4].tolist()) for i in range(1, n)], reverse=True)
print(f"wall {look}: {int(ghost.sum())} ghost px left after the alignment, at request scale, in {len(comps)} strips")
for a, (x, y, w, h) in comps[:8]:
    print(f"  {a:5d} px at x {x}-{x + w}, y {y}-{y + h} (photo x {round(x * PW / W)}, y {round(y * PH / H)})")
with open(f"{OUT}/deghost-{look}.json", "w") as fh:
    json.dump({"look": look, "shifts_request_px": shifts, "ghost_px": int(ghost.sum()), "repaired_sha256": digest(f"{OUT}/raw-{look}.png"),
               "strips": [[a] + b for a, b in comps]}, fh, indent=1)
# Sheet: around each moved object's edge, and the largest strips left.
spots = []
for name in shifts:
    if abs(shifts[name][0]) + abs(shifts[name][1]) >= 1.5:
        edge = part(name) & ~cv2.erode(part(name).astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & (cv2.dilate(wall.astype(np.uint8), np.ones((5, 5), np.uint8)) > 0)
        ys, xs = np.nonzero(edge)
        if len(ys):
            i = len(ys) // 2
            spots.append((xs[i], ys[i]))
spots += [(x + w // 2, y + h // 2) for a, (x, y, w, h) in comps[:4]]
tiles = []
for cx, cy in spots:
    x0, y0 = int(np.clip(cx - 32, 0, W - 64)), int(np.clip(cy - 24, 0, H - 48))
    z = lambda im: cv2.resize(im[y0:y0 + 48, x0:x0 + 64].clip(0, 255).astype(np.uint8), None, fx=3, fy=3, interpolation=cv2.INTER_NEAREST)
    show = lambda im: np.where(wall[..., None], im, ph)  # the photo outside the wall, as the page shows it
    tiles.append(np.hstack([z(ph), np.full((144, 3, 3), 255, np.uint8), z(show(raw)), np.full((144, 3, 3), 255, np.uint8), z(show(out))]))
if tiles:
    cv2.imwrite(f"{OUT}/deghost-{look}.jpg", np.vstack(sum([[t, np.full((3, t.shape[1], 3), 40, np.uint8)] for t in tiles], [])), [cv2.IMWRITE_JPEG_QUALITY, 92])
