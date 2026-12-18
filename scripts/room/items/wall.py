# The wallpaper, edited in the whole photo.
REQUEST = "photo"
SRC_DIR = ".stock/room/wall"
ORIG = "floral-peach"
LOOKS = []
LIGHT = {}
BROAD = "fit2"
SHARPEN = 0.45
RING = True
ENCODE = {"quality": 92, "smartSubsample": True}  # a print needs {"nearLossless": True, "quality": 40} (cushions.py)
SWATCH = (1420, 120, 1560, 260)  # right of the lamp, high up
# Columns left and right of the curtains; rows across the sofa's shadow on the wall.
PROFILE = {"cols": [(0, 0, 548, 630), (1126, 0, 1672, 630)], "rows": [(447, 380, 1218, 440)]}
# The plant's leaves, the lamp shade, the pot plant, the rod's end, the skirting, a cushion corner, the window.
EDGES = [(300, 285, 360, 335), (420, 320, 480, 370), (1170, 320, 1230, 370), (1250, 470, 1310, 520), (550, 10, 610, 60), (100, 610, 160, 660),
         (500, 450, 560, 500), (690, 60, 750, 110)]
REFS = {}
