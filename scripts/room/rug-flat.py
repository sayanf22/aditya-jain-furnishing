# The client's rug photos (image_genaration/png/Rugs/, made by convert-textures.py) seen from straight above,
# for material-refs.py rug. Each photo was taken standing at one end of the rug, so the rug is in perspective:
# its far part is smaller and squashed. Four points that form a rectangle on the floor (TL, TR, BR, BL: the
# rug's corners or, where the rug runs out of the photo, its far corners and two points on its side edges
# level with each other, as its far edge is level in the photo) and the camera's focal length (EXIF
# FocalLengthIn35mmFilm over the 35 mm frame's 43.27 mm diagonal) give that rectangle's true proportions: for
# the homography H from the unit square to the photo, the first two columns of K^-1 H are the rectangle's
# sides, so their lengths are its width and height (and they stand at right angles when f and the points are
# right; the angle is printed as a check). The photo is then warped so that the rectangle is a true rectangle
# at the near edge's resolution, with a margin of floor around it (the tiles hold the neutral reference).
#
#   python scripts/room/rug-flat.py [file ...]   -> .stock/room/rug/flat/<file>.png, flat-sheet.jpg
#   (IMG_6559, the plain plush, is cropped from its photo as it is.)
import sys
from pathlib import Path
sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np

SRC = Path("image_genaration/png/Rugs")
OUT = Path(".stock/room/rug/flat")
# file: ((TL, TR, BR, BL) in the photo's px, 35 mm equivalent focal length, canvas to the photo's bottom)
QUADS = {
    # The far corners, and the side edges at y 1700; the rug runs on out of the photo at the bottom.
    "IMG_6549": (((552, 468), (2515, 478), (2842, 1700), (208, 1700)), 24, True),
    "IMG_6569": (((430, 843), (2232, 762), (2785, 3675), (204, 3838)), 26, False),
    "IMG_6572": (((390, 678), (2315, 530), (2850, 3480), (392, 3706)), 26, False),
    "IMG_6575": (((559, 778), (2440, 765), (2984, 3707), (138, 3762)), 26, False),
    "IMG_6579": (((533, 555), (3568, 135), (3679, 2829), (525, 2462)), 26, False),
}
MARGIN = 0.06  # of the rectangle's width, all round


def flatten(name):
    quad, f35, to_bottom = QUADS[name]
    im = cv2.imread(str(SRC / f"{name}.png"))
    H, W = im.shape[:2]
    f = f35 * np.hypot(W, H) / 43.27
    K = np.array([[f, 0, W / 2], [0, f, H / 2], [0, 0, 1]])
    src = np.float32(quad)
    H0 = cv2.getPerspectiveTransform(np.float32([(0, 0), (1, 0), (1, 1), (0, 1)]), src)
    a = np.linalg.inv(K) @ H0
    a1, a2 = a[:, 0], a[:, 1]
    aspect = np.linalg.norm(a1) / np.linalg.norm(a2)  # width / height
    angle = np.degrees(np.arccos(abs(a1 @ a2) / (np.linalg.norm(a1) * np.linalg.norm(a2))))
    wr = float(np.linalg.norm(src[2] - src[3]))
    hr = wr / aspect
    m = MARGIN * wr
    dst = np.float32([(m, m), (m + wr, m), (m + wr, m + hr), (m, m + hr)])
    M = cv2.getPerspectiveTransform(src, dst)
    cw, ch = round(wr + 2 * m), round(hr + 2 * m)
    if to_bottom:
        bottom = cv2.perspectiveTransform(np.float32([[(0, H - 1), (W - 1, H - 1)]]), M)[0][:, 1]
        ch = int(bottom.min())
    flat = cv2.warpPerspective(im, M, (cw, ch), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
    OUT.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(OUT / f"{name}.png"), flat)
    rect = tuple(int(round(v)) for v in (m, m, m + wr, m + hr))
    print(f"{name}: f {f:.0f} px; width/height {aspect:.3f} (height/width {1 / aspect:.3f}); sides at {angle:.1f} deg; "
          f"rectangle {rect} in a {cw}x{ch} canvas")
    return flat, rect, aspect, angle


names = sys.argv[1:] or list(QUADS)
tiles = []
for name in names:
    flat, rect, aspect, angle = flatten(name)
    t = flat.copy()
    cv2.rectangle(t, rect[:2], rect[2:], (0, 0, 255), max(4, t.shape[1] // 300))
    k = 560 / max(t.shape[:2])
    t = cv2.resize(t, (round(t.shape[1] * k), round(t.shape[0] * k)), interpolation=cv2.INTER_AREA)
    cell = np.full((600, 600, 3), 32, np.uint8)
    cell[:t.shape[0], :t.shape[1]] = t
    cv2.putText(cell, f"{name} w/h {aspect:.3f} {angle:.1f} deg", (6, 590), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
    tiles.append(cell)
cols = min(3, len(tiles))
rows = (len(tiles) + cols - 1) // cols
sheet = np.full((600 * rows, 600 * cols, 3), 32, np.uint8)
for i, t in enumerate(tiles):
    sheet[(i // cols) * 600:(i // cols + 1) * 600, (i % cols) * 600:(i % cols + 1) * 600] = t
cv2.imwrite(str(OUT / "flat-sheet.jpg"), sheet, [cv2.IMWRITE_JPEG_QUALITY, 88])
print("sheet", OUT / "flat-sheet.jpg")
