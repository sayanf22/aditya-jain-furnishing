# The images sent with an item's look requests (a generalization of cushion-request.py), from the room
# photo and the item's label in the depth stack (scripts/room/stack/labels.png). REQUEST in
# scripts/room/items/<item>.py is 'photo' (the whole photo at 1280x720) or a 16:9 CROP enlarged to 1280x720,
# so a small item gets more pixels for its pattern, folds and shading.
#
#   python scripts/room/request-prep.py <item>
#   -> .stock/room/<item>/request-room.png      the picture to edit, 1280x720
#      .stock/room/<item>/request-close-up.png  the item's bounding box plus 20 px, enlarged
#                                               x min(2.5, 2048 / long side) (lighting reference)
#      .stock/room/<item>/request-markup.png    transparent, a 4 px red line about 5 photo px outside the
#                                               item's label, so it covers none of the item's edge
#      .stock/room/<item>/request-preview.png   the request with the markup on it (for checking only)
import os
import sys
import layerlib as ll  # first: it puts .stock/pylib (cv2) on the path
import cv2
import numpy as np

RW, RH = 1280, 720
item = sys.argv[1]
cfg = ll.config(item)
st = ll.Stack()
ph = ll.photo().astype(np.uint8)
H, W = ph.shape[:2]
LAB = st.labels == st.z(item)
OUT = f".stock/room/{item}"
os.makedirs(OUT, exist_ok=True)

if cfg.REQUEST == "photo":
    x0, y0, x1, y1 = 0, 0, W, H
    room = cv2.resize(ph, (RW, RH), interpolation=cv2.INTER_AREA)
else:
    x0, y0, x1, y1 = cfg.REQUEST
    assert (x1 - x0) * 9 == (y1 - y0) * 16, "REQUEST crop must be 16:9"
    room = cv2.resize(ph[y0:y1, x0:x1], (RW, RH), interpolation=cv2.INTER_LANCZOS4)
s = RW / (x1 - x0)
cv2.imwrite(f"{OUT}/request-room.png", room)

ys, xs = np.nonzero(LAB)
bx0, by0, bx1, by1 = int(max(0, xs.min() - 20)), int(max(0, ys.min() - 20)), int(min(W, xs.max() + 21)), int(min(H, ys.max() + 21))
k = min(2.5, 2048 / max(bx1 - bx0, by1 - by0))
close = cv2.resize(ph[by0:by1, bx0:bx1], (round((bx1 - bx0) * k), round((by1 - by0) * k)), interpolation=cv2.INTER_LANCZOS4 if k > 1 else cv2.INTER_AREA)
cv2.imwrite(f"{OUT}/request-close-up.png", close)

# The label at request scale, grown about 5 photo px; every contour of it (outer edges and the holes where
# something stands in front of the item). The wall is closed with a 9 px kernel first and loses contours under 1500 px^2,
# so the gaps between leaves and stems do not each get a line.
m = cv2.resize(LAB[y0:y1, x0:x1].astype(np.uint8), (RW, RH), interpolation=cv2.INTER_NEAREST)
min_area = 0
if item == "wall":
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, ll.disk(4))  # a 9 px kernel
    min_area = 1500
grown = cv2.dilate(m, ll.disk(round(5 * s)))
contours, _ = cv2.findContours(grown, cv2.RETR_LIST, cv2.CHAIN_APPROX_NONE)
contours = [c for c in contours if abs(cv2.contourArea(c)) >= min_area]
markup = np.zeros((RH, RW, 4), np.uint8)
cv2.drawContours(markup, contours, -1, (0, 0, 255, 255), 4, cv2.LINE_AA)
cv2.imwrite(f"{OUT}/request-markup.png", markup)

a = markup[..., 3:4].astype(np.float32) / 255
preview = (room * (1 - a) + markup[..., :3] * a).astype(np.uint8)
cv2.imwrite(f"{OUT}/request-preview.png", preview)
print(f"{item}: request {RW}x{RH} from {(x0, y0, x1, y1)}, scale {s:.4f}; close-up {(bx0, by0, bx1, by1)} x{k:.3f} -> {close.shape[1]}x{close.shape[0]}; "
      f"markup {len(contours)} contour(s), grown {round(5 * s)} px")
