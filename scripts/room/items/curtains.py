# The curtains: both panels, edited in the whole photo (generate-curtains.mjs), built by build-layers.py.
# Light, sharpening and swatch as build-room.mjs had them, so the approved looks keep their look.
REQUEST = "photo"
SRC_DIR = ".stock/room"
ORIG = "peach"
# Only the client's own fabrics (decisions.md): sage was made from text and is gone. arcs-beige (fidelity check,
# 19 Dec 2026): the first raw (raw-arcs-beige-v1.png) drew its fans of arcs about 45-50 cm (about 2.5 down the
# 1.2 m drop), where Polyester.png's threads (12-14 px apart, about 1 mm assumed) put the client's at 10-17 cm;
# the second request, with that size in the prompt, draws about eight fans down each panel.
LOOKS = ["weave-beige", "weave-green", "jacquard-blue", "jacquard-taupe", "crosshatch-grey", "arcs-beige", "velvet-fuchsia",
         "velvet-green"]
# Window light, picked from previews at 0.4-0.8: sage 0.75 matches its glow without washing the green out;
# the pale weave 0.7, as 0.8 flattens its inner edges towards white; the grey-green weave 0.7, as at 0.8
# the right panel's inner edge turns pale.
# The client's other fabrics (room-curtains, 19 Dec 2026): the grey jacquard 0.6, as at 0.8 the right panel's
# inner third turns pale and its pattern fades; the taupe jacquard, grey crosshatch, beige arcs and both
# velvets 0.6 too, as at 0.8 the right panel's inner third washes out towards white (pale pink, pale mint).
LIGHT = {"weave-beige": 0.7, "weave-green": 0.7, "jacquard-blue": 0.6,
         "jacquard-taupe": 0.6, "crosshatch-grey": 0.6, "arcs-beige": 0.6,
         "velvet-fuchsia": 0.6, "velvet-green": 0.6}
# Highlight shoulder per look (build-layers.py): the grey jacquard's raw draws its inner glow rims flat white
# (0.072% of the panels at 255 on all channels before any light pass), so values above 240 roll off to 252.
HIGHLIGHT = {"jacquard-blue": 240}
BROAD = "blur16"
SHARPEN = 0.45
RING = False  # build-room.mjs never matched exposure; the approved looks stay as they are
# sharp WebP options for the look layers: q92 with sharp RGB->YUV keeps every curtain look within p99 8
# of its final (q88: the grey-green weave p99 12).
ENCODE = {"quality": 92, "smartSubsample": True}
# Per look (build-layers.py ENCODE_LOOK): the fuchsia velvet's saturated pinks stay p99 10 even at q97 (43 KB at 1672);
# near-lossless 40 keeps it p99 4 at 56 KB. The pale weave after the edge pull is p99 9 at q92, q95 (34 KB).
ENCODE_LOOK = {"velvet-fuchsia": {"nearLossless": True, "quality": 40}, "weave-beige": {"quality": 95, "smartSubsample": True}}
# The outer edges (build-layers.py EDGE_PULL, layerlib.edge_pull): the raws start their fabric 1-4 px inside the
# photo's outer edge in places, with the old wallpaper's leaves in between (velvet-fuchsia's left heading,
# jacquard-blue's right hem), a line along the curtain over a new wallpaper, and their headings' tops a little low
# under the rod, with the old peach heading above (velvet-fuchsia: x 590-593, y 39-40). The fabric is pulled out to
# the outline: (side, x0, x1, y0, y1).
# The inner edges too where the wall strip above the window is behind them (down to y 80; jacquard-blue: peach at
# x 717-719, y 45-75).
EDGE_PULL = [("left", 540, 625, 42, 447), ("right", 1055, 1130, 42, 447), ("top", 584, 722, 25, 75), ("top", 955, 1092, 25, 75),
             ("right", 690, 735, 42, 80), ("left", 940, 985, 42, 80)]
SWATCH = (614, 157, 708, 251)  # build-room.mjs: (470 sx, 120 sy) and 72 s1, the left panel's lit middle
PROFILE = {"cols": [(577, 60, 726, 400), (950, 60, 1097, 400)]}  # curtain-checks.py
# Outer and inner edges of both panels, the heading under the rod, the hems behind the sofa (curtain-checks.py).
EDGES = [(552, 120, 612, 170), (695, 120, 755, 170), (920, 120, 980, 170), (1068, 120, 1128, 170), (600, 22, 660, 72), (1000, 22, 1060, 72),
         (560, 410, 620, 460), (1050, 410, 1110, 460), (700, 380, 760, 430), (920, 380, 980, 430)]
# look: (folder/file under image_genaration/png, crop box in its own pixels[, (white box, strength)]), as curtain-refs.py.
REFS = {
    "weave-beige": ("Curtains fabric/Bocule (1)", (600, 1600, 3400, 4400)),
    "weave-green": ("Curtains fabric/Bocule", (300, 1300, 2700, 3700), ((60, 100, 300, 500), 0.7)),
    "jacquard-blue": ("Curtains fabric/Jacquard (1)", (800, 400, 2900, 3800)),
    "jacquard-taupe": ("Curtains fabric/Jacquard", (500, 400, 2900, 3400), ((10, 3780, 120, 3930), 0.7)),
    "crosshatch-grey": ("Curtains fabric/Polyester (1)", (300, 400, 2600, 3200)),
    "arcs-beige": ("Curtains fabric/Polyester", (100, 200, 2900, 3800)),
    "velvet-fuchsia": ("Curtains fabric/Velvet (1)", (1300, 1500, 2900, 4500)),
    "velvet-green": ("Curtains fabric/Velvet", (1500, 1700, 3200, 3900), ((0, 400, 150, 520), 0.7)),
}
