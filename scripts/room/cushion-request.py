# The images sent with every cushion look request (scripts/room/generate-cushions.mjs), made from the
# client's room photo (intaractive_home/image.png, 1672x941). Method: the "room-photo-edits" Kiro skill.
# The cushions are small in the full photo (each printed one about 165x120 px), so the picture being
# edited is a 16:9 crop around the sofa (CROP), enlarged 1.51x to 1280x720: the model gets more pixels
# for the print, the folds and the shading, and build-layers.py cushions scales its result back down into the
# photo. The crop keeps the bottom of the window and the curtains above the sofa, so the model still
# sees where the light comes from.
# A look re-covers all four cushions: at each end of the sofa the printed one in front and the plain
# one behind it, so the markup outlines each pair.
#
#   python scripts/room/cushion-request.py   (needs opencv-python-headless + numpy in .stock/pylib)
#   -> .stock/room/cushions/request-room.png      the sofa crop, 1280x720 (the picture to edit)
#      .stock/room/cushions/request-close-up.png  the four cushions as they are (lighting reference)
#      .stock/room/cushions/request-markup.png    transparent, a red line just outside each pair of cushions
#      .stock/room/cushions/request-preview.png   the crop with the markup on it (for checking only)
import sys
sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np

SRC = "intaractive_home/image.png"
MASK = "scripts/room/cushions-mask.png"
OUT = ".stock/room/cushions"
CROP = (409, 281, 1257, 758)  # x0, y0, x1, y1 in the photo: 848x477 (16:9), shared with items/cushions.py (build-layers.py)
CLOSE = (495, 440, 1175, 600)  # all four cushions and a little sofa around them
RW, RH = 1280, 720

img = cv2.imread(SRC)
mask = cv2.imread(MASK, cv2.IMREAD_GRAYSCALE)
assert img.shape[:2] == (941, 1672) and mask.shape == (941, 1672)
x0, y0, x1, y1 = CROP
assert (x1 - x0) * 9 == (y1 - y0) * 16, "CROP must be 16:9"
s = RW / (x1 - x0)

room = cv2.resize(img[y0:y1, x0:x1], (RW, RH), interpolation=cv2.INTER_LANCZOS4)
cv2.imwrite(f"{OUT}/request-room.png", room)

cx0, cy0, cx1, cy1 = CLOSE
close = cv2.resize(img[cy0:cy1, cx0:cx1], (round((cx1 - cx0) * 2.2), round((cy1 - cy0) * 2.2)), interpolation=cv2.INTER_LANCZOS4)
cv2.imwrite(f"{OUT}/request-close-up.png", close)

# The red line runs about 5 photo px outside each pair's edge, so it covers none of the cushions and
# the model can see the whole edge it has to keep.
m = cv2.resize(mask[y0:y1, x0:x1], (RW, RH), interpolation=cv2.INTER_LINEAR) > 127
r = round(5 * s)
outer = cv2.dilate(m.astype(np.uint8), cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1)))
contours, _ = cv2.findContours(outer, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
assert len(contours) == 2, len(contours)
markup = np.zeros((RH, RW, 4), np.uint8)
cv2.drawContours(markup, contours, -1, (0, 0, 255, 255), 4, cv2.LINE_AA)
cv2.imwrite(f"{OUT}/request-markup.png", markup)

a = markup[..., 3:4].astype(np.float32) / 255
preview = (room * (1 - a) + markup[..., :3] * a).astype(np.uint8)
cv2.imwrite(f"{OUT}/request-preview.png", preview)
print("request", room.shape[1], "x", room.shape[0], "scale", round(s, 4), "close-up", close.shape[1], "x", close.shape[0])
