# The ottoman's upholstered top rim and sides (not the tray or anything on it), edited in a crop at 2.22x.
REQUEST = (541, 554, 1117, 878)
SRC_DIR = ".stock/room/ottoman"
ORIG = "mustard"
LOOKS = ["jute-rose", "jute-olive", "weave-brown", "print-blue", "suede-blue", "houndstooth-grey", "tweed-wine", "velvet-red", "velvet-olive", "velvet-camel"]
# s 0 for all: the mustard's glow over its shade is B,G,R 8.48, 1.61, 1.28 (its blue nearly 0 in the shade), so any
# s > 0 turns the new fabric violet-blue with yellow patches on the side (previews light-<look>.png at 0.4-0.8).
LIGHT = {"jute-rose": 0, "jute-olive": 0, "weave-brown": 0, "print-blue": 0, "suede-blue": 0, "houndstooth-grey": 0, "tweed-wine": 0, "velvet-red": 0, "velvet-olive": 0,
         "velvet-camel": 0}
BROAD = "fit2"
SHARPEN = 0
# No ring gain: the ring round the ottoman is the copper tray's rim, the dark contact shadow and the sofa base it
# shades, which the raws re-render (jute-rose: tray B 0.52, shadow B 1.09, sofa base 1.10-1.15 photo/raw), so the
# gain came out B,G,R 1.17, 1.01, 1.09 and turned the rose violet. Away from the ottoman the raws keep the photo's
# colour (rug 1.02, sofa 1.07 on every channel).
RING = False
# The mustard spills 1-2 px onto the rug beside the sides and onto the sofa base above the rim (the photo's edge
# halo, at stack alpha about 0), so under every new look a pale-yellow sliver and an olive line stayed there
# (layerlib.spill_weight: Lab spill toward the mustard up to 35 on the rug, 30 on the sofa). The new look's own
# edge covers them at up to 0.75 alpha, shaded by the photo's luminance (layerlib.spill_cover).
# Not on the sofa base any more (FEAT-005): there the cover was shaded by the sofa's luminance over the rim's (about
# 0.42) and drew a dark red stepped line over every sofa look; shaded 0.9-1.1 it drew the new fabric 1 px up the sofa in
# steps. With the stack's alpha now following the smoothed outline (stack.py), what stays on the original sofa is a thin
# warm line of the mustard's bounce light on the sofa base (the known limit for coloured bounce light).
SPILL = {"backs": ["rug"], "px": 2.5, "floor": 3.0, "max_alpha": 0.75, "smooth": 2.0}
ENCODE = {"nearLossless": True, "quality": 40}  # lossy q92 left the fine weaves at inside p99 11 (over 8)
# The side's lit right part: the front left (700-780) is the shade, where the red velvet read RGB 38, 0, 0 (black).
SWATCH = (900, 735, 980, 815)
PROFILE = {"cols": [(650, 720, 1020, 850)]}
# Both sides, the rim over the sofa, the tray on the top, the bottom over its shadow.
EDGES = [(638, 700, 698, 750), (968, 700, 1028, 750), (690, 650, 750, 700), (920, 650, 980, 700), (740, 668, 800, 718), (800, 830, 860, 880)]
# look: (folder/file under image_genaration/png, crop box in its own pixels[, (neutral box, strength)]) for material-refs.py.
# The chosen sheet only (plan.md D1): no roll, hand, label or second sample. Neutral boxes: the sample book's white paper
# (Jute (1), Sude (1), Tweed); strength 0 only reports the neutral, where it reads neutral already. Jute's paper is pink,
# Prints' is grey-green and Velvet's label is printed, so those three have none; Velvet (1) and (2) are studio shots.
REFS = {
    "jute-rose": ("Table fabric/Jute (1)", (400, 1500, 3900, 5300), ((150, 300, 550, 900), 0)),
    "jute-olive": ("Table fabric/Jute", (400, 1300, 4000, 5300)),
    "weave-brown": ("Table fabric/Prints", (600, 3100, 3300, 4900)),
    "print-blue": ("Table fabric/Prints (1)", (200, 400, 3900, 5400)),
    "suede-blue": ("Table fabric/Sude (1)", (1400, 4200, 3900, 5350), ((250, 400, 700, 1100), 0.7)),  # below the page's crease at y 4080
    "houndstooth-grey": ("Table fabric/Sude", (100, 250, 2900, 4000)),
    "tweed-wine": ("Table fabric/Tweed", (500, 700, 4000, 5200), ((350, 150, 750, 330), 0)),
    "velvet-red": ("Table fabric/Velvet (1)", (40, 40, 1046, 1408)),
    "velvet-olive": ("Table fabric/Velvet", (1150, 300, 2550, 3900)),
    "velvet-camel": ("Table fabric/Velvet (2)", (40, 40, 1046, 1408)),
}
