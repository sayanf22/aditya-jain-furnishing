# The four throw cushions: edited in the sofa crop (generate-cushions.mjs), built by build-layers.py.
# The crop, swatch boxes and exposure ring follow the former build-cushions.py (now build-layers.py); the swatch boxes are its request-space
# boxes mapped into the photo (x 409 + 0.6625 x, y 281 + 0.6625 y).
REQUEST = (409, 281, 1257, 758)
SRC_DIR = ".stock/room/cushions"
ORIG = "mono"
LOOKS = ["abstract", "jacobean", "floral", "kilim", "lines", "botanical"]
LIGHT = {}
BROAD = "blur16"
SHARPEN = 0
RING = True
# Near-lossless: lossy WebP's 4:2:0 chroma smears the prints' colour edges (q92 p99 11-25 on the largest
# channel, whatever the quality); near-lossless 40 stays within 4 at about 1.7x the bytes of q92.
ENCODE = {"nearLossless": True, "quality": 40}
# The middle of the left printed cushion's face, and the upper, outer part of the plain cushion behind it.
SWATCH_PRINT = (637, 480, 701, 544)
SWATCH_PLAIN = (538, 470, 581, 513)
SWATCH = SWATCH_PRINT
SAME = {"kilim"}  # the cushions behind are in the print too: the swatch is the print only
PROFILE = {"cols": [(508, 455, 1160, 584)]}
# The former build-cushions.py's edge boxes: the corners of both pairs over the wall and the sofa.
EDGES = [(505, 452, 565, 492), (515, 525, 575, 581), (580, 452, 640, 492), (590, 530, 650, 586), (700, 452, 760, 492), (640, 545, 700, 586),
         (720, 530, 780, 586), (915, 530, 975, 586), (1030, 452, 1090, 492), (1040, 530, 1100, 586), (1100, 452, 1160, 492), (1105, 530, 1165, 586)]
REFS = {}  # each cushion look has a print and a plain reference: cushion-refs.py
