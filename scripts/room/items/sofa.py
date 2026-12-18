# The sofa's upholstery (no legs, no throw cushions), edited in the cushions' crop at 1.51x.
REQUEST = (409, 281, 1257, 758)
SRC_DIR = ".stock/room/sofa"
ORIG = "grey"
LOOKS = []
LIGHT = {}
BROAD = "blur16"
SHARPEN = 0
RING = True
ENCODE = {"quality": 92, "smartSubsample": True}  # a print needs {"nearLossless": True, "quality": 40} (cushions.py)
SWATCH = (752, 468, 826, 542)  # the left back cushion's face, between the left pair and the seam at x 834
PROFILE = {"cols": [(450, 445, 1215, 560), (450, 600, 1215, 680)]}
# Arm tops over the wall, the back's top under the curtains, the bottom over the rug, the ottoman's rim.
EDGES = [(447, 440, 507, 490), (1160, 440, 1220, 490), (640, 420, 700, 470), (900, 420, 960, 470), (450, 645, 510, 695), (1160, 645, 1220, 695),
         (660, 640, 720, 690), (950, 640, 1010, 690)]
REFS = {}
