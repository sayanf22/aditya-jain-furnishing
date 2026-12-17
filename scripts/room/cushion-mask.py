# The four sofa cushions in the client's room photo (intaractive_home/image.png, 1672x941), cut out
# exactly, so a new cushion look replaces only cushion pixels: never the sofa, its shadows or the gaps
# beside the arms. Each cushion has a hand-traced outline (CUSHIONS, photo pixels, read off 3x gridded
# crops: .stock/room/grid3.py) that starts its own OpenCV GrabCut at 2x. Its own colour model matters:
# the plain beige cushions must not learn the black of the printed ones, or the dark gaps between
# them and the sofa arms come out as cushion. GrabCut may move each edge only within BAND of the
# trace. The four results are joined and averaged back down to photo size, so edge pixels get
# partial alpha like the photo's own soft edges.
#
#   python scripts/room/cushion-mask.py   -> scripts/room/cushions-mask.png (all four, 8-bit alpha, photo size)
#                                            scripts/room/cushions-print-mask.png (the two printed ones)
import sys
sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np

SRC = "intaractive_home/image.png"
OUT = "scripts/room/cushions-mask.png"
OUT_PRINT = "scripts/room/cushions-print-mask.png"
# The visible part of each cushion (an outer plain one is partly hidden by the printed one in front).
CUSHIONS = {
    "left-plain": [(513, 464), (550, 463), (585, 463), (595, 500), (605, 535), (612, 566), (580, 568), (555, 569), (542, 570), (539, 560), (533, 533), (525, 500), (518, 480)],
    "left-print": [(585, 463), (650, 461), (720, 460), (727, 483), (740, 527), (753, 563), (757, 569), (687, 574), (615, 578), (600, 520)],
    "right-print": [(955, 459), (1020, 461), (1088, 464), (1075, 500), (1065, 540), (1057, 578), (988, 574), (921, 567), (938, 517)],
    "right-plain": [(1088, 464), (1110, 465), (1150, 468), (1146, 500), (1140, 530), (1133, 560), (1127, 576), (1095, 573), (1062, 570), (1066, 540), (1075, 500), (1083, 478)],
}
BOX = (480, 420, 1200, 620)  # the area worked on (x0, y0, x1, y1)
S = 2  # working scale
BAND = 6  # photo px either side of a traced outline that GrabCut may move the edge within

img = cv2.imread(SRC, cv2.IMREAD_COLOR)
assert img.shape[:2] == (941, 1672), img.shape
x0, y0, x1, y1 = BOX
crop = cv2.resize(img[y0:y1, x0:x1], ((x1 - x0) * S, (y1 - y0) * S), interpolation=cv2.INTER_LANCZOS4)
k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))


def poly_mask(pts):
    m = np.zeros(crop.shape[:2], np.uint8)
    cv2.fillPoly(m, [np.array([((x - x0) * S, (y - y0) * S) for x, y in pts], np.int32)], 255)
    return m


traced = {name: poly_mask(pts) for name, pts in CUSHIONS.items()}
union = np.zeros(crop.shape[:2], np.uint8)
cut = {}
for name, m in traced.items():
    inner, outer = cv2.erode(m, k(BAND * S)), cv2.dilate(m, k(BAND * S))
    gc = np.full(m.shape, cv2.GC_BGD, np.uint8)
    gc[outer > 0] = cv2.GC_PR_BGD
    gc[m > 0] = cv2.GC_PR_FGD
    gc[inner > 0] = cv2.GC_FGD
    # The other cushions' insides are certainly not this cushion (keeps their colours out of its model).
    for other, om in traced.items():
        if other != name:
            gc[(cv2.erode(om, k(3 * S)) > 0) & (inner == 0)] = cv2.GC_BGD
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(crop, gc, None, bgd, fgd, 8, cv2.GC_INIT_WITH_MASK)
    fg = np.where((gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    n, labels, stats, _ = cv2.connectedComponentsWithStats(fg)
    fg = (labels == 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))).astype(np.uint8) * 255
    moved = int(np.abs(fg.astype(int) - m.astype(int)).sum() / 255 / S / S)
    print(f"{name:12} moved {moved} px from the trace")
    cut[name] = fg
    union = cv2.max(union, fg)

# Where a plain cushion goes into shadow beside the printed one in front of it, neither cut takes the
# dark brown strip between them (too dark for the plain one's colours). The plain cushion runs on
# behind the printed one, so those strips are cushion. A closing of each pair finds the narrow gaps
# between its two cuts; of those, only pixels that are dark or strongly coloured are added (beige in
# shadow, e.g. 107,70,41). The sofa is warm too but paler and greyer (135,114,100; seat 194,162,143),
# so the bit of sofa back showing between the two cushion tops stays out.
f = crop.astype(np.float32)
mx, mn = f.max(2), f.min(2)
shaded_fabric = (((f.mean(2) < 80) | ((mx - mn) / np.maximum(mx, 1) > 0.5)).astype(np.uint8)) * 255
for plain, printed in (("left-plain", "left-print"), ("right-plain", "right-print")):
    pair = cv2.max(cut[plain], cut[printed])
    gaps = cv2.bitwise_and(cv2.morphologyEx(pair, cv2.MORPH_CLOSE, k(10 * S)), cv2.bitwise_not(pair))
    # Only between the two cushions (near both), never the black gaps by the sofa arms.
    gaps = cv2.bitwise_and(gaps, cv2.bitwise_and(cv2.dilate(cut[plain], k(12 * S)), cv2.dilate(cut[printed], k(12 * S))))
    add = cv2.bitwise_and(gaps, shaded_fabric)
    print(f"{plain}/{printed}: {int((gaps > 0).sum() / S / S)} px between the cuts, {int((add > 0).sum() / S / S)} px of shaded fabric added")
    union = cv2.max(union, add)

def finish(m, out):
    """One clean outline per shape (pinholes filled, single-pixel jags smoothed), back at photo size."""
    m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, k(2))
    contours, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    m = np.zeros_like(m)
    cv2.drawContours(m, contours, -1, 255, cv2.FILLED)
    mask = np.zeros(img.shape[:2], np.uint8)
    mask[y0:y1, x0:x1] = cv2.resize(m, (x1 - x0, y1 - y0), interpolation=cv2.INTER_AREA)
    cv2.imwrite(out, mask)
    ys, xs = np.nonzero(mask)
    print("mask", out, "bbox", xs.min(), ys.min(), xs.max(), ys.max(), "solid px", int((mask > 127).sum()))


finish(union, OUT)
# The two printed cushions in front only: the cushion looks re-cover these, and the plain beige ones
# behind them (with the shaded strips beside the printed ones) stay the client's own pixels.
finish(cv2.max(cut["left-print"], cut["right-print"]), OUT_PRINT)
