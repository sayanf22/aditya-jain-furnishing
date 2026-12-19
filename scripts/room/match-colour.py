# Colour match of a model raw (opt-in per look, MATCH = {look: strength} in items/<item>.py), for a look whose model
# raws keep drawing the client's fabric warmer or richer than the client's photo has it (sofa: jacquard-red, print-chevron
# and print-paisley after three requests each, mean dE(ab) 4.1-4.9; .stock/room/fidcolour.py). The same match as
# deghost-wall.py's step 3 (the wall runs that one): the item's a and b are moved, per lightness, towards the client's
# reference as it would look in this room: the reference under the room's warm cast (the common cast fitted on the
# room's neutrals, B/G 0.936 R/G 1.111 at L50 to 0.974 / 1.044 at L90), at the item's exposure, matched rank for rank
# in 16 lightness bands. Lightness, pattern and texture stay the model's; only colour moves, and only on the item.
#
#   python scripts/room/match-colour.py <item> <look>    (after each new raw, before build-layers.py)
#   -> <SRC_DIR>/raw-<look>-model.png (the model's raw, kept), raw-<look>.png (matched), match-<look>.json
import hashlib
import json
import os
import shutil
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np

item, look = sys.argv[1], sys.argv[2]
cfg = ll.config(item)
strength = getattr(cfg, "MATCH", {}).get(look, 0)
OUT = cfg.SRC_DIR
raw_path, model = f"{OUT}/raw-{look}.png", f"{OUT}/raw-{look}-model.png"
log = f"{OUT}/match-{look}.json"
digest = lambda p: hashlib.sha256(open(p, "rb").read()).hexdigest()
prev = json.load(open(log)) if os.path.exists(log) else {}
# raw-<look>.png is the model's own unless it is the matched file this script wrote last (a new request with --again
# replaces it with a new model raw).
if not os.path.exists(model) or digest(raw_path) != prev.get("matched_sha256"):
    shutil.copyfile(raw_path, model)
raw = cv2.imread(model).astype(np.float32)
H, W = raw.shape[:2]

st = ll.Stack()
own = (st.labels == st.z(item)).astype(np.float32)
interior = ll.ero(st.item(item)[0], 3).astype(np.float32)
if cfg.REQUEST != "photo":
    x0, y0, x1, y1 = cfg.REQUEST
    own, interior = own[y0:y1, x0:x1], interior[y0:y1, x0:x1]
# The item's pixels at request scale (any coverage), and its interior for the statistics.
item_px = cv2.resize(own, (W, H), interpolation=cv2.INTER_AREA) > 0
stat_px = cv2.resize(interior, (W, H), interpolation=cv2.INTER_AREA) > 0.99

to_lab = lambda im: cv2.cvtColor(np.clip(im / 255, 0, 1).astype(np.float32), cv2.COLOR_BGR2LAB)
Y = lambda im: im[..., 0] * 0.0722 + im[..., 1] * 0.7152 + im[..., 2] * 0.2126
out = raw
delta = np.zeros((16, 2))
if strength:
    ref = cv2.imread(f"{OUT}/ref-{look}.png").astype(np.float32)
    t = np.clip((to_lab(ref)[..., 0] - 50) / 40, 0, 1)
    ref[..., 0] *= 0.936 + (0.974 - 0.936) * t
    ref[..., 2] *= 1.111 + (1.044 - 1.111) * t
    ref = np.clip(ref * (np.median(Y(raw)[stat_px]) / max(np.median(Y(ref)), 1)), 0, 255)
    rl, ol = to_lab(ref).reshape(-1, 3), to_lab(raw)
    w = ol[stat_px]
    q = np.linspace(0, 1, 17)
    rq, wq = np.quantile(rl[:, 0], q), np.quantile(w[:, 0], q)
    centre, d = [], []
    for i in range(16):
        rs = rl[(rl[:, 0] >= rq[i]) & (rl[:, 0] <= rq[i + 1])]
        ws = w[(w[:, 0] >= wq[i]) & (w[:, 0] <= wq[i + 1])]
        centre.append(np.median(ws[:, 0]))
        # The reference's colour at the band's own lightness: a and b scale with L for the same surface under less
        # or more light, and the item's shade (the gaps between cushions) is darker than any thread in the flat
        # reference. Without it the darkest band of the red jacquard took a +12 a.
        k = np.clip(np.median(ws[:, 0]) / max(np.median(rs[:, 0]), 1), 0.3, 1.5)
        d.append(np.median(rs[:, 1:], 0) * k - np.median(ws[:, 1:], 0))
    centre, delta = np.array(centre), np.array(d) * strength
    shift = np.stack([np.interp(ol[..., 0], centre, delta[:, c]) for c in (0, 1)], -1)
    ol[..., 1:] += np.where(item_px[..., None], shift, 0)
    out = cv2.cvtColor(ol, cv2.COLOR_LAB2BGR) * 255
    out = np.where(item_px[..., None], out, raw)
cv2.imwrite(raw_path, out.clip(0, 255).round().astype(np.uint8))
json.dump({"strength": strength, "model_sha256": digest(model), "matched_sha256": digest(raw_path),
           "ab_shift_per_band": delta.round(2).tolist()}, open(log, "w"), indent=1)
print(f"{item} {look}: colour match {strength}, a/b shift per lightness band: " + " ".join(f"{a:+.1f}/{b:+.1f}" for a, b in delta))
