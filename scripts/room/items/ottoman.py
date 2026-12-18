# The ottoman's upholstered top rim and sides (not the tray or anything on it), edited in a crop at 2.22x.
REQUEST = (541, 554, 1117, 878)
SRC_DIR = ".stock/room/ottoman"
ORIG = "mustard"
LOOKS = []
LIGHT = {}
BROAD = "fit2"
SHARPEN = 0
RING = True
ENCODE = {"quality": 92, "smartSubsample": True}  # a print needs {"nearLossless": True, "quality": 40} (cushions.py)
SWATCH = (700, 750, 780, 830)  # the front side, left of the middle
PROFILE = {"cols": [(650, 720, 1020, 850)]}
# Both sides, the rim over the sofa, the tray on the top, the bottom over its shadow.
EDGES = [(638, 700, 698, 750), (968, 700, 1028, 750), (690, 650, 750, 700), (920, 650, 980, 700), (740, 668, 800, 718), (800, 830, 860, 880)]
REFS = {}
