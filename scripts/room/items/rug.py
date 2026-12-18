# The rug, edited in the whole photo.
REQUEST = "photo"
SRC_DIR = ".stock/room/rug"
ORIG = "geometric-grey"
LOOKS = []
LIGHT = {}
BROAD = "fit2"
SHARPEN = 0.45
RING = True
ENCODE = {"quality": 92, "smartSubsample": True}  # a print needs {"nearLossless": True, "quality": 40} (cushions.py)
SWATCH = (200, 740, 360, 900)  # the left part, clear of the furniture
PROFILE = {"cols": [(20, 700, 1650, 900)], "rows": [(20, 690, 1650, 910)]}
# The back edge behind the side tables and the sofa, both front corners, the front edge, the ottoman's foot.
EDGES = [(330, 660, 390, 710), (1230, 660, 1290, 710), (560, 660, 620, 710), (0, 880, 60, 930), (1610, 880, 1670, 930), (800, 890, 860, 940),
         (900, 840, 960, 890)]
REFS = {}
