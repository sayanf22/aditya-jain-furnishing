# Builds an item's looks as layers on the depth stack (plan.md D2/D3), from the raws the image edit requests
# left in the item's SRC_DIR (scripts/room/items/<item>.py). Per look:
#   1. Align the raw (ECC translation at request scale) on the request area around the item.
#   2. Map it into the photo: a whole-photo request is scaled up with lanczos and sharpened (sharp, as
#      build-room.mjs did); a crop request is scaled down into its crop.
#   3. RING: match exposure per channel in a ring 4-12 px outside the item, where the raw kept the photo
#      (RING = "lum": one luminance gain for all three channels).
#   4. Light pass (build-room.mjs compose()): the original's broad light over its shade, to the power
#      s = LIGHT[look], brightens the new material. broad is a blur 16 (BROAD 'blur16') or, for patterned
#      items, a 2-D quadratic fit over the item (BROAD 'fit2'), so the old pattern does not print through.
#   5. The layer: the new pixels inside the item (alpha 1); in the item's 2 px bands its own colour filled in
#      from its clean interior, opaque where the item is the back and at the stack's alpha where it is the front.
#
#   python scripts/room/build-layers.py <item> [look ...]       (default: every look in LOOKS)
#   python scripts/room/build-layers.py <item> --preview <look> <s> [<s> ...]   -> .stock/room/<item>/light-<look>.png
#   python scripts/room/build-layers.py <item> --orig-swatch     -> public/demo/room/<item>/<ORIG>-swatch.webp
#   -> .stock/room/<item>/layer-<look>.png (straight alpha, the item's box), final-<look>.png (the room with only
#      this item changed), build-<look>.json (shift, gains, light); public/demo/room/<item>/<look>-<w>.webp
#      (sharp, the item's ENCODE options), <look>-swatch.webp
import json
import os
import subprocess
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np
from PIL import Image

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
PUB = f"{ll.PUBLIC}/{item}"
os.makedirs(OUT, exist_ok=True)
os.makedirs(PUB, exist_ok=True)
lum = lambda im: im[..., 2] * 0.2126 + im[..., 1] * 0.7152 + im[..., 0] * 0.0722


def request_image():
    """The picture the request edited, 1280x720, and the item's mask in it."""
    if cfg.REQUEST == "photo":
        return cv2.resize(ph, (1280, 720), interpolation=cv2.INTER_AREA), cv2.resize(LAB.astype(np.uint8), (1280, 720), interpolation=cv2.INTER_NEAREST) > 0
    x0, y0, x1, y1 = cfg.REQUEST
    assert (x1 - x0) * 9 == (y1 - y0) * 16, "REQUEST crop must be 16:9"
    return (cv2.resize(ph[y0:y1, x0:x1], (1280, 720), interpolation=cv2.INTER_LANCZOS4),
            cv2.resize(LAB[y0:y1, x0:x1].astype(np.uint8), (1280, 720), interpolation=cv2.INTER_NEAREST) > 0)


def align(raw):
    """ECC translation of the raw against the request, on the left and right halves of the request area
    minus the item grown 14 px (ported from the former build-cushions.py); the raw resampled back onto the request."""
    ref, m = request_image()
    g = lambda im: cv2.GaussianBlur(cv2.cvtColor(im, cv2.COLOR_BGR2GRAY), (0, 0), 1.0)
    keep = ~ll.dil(m, 14)
    shifts = []
    for name, (a, b) in {"left": (0, 640), "right": (640, 1280)}.items():
        win = np.zeros((720, 1280), np.uint8)
        win[:, a:b] = 255
        win[~keep] = 0
        if win.sum() < 255 * 2000:
            continue
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(g(ref), g(raw), warp, cv2.MOTION_TRANSLATION, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), win, 1)
        except cv2.error:
            continue
        shifts.append((name, float(warp[0, 2]), float(warp[1, 2])))
    dx = float(np.mean([s[1] for s in shifts])) if shifts else 0.0
    dy = float(np.mean([s[2] for s in shifts])) if shifts else 0.0
    mat = np.float32([[1, 0, dx], [0, 1, dy]])
    return cv2.warpAffine(raw, mat, (1280, 720), flags=cv2.INTER_LANCZOS4 | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE), (dx, dy), shifts


SHARP = """const sharp = require("sharp");
const [src, out, w, h, s] = process.argv.slice(1);
(async () => {
  const scaled = await sharp(src).removeAlpha().resize(+w, +h, { fit: "fill", kernel: "lanczos3" }).png().toBuffer();
  await (+s > 0 ? sharp(scaled).sharpen({ sigma: +s }) : sharp(scaled)).png().toFile(out);
})();"""


ENC = """const sharp = require("sharp");
const [opts, ...files] = process.argv.slice(1);
(async () => {
  for (let i = 0; i < files.length; i += 2) await sharp(files[i]).webp({ effort: 6, ...JSON.parse(opts) }).toFile(files[i + 1]);
})();"""


def to_photo(aligned, look):
    """The aligned raw in photo space (float BGR, the whole photo)."""
    if cfg.REQUEST == "photo":
        src, out = f"{OUT}/aligned-{look}.png", f"{OUT}/scaled-{look}.png"
        cv2.imwrite(src, aligned.clip(0, 255).round().astype(np.uint8))
        subprocess.run(["node", "-e", SHARP, src, out, str(W), str(H), str(cfg.SHARPEN if W > 1280 else 0)], check=True)
        return cv2.imread(out).astype(np.float32)
    x0, y0, x1, y1 = cfg.REQUEST
    gen = ph.copy()
    gen[y0:y1, x0:x1] = cv2.resize(aligned, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    return gen


BROAD_IMG, FIT = ll.broad_light(ph, LAB, cfg.BROAD)
_dark = np.argsort(lum(BROAD_IMG)[LAB])[: int(np.ceil(LAB.sum() / 5))]
SHADE = BROAD_IMG[LAB][_dark].mean(0)
FABRIC = cv2.GaussianBlur(ll.ero(LAB, 2).astype(np.float32), (0, 0), 2)
INTERIOR, AS_FRONT, AS_BACK = st.item(item)
CLEAN = st.clean(item)
SPILL = ll.spill_weight(st, ph, item, **cfg.SPILL) if getattr(cfg, "SPILL", None) else None


def build_look(look, s):
    """The layer (box BGR float, alpha float) and what was measured."""
    raw = cv2.imread(f"{cfg.SRC_DIR}/raw-{look}.png").astype(np.float32)
    assert raw.shape[:2] == (720, 1280), raw.shape
    aligned, (dx, dy), shifts = align(raw)
    gen = to_photo(aligned, look)
    info = {"look": look, "shift": [round(dx, 3), round(dy, 3)], "shifts": [[n, round(a, 3), round(b, 3)] for n, a, b in shifts], "s": s, "broad": cfg.BROAD}
    if getattr(cfg, "FRONT_FACE", None):
        # Opt-in (FRONT_FACE = the object under the item's front edge): the raw's front edge moved onto the photo's.
        gen, face = ll.front_face(gen, ph, LAB, st.labels == st.z(cfg.FRONT_FACE))
        on = face[face > 0]
        info["front_face_px"] = [round(float(np.median(on)), 2), round(float(on.max()), 2), int(on.size)] if on.size else [0, 0, 0]
    if getattr(cfg, "EDGE_PULL", None):
        # Opt-in (EDGE_PULL = {side: zone}): the raw's fabric pulled out to the outline along the outer edges.
        gen, info["edge_pull_k"] = ll.edge_pull(gen, LAB, cfg.EDGE_PULL, old=ph)
    if cfg.RING:
        area = np.ones((H, W), bool)
        if cfg.REQUEST != "photo":
            x0, y0, x1, y1 = cfg.REQUEST
            area[:] = False
            area[y0:y1, x0:x1] = True
        # As the approved cushion build (the former build-cushions.py): the ring lies outside the item plus wherever the raw drew it a little larger
        # (pixels within 8 px that changed a lot), so new material never counts as surroundings.
        diff = cv2.GaussianBlur(np.abs(gen - ph).max(2), (3, 3), 0)
        grown = (LAB | ((diff > 28) & ll.dil(LAB, 8))).astype(np.uint8)
        cs, _ = cv2.findContours(grown, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
        region = np.zeros((H, W), np.uint8)
        cv2.drawContours(region, [c for c in cs if cv2.contourArea(c) > 200], -1, 1, cv2.FILLED)
        ring = ll.dil(region, 12) & ~ll.dil(region, 4) & (diff < 30) & area
        gain = np.array([np.median(ph[..., c][ring]) / max(np.median(gen[..., c][ring]), 1) for c in range(3)], np.float32)
        if cfg.RING == "lum":
            # Opt-in (RING = "lum"): one gain from the ring's luminance, so the ring matches exposure only and keeps the
            # raw's colour (the wall's ring lies on the objects in front of it, whose colour the model shifts on its own).
            gain = np.full(3, np.median(lum(ph)[ring]) / max(np.median(lum(gen)[ring]), 1), np.float32)
        # A gain over 1 fades out above 200, so white yarn is not pushed flat to 255 (the striped look's
        # stripes were, 0.11% of the cushions, at the approved build's gain of 1.03).
        knee = 1 - np.clip((gen - 200) / 55, 0, 1) ** 2
        gen = np.clip(gen + gen * (gain - 1) * np.where(gain > 1, knee, 1), 0, 255)
        info["ring_gain_bgr"] = [round(float(g), 4) for g in gain]
        info["ring_px"] = int(ring.sum())
    if s > 0:
        room = 1 - (gen / 255) ** 2
        g = 1 + (np.minimum(1.45, np.maximum(1, BROAD_IMG / SHADE) ** s) - 1) * FABRIC[..., None] * room
        gen = np.minimum(255, gen * g)
    knee = getattr(cfg, "HIGHLIGHT", {}).get(look)
    if knee:
        # Opt-in per look (HIGHLIGHT = {look: knee} in the item's config): a smooth shoulder from the knee up to 252,
        # for a raw whose own glow rim is drawn flat at 255. Slope 1 at the knee, so nothing below it changes.
        t = np.clip((gen - knee) / (255 - knee), 0, 1)
        gen = np.where(gen > knee, knee + (255 - knee) * (t - 3 / (255 - knee) * t * t), gen)
        info["highlight_knee"] = knee
    if FIT:
        info["fit"] = FIT
    info["shade_bgr"] = [round(float(v), 2) for v in SHADE]
    # BAND_OWN "front" (opt-in): where the item is the front, its band keeps the new pixels (layerlib.fill_from).
    fill = ll.fill_from(gen, CLEAN, AS_FRONT | AS_BACK, own=AS_FRONT if getattr(cfg, "BAND_OWN", None) == "front" else None)
    rgb = np.where(INTERIOR[..., None], gen, np.where((AS_FRONT | AS_BACK)[..., None], fill, 0))
    a = np.where(INTERIOR | AS_BACK, 1.0, np.where(AS_FRONT, st.alpha, 0.0)).astype(np.float32)
    if SPILL:
        # Opt-in (SPILL in the item's config): the original's colour that spills just outside the outline is covered
        # by the new look's own edge (layerlib.spill_weight / spill_cover).
        rgb, a = ll.spill_cover(ph, rgb, a, SPILL)
        info["spill_px"] = int((SPILL[0] > 0).sum())
    x0, y0, x1, y1 = BOX
    outside = a.copy()
    outside[y0:y1, x0:x1] = 0
    assert outside.max() == 0, f"{item} box {BOX} too small"
    return (BOX, rgb[y0:y1, x0:x1].astype(np.float32), a[y0:y1, x0:x1]), info


def swatch(im, look, path):
    """96 px from SWATCH; cushions: the print with the plain fabric in the lower-right half (as the former build-cushions.py made it)."""
    take = lambda b: cv2.resize(im[b[1]:b[3], b[0]:b[2]].clip(0, 255).astype(np.uint8), (96, 96), interpolation=cv2.INTER_AREA if b[2] - b[0] >= 96 else cv2.INTER_CUBIC).astype(np.float32)
    out = take(cfg.SWATCH)
    if hasattr(cfg, "SWATCH_PLAIN") and look not in cfg.SAME:
        yy, xx = np.mgrid[0:384, 0:384]
        t = cv2.resize(((xx + yy) > 384).astype(np.float32), (96, 96), interpolation=cv2.INTER_AREA)[..., None]
        out = out * (1 - t) + take(cfg.SWATCH_PLAIN) * t
    Image.fromarray(cv2.cvtColor(out.round().astype(np.uint8), cv2.COLOR_BGR2RGB)).save(path, "WEBP", quality=85, method=6)


def write(look):
    layer, info = build_look(look, cfg.LIGHT.get(look, 0))
    box, bgr, a = layer
    rgba8 = ll.to_rgba8(bgr, a)
    cv2.imwrite(f"{OUT}/layer-{look}.png", cv2.cvtColor(rgba8, cv2.COLOR_RGBA2BGRA))
    final = ll.compose(st, ph, {item: look})  # reads the layer PNG just written, and the edge layers
    cv2.imwrite(f"{OUT}/final-{look}.png", final.clip(0, 255).round().astype(np.uint8))
    # Each width as a straight-alpha PNG, then sharp encodes them all with the item's ENCODE options, or the
    # look's own (opt-in, ENCODE_LOOK = {look: options}, for a look the item's options leave above p99 8)
    # (PIL cannot do sharp RGB->YUV or near-lossless).
    enc = getattr(cfg, "ENCODE_LOOK", {}).get(look, cfg.ENCODE)
    pairs = []
    for w in ll.WIDTHS:
        if w == W:
            r, al = bgr, a
        else:
            sc = w / W
            r, al = ll.resize_rgba(bgr, a, (max(1, round((box[2] - box[0]) * sc)), max(1, round((box[3] - box[1]) * sc))))
        src = f"{OUT}/enc-{look}-{w}.png"
        cv2.imwrite(src, cv2.cvtColor(ll.to_rgba8(r, al), cv2.COLOR_RGBA2BGRA))
        pairs += [src, f"{PUB}/{look}-{w}.webp"]
    subprocess.run(["node", "-e", ENC, json.dumps(enc), *pairs], check=True)
    sizes = [f"{w}: {os.path.getsize(f'{PUB}/{look}-{w}.webp') / 1024:.1f} KB" for w in ll.WIDTHS]
    swatch(final, look, f"{PUB}/{look}-swatch.webp")
    with open(f"{OUT}/build-{look}.json", "w") as fh:
        json.dump(info, fh, indent=1)
    gains = f", ring gain B,G,R {info['ring_gain_bgr']} ({info['ring_px']} px)" if "ring_gain_bgr" in info else ""
    print(f"{item} {look}: shift {info['shift'][0]:+.2f},{info['shift'][1]:+.2f} (" + ", ".join(f"{n} {x:+.2f},{y:+.2f}" for n, x, y in info["shifts"]) + f"){gains}, s {info['s']}; " + ", ".join(sizes))


if "--preview" in args:
    i = args.index("--preview")
    look, ss = args[i + 1], [float(v) for v in args[i + 2:]]
    x0, y0, x1, y1 = BOX
    tiles = [ll.label(ll.zoom(ph, BOX, 1.5), "original")]
    for s in ss:
        layer, _ = build_look(look, s)
        tiles.append(ll.label(ll.zoom(ll.compose(st, ph, {item: look}, {item: layer}), BOX, 1.5), f"{look} s {s}"))
    wide = (x1 - x0) > (y1 - y0)
    sheet = ll.vstack(tiles) if wide else np.hstack(sum([[t, np.full((t.shape[0], 10, 3), 40, np.uint8)] for t in tiles], [])[:-1])
    cv2.imwrite(f"{OUT}/light-{look}.png", sheet)
    print("preview", f"{OUT}/light-{look}.png")
else:
    orig_swatch = "--orig-swatch" in args
    looks = [a for a in args if a != "--orig-swatch"] or ([] if orig_swatch else cfg.LOOKS)
    for look in looks:
        write(look)
    if orig_swatch:
        swatch(ph, cfg.ORIG, f"{PUB}/{cfg.ORIG}-swatch.webp")
        print(f"{item} {cfg.ORIG}: swatch from the photo")
