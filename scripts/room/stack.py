# The interactive room's depth stack: the client's room photo (intaractive_home/image.png, 1672x941) split once
# into objects in depth order, with a soft coverage (alpha) in a 2 px band at every boundary that touches an item.
# Method: the "room-photo-edits" Kiro skill, extended for items that change together (plan D2 of
# .agents/tasks/room-all-materials/plan.md).
#   - Objects, back to front (DEPTH): floor, wall, back (skirting, window), rug, curtains, sofa (upholstery only),
#     cushions, ottoman (top rim and sides), front (rod, plant and tables, lamp, pot plant, sofa legs, tray group).
#   - Labels: wall above the skirting line, floor below it; then every other object painted in depth order from
#     hand-traced outlines (photo px, read off 3x gridded crops: .stock/room/stack/grid-multi.py), each refined by its
#     own GrabCut at 2x within GC_BAND of the trace, as cushion-mask.py does. The cushions are cushions-mask.png.
#     The plant, the pot plant, the lamp, the rod and the side tables stand in front of a wallpaper printed with
#     leaves, so above the skirting their GrabCut is seeded from a helper image with only the wallpaper repainted
#     magenta (key-wall.mjs), aligned to the photo, in a KEY_BAND band; GrabCut still runs on the photo.
#   - Bands: pixels within BAND px of a boundary between two labels, one of them an item. The later object in DEPTH
#     is the front, the earlier the back. alpha = the front's coverage (guided filter at 2x, guide = the grey photo).
#     B = the back's colour filled in from its clean pixels, F = the front's: where alpha >= 0.1,
#     F = (I - (1 - alpha) B) / alpha; below 0.1, F is filled in from the front's clean pixels and B is solved
#     instead, B = (I - alpha F) / (1 - alpha), so the stack rebuilds the photo exactly at every alpha.
#   - Edge layer of an object: B (opaque) where it is the back, F at alpha where it is the front. The page draws the
#     photo, then per object in depth order its look layer (an item showing a new look) or else its edge layer (when
#     any item shows a new look). Every band then shows alpha*F + (1 - alpha)*B for the current looks.
#
#   python scripts/room/stack.py
#   -> scripts/room/stack/labels.png (object index), alpha.png (front coverage in bands, 255 elsewhere),
#      back.png and front.png (back / front index in bands, 255 elsewhere)
#      public/demo/room/edges/<id>-<640|960|1280|1672>.webp (lossless), components/home/room/layers.json
#      .stock/room/stack/matte-<id>.png (3x checks: photo | label edge | coverage), labels-view.png
import json
import os
import re
import sys

sys.path.insert(0, ".stock/pylib")
import cv2
import numpy as np
from PIL import Image

SRC = "intaractive_home/image.png"
KEY = ".stock/room/stack/raw-key-wall.png"
CUSHION_MASK = "scripts/room/cushions-mask.png"
OUT = "scripts/room/stack"
EDGES = "public/demo/room/edges"
JSON_OUT = "components/home/room/layers.json"
CHECK = ".stock/room/stack"
WIDTHS = [640, 960, 1280, 1672]
S = 2  # working scale for GrabCut and the guided filter
BAND = 2  # photo px either side of a boundary
GC_BAND = 6  # photo px either side of a trace that GrabCut may move the edge within
KEY_BAND = 16  # the same for the key-seeded parts
KEY_TOL = 3  # ...whose edge stays within this many photo px of the key's edge
SKIRT_TOP = 634  # the skirting's top edge (photo row): the key seeds apply above it
MAGENTA = 90  # RGB distance to (255, 0, 255) under which a key pixel is wallpaper

DEPTH = [("floor", "fixed"), ("wall", "item"), ("back", "fixed"), ("rug", "item"), ("curtains", "item"), ("sofa", "item"), ("cushions", "item"), ("ottoman", "item"), ("front", "fixed")]
IDX = {n: i for i, (n, _) in enumerate(DEPTH)}
ITEM = np.array([k == "item" for _, k in DEPTH])
N = len(DEPTH)


def ellipse(cx, cy, a, b, n=48, t0=0.0, t1=2 * np.pi):
    return [(cx + a * np.cos(t), cy + b * np.sin(t)) for t in np.linspace(t0, t1, n, endpoint=False)]


def ottoman():
    """Top rim (the back half of the top ellipse), straight sides, the front half of the bottom ellipse.
    Both curves are least-squares fits to the photo's edge, per column half way between the levels 2-4 px inside and
    4-8 px outside (top: luminance or yellowness, whichever differs more, over the 255 columns not next to the tray
    group, rms 0.96 px with the tilt; bottom: yellowness, base band to contact shadow, 379 columns, rms 0.35 px).
    The earlier 715 - 48 / 815 + 47 ellipses sat about 6 px low on the top (7-11 px at x 645-700) and up to 13 px
    low on the bottom, so GrabCut stopped at GC_BAND there: a 1-2 px strip of the lit rim at x 662-736 stayed rug
    or sofa (its colour went into their back fill and showed as a mustard line under every new ottoman look)."""
    cx, a = 834.0, 192.0
    u = np.linspace(-1, 1, 41)
    top = [(cx + a * v, 708.9 - 48 * np.sqrt(max(0.0, 1 - v * v)) + 0.96 * v) for v in u]
    bottom = [(cx + a * v, 802.9 + 57.9 * np.sqrt(max(0.0, 1 - v * v))) for v in u[::-1]]
    return top + bottom


# At the top rim's right end a streak of the rug's lit fibres (luminance 240, yellowness 25-35 like the rug's, the
# rim's is 80 and up) touches the ottoman; GrabCut took 11 px of it at x 1024-1027, y 711-713. It stays rug: the
# edge is at x 1023.5 there, as in the rows above and below.
OTTOMAN_CORNER = [(1024, 711), (1031, 711), (1031, 713.5), (1024, 713.5)]


# Hand-traced outlines, photo px (1672x941), read off 3x gridded crops.
# Curtain panels: panels.mjs scaled to the photo is a box with a margin (left 577-726, right 949-1097, y 35-445);
# the panels' own edges, read off 3x crops, sit 3-9 px inside it.
CURTAINS = {"left": [(580.5, 33), (720, 33), (720, 447), (580.5, 447)], "right": [(957, 33), (1088.5, 33), (1088.5, 447), (957, 447)]}
# The outer edges, from the top of each heading down to the hem: boundary x (between pixel columns) per y, fitted to the
# photo's occlusion edges, the rows where a dark part of the print touches the curtain (the 50% crossing between the
# curtain and the print: 101 rows left, rms 0.25 px; 42 rows right, rms 0.36 px; .stock/room/hems/hem-fit.py). Both
# panels flare towards the floor, the headings more (left 586.7 at y 40 to 582 at 133; right 1088.7 at 66 to 1093 at
# 132). GrabCut cannot find these edges where the curtain meets the print's peach ground (peach on peach): it took 5-6 px
# of the ground beside the right heading (y 46-82) into the curtain and bit into the curtain round the leaves (y 60-130),
# which showed as notches and tabs of the old wallpaper by a new curtain or wallpaper, and the straight hems that
# replaced it below the headings sat up to 1.5 px inside the right hem at y 350-447. Per side: (clip, add) polygons;
# the add is the 12 px of fabric inside the edge (from just under the rings), where GrabCut left wall slivers.
HEM_PTS = {"left": [(15, 586.7), (40, 586.7), (133, 581.95), (447, 578.95)],
           "right": [(15, 1088.6), (66, 1088.7), (132, 1093.0), (225, 1095.1), (365, 1098.2), (447, 1099.5)]}
HEM_LINE = {s: (lambda p: (lambda y: float(np.interp(y, [q[0] for q in p], [q[1] for q in p]))))(p) for s, p in HEM_PTS.items()}
HEM_TOP = 42  # under the rings: the add strip starts here
HEM_RAMP_TOP = 36  # from just under the rod (FEAT-005: above HEM_TOP the guided alpha left a 1-2 px step at the heading's top corner)
HEM_RAMP = 1.6  # px: alpha across the outer edges is a linear ramp this wide (10-90% over 1.3 px, as the photo's edge)


def hem_polys(side):
    L, pts = HEM_LINE[side], HEM_PTS[side]
    ys = [y for y, _ in pts]
    add_ys = [HEM_TOP] + [y for y in ys if HEM_TOP < y < 447] + [447]
    if side == "left":
        clip = [(740, 15), (740, 447)] + [(L(y), y) for y in reversed(ys)]
        add = [(L(y), y) for y in add_ys] + [(L(y) + 12, y) for y in reversed(add_ys)]
    else:
        clip = [(940, 15), (940, 447)] + [(L(y), y) for y in reversed(ys)]
        add = [(L(y), y) for y in add_ys] + [(L(y) - 12, y) for y in reversed(add_ys)]
    return clip, add


HEM = {s: hem_polys(s) for s in ("left", "right")}
SOFA = [(537, 460), (538, 450), (542, 445), (550, 443), (650, 442), (750, 442), (825, 443), (832, 446), (836, 451), (840, 446), (847, 443), (950, 442), (1050, 442),
        (1122, 443), (1128, 446), (1131, 452), (1132, 470), (1133, 500), (1180, 501), (1206, 504), (1214, 509), (1218, 517), (1219, 560), (1219, 640), (1218, 672),
        (1214, 679), (1205, 681), (500, 681), (460, 681), (452, 679), (448, 672), (447.5, 640), (447.5, 530), (449, 518), (454, 511), (463, 506), (480, 502), (510, 500), (536, 500)]
# Each arm's top runs back to the throw cushion as a light grey strip (B - R about -35 against the print's -90 to -160)
# above the traced arm line, which the trace and GrabCut left as wall: every sofa look kept the old grey strip there,
# and the wallpaper raws repainted it as a ragged white patch (room-fix, 20 Dec). The strips' tops are the per-column
# midpoint crossings of B - R (left -62, right -50); the cushions, painted later, keep their own edge. Left of x 513 a
# dark line of the paper (a leaf's edge, B - R near 0) lies on the arm's top and reads as arm on B - R, so the top
# there is the rise of luminance from that line (about 40) to the strip (about 145), at 100.
ARM_BACKS = [[(491, 497.2), (493, 496.2), (495, 495.55), (497, 494.8), (499, 494.1), (501, 493.4), (503, 492.55), (505, 491.7), (507, 491.0),
              (509, 490.55), (511, 489.85), (513, 489.6), (516, 489.6), (519, 489.8), (522, 490.8), (524.5, 494), (526, 497), (527.5, 501),
              (527.5, 503), (491, 503)],
             [(1140, 494.9), (1146, 494.9), (1150, 493.6), (1154, 493.1), (1158, 493.1), (1162, 493.7), (1166, 494.1), (1170, 494.95), (1174, 496.4),
              (1178, 497.7), (1182, 499.7), (1186, 501.5), (1189, 503), (1189, 505), (1140, 505)]]
# The sill's left end beside the left curtain (x 720-725, y 404-428: white frame, luminance 250, with the curtain's
# shadow line at x 720): GrabCut gave it to the wall, and every wallpaper look painted it a cold blue-white sliver.
SILL_LEFT = [(719.5, 403.5), (726, 403.5), (726, 428), (719.5, 428)]
# Left of the sofa's back corner, above the left throw cushion's tip, the paper's brown branch (B - R -90 to -125)
# and its peach ground (luminance 160-195, B - R -78 to -103) reach the corner: GrabCut gave 2-3 px of the branch to
# the sofa (whose grey is B - R -30 to -45; its edge is x 537 above and below), and the cushion mask rose 7 px into the
# peach (the cushion's top is y 465 here, B - R -55 to -63), so every wallpaper look kept a peach and brown notch at
# the corner (room-fix, 20 Dec). Both stay wall. Above the corner GrabCut gave the sofa a bud of the print and its
# dark stem (luminance 175-225 and 10-30, B - R -65 to -100, over the sofa's top at y 442), which stayed on the corner
# as a gold speck over every wallpaper; it stays wall too, with the bud's base on the sofa's top row at x 542-545
# (luminance 165-205 against the row's 135-175), which the sofa's edge kept as a peach dot.
BRANCH_TIP = [(529, 452), (536.5, 452), (536.5, 464.5), (529, 464.5)]
BUD = [(542, 439), (548.5, 439), (548.5, 441.5), (545.5, 441.5), (545.5, 442.5), (542, 442.5)]
RUG = [(250, 681.5), (1421, 681.5), (1666, 902), (1664, 911.5), (8, 911.5), (5, 902)]
FLOWERS = [(752, 615), (756, 603), (765, 594), (777, 586), (790, 580), (805, 579), (818, 581), (832, 587), (845, 594), (856, 603), (864, 614), (866, 624), (862, 634), (852, 643),
           (843, 648), (846, 660), (845, 675), (840, 688), (832, 697), (815, 700), (795, 699), (781, 692), (774, 680), (772, 665), (776, 652), (770, 647), (760, 640), (754, 630)]
TRAY = [ellipse(836.5, 690, 102, 28.5, 64), [(861, 646), (865, 642), (897, 642), (901, 646), (901, 684), (861, 684)], [(822, 673), (914, 673), (914, 703), (822, 703)]]
LEGS_LEFT = [[(367, 586), (381, 586), (359, 684), (347, 684)], [(388, 586), (403, 586), (402, 691), (390, 691)], [(419, 586), (433, 586), (446, 683), (434, 683)], [(403, 586), (414, 586), (413, 668), (404, 668)]]
LEGS_RIGHT = [[(1229, 586), (1243, 586), (1251, 690), (1239, 690)], [(1251, 586), (1261, 586), (1261, 672), (1252, 672)], [(1268, 586), (1282, 586), (1300, 686), (1288, 686)]]
# Between a table's top (down to y 590) and the skirting only the legs stay in front, each traced 1-1.5 px wide of
# the wood on 6x crops: left table, front-left leg | front-middle and back legs | front-right leg; right table,
# front-left and back legs | front-right leg. The dark red strip left of the right table's legs is the print's
# stem (it stops at the skirting). The key and GrabCut still set the legs' own edges inside these.
CLIP_LEFT = [[(320, 550), (460, 550), (460, 590), (320, 590)], [(320, SKIRT_TOP), (460, SKIRT_TOP), (460, 700), (320, 700)],
             [(365, 589), (382, 589), (372.5, 634.5), (355.5, 634.5)], [(387.5, 589), (415.5, 589), (415.5, 634.5), (388, 634.5)],
             [(418, 589), (434.5, 589), (441.5, 634.5), (425, 634.5)]]
CLIP_RIGHT = [[(1210, 550), (1330, 550), (1330, 590), (1210, 590)], [(1210, SKIRT_TOP), (1330, SKIRT_TOP), (1330, 700), (1210, 700)],
              [(1238.5, 589), (1261, 589), (1262, 634.5), (1239, 634.5)], [(1268, 589), (1282, 589), (1291.5, 634.5), (1277, 634.5)]]
PRINTED_LEAF = [(314, 285), (318, 281), (323, 278.5), (330, 278), (336, 279.5), (342, 283), (347, 287), (351, 291), (353, 294.5), (350, 296.5), (345, 296.5),
                (338, 295), (330, 293), (323, 291), (316, 289)]
SHADE = [(1196.5, 317.8), (1268.2, 317.8), (1279.8, 376.2), (1185.5, 376.2)]
# Above and right of the pot plant's grass, right of the lamp pole: the print (a sage leaf and a dark stem), which
# the key's fringe and GrabCut took in. The grass top is read off the photo's columns (blue drops under 70).
POT_TOP = [(1237.5, 462), (1300, 462), (1300, 512), (1278, 512), (1277, 500), (1274, 494), (1268, 491.5), (1262, 489), (1254, 487.5), (1237.5, 487)]
DARK = 120  # max channel: the rod is about 20, the wallpaper and the curtain heading about 215
# The rod's top edge between the finials and its bottom edge between the panels (boundary y between pixel rows, per x):
# the 50% crossing of the photo's luminance profile averaged over 40 columns of plain print (rod 1-3, print 130-200,
# the edge is one pixel wide). Above it the print's dark red flowers touch the rod (x 600-660, 750-800, 840-870): the
# dark-cut took them in, and their red showed on the rod's top over every new wallpaper. Above the line only neutral
# dark pixels (the rings' tops) stay rod; the band's alpha is the pixel's coverage of the line (FEAT-005).
ROD_TOP = [(598, 29.35), (700, 29.43), (800, 29.5), (900, 29.45), (1000, 29.1), (1068, 29.0)]
ROD_BOTTOM = 36.75  # x 722-955, between the panels (row 36 is 69% rod, row 37 8%)
# The blind's top edge (window box, x 719-957): row 73 is 18% blind, row 74 all blind. The print's leaf tips that touch
# it were cut into the window and showed as olive bumps on the blind's top over every new wallpaper (FEAT-005).
BLIND_TOP = 73.8

# Parts per object, painted in this order. A key part has an envelope (env) inside which the key's non-wallpaper
# pixels above the skirting are the trace; below the skirting its trace is `below`.
PARTS = {
    # The skirting's top is a straight line at y 634.85 all along (the step in the column medians from wallpaper
    # to the skirting's lip: row 634 is about 15% skirting); GrabCut wanders into the print there, so no GrabCut.
    "back": [{"name": "skirting", "nogc": True, "polys": [[(0, SKIRT_TOP + 1), (1672, SKIRT_TOP + 1), (1672, 663.5), (0, 663.5)]]},
             {"name": "window", "polys": [[(719, 73), (957, 73), (957, 428), (719, 428)]],
              "clip": [[(700, BLIND_TOP), (980, BLIND_TOP), (980, 440), (700, 440)]], "add": [[(719, BLIND_TOP), (957, BLIND_TOP), (957, 80), (719, 80)]]},
             {"name": "sill-left", "nogc": True, "polys": [SILL_LEFT]}],
    "rug": [{"name": "rug", "polys": [RUG]}],
    # Each panel's outer edge is the fitted line HEM_PTS from the heading's top to the hem (GrabCut bulged the left one
    # 5-6 px into the print's flowers at y 175-210 and 280-330, and stopped the right one 5-6 px inside its hem below y 355).
    "curtains": [{"name": "left", "polys": [CURTAINS["left"]], "clip": [HEM["left"][0]], "add": [HEM["left"][1]]},
                 {"name": "right", "polys": [CURTAINS["right"]], "clip": [HEM["right"][0]], "add": [HEM["right"][1]]}],
    "sofa": [{"name": "sofa", "polys": [SOFA], "exclude": [BRANCH_TIP, BUD]}, {"name": "sofa-arm-backs", "nogc": True, "polys": ARM_BACKS}],
    "ottoman": [{"name": "ottoman", "polys": [ottoman()], "exclude": [OTTOMAN_CORNER]}],
    "front": [
        # The rod, rings and finials are black on a light ground: the cut is narrowed to the pixels darker than
        # half way (max channel < DARK), with the finials' highlights filled in.
        # Between the panels there are no rings, and the rod ends at y 37.5 (a dark print stem touches it there).
        {"name": "rod", "key": True, "dark": True, "env": [[(566, 21), (1101, 21), (1101, 41), (566, 41)]],
         # Over x 620-658 dark red and green print touches the rod's top (y 29): the rod starts at y 28.5 there.
         "clip": [[(560, 15), (620, 15), (620, 47), (560, 47)], [(620, 28.5), (658, 28.5), (658, 47), (620, 47)], [(658, 15), (722, 15), (722, 47), (658, 47)],
                  [(722, 15), (955, 15), (955, ROD_BOTTOM), (722, ROD_BOTTOM)], [(955, 15), (1107, 15), (1107, 47), (955, 47)]],
         "neutral_above": ROD_TOP},
        # A printed leaf (cream outline, on the print's branch) lies over the plant's upper-left leaf: it stays wall.
        {"name": "plant", "key": True, "env": [[(283, 264), (488, 264), (488, 494), (446, 499), (446, 570), (288, 570)]], "exclude": [PRINTED_LEAF],
         "not_red": True, "not_red_to": 566},
        # Under the top the key kept the print between the legs (sage leaves, pink flowers): the cut is clipped to
        # the legs there (CLIP_LEFT).
        # the legs there (CLIP_LEFT). Over the skirting GrabCut drops the back leg (x 403-416, lit 110 on its left to 30
        # on its right, its foot at y 668), so it is added there.
        {"name": "left-table", "key": True, "env": [[(332, 560), (447, 560), (447, SKIRT_TOP), (332, SKIRT_TOP)]], "below": LEGS_LEFT, "clip": CLIP_LEFT,
         "add": [[(402.5, 633.5), (416.5, 633.5), (416.5, 668.5), (402.5, 668.5)]]},
        # The shade is cream on the peach print, too close for the key's edge: it is the trapezoid measured off the
        # photo's B-R and B profiles; below it the cut keeps only the pole and its fitting.
        {"name": "lamp", "key": True, "env": [[(1180, 310), (1286, 310), (1286, 385), (1247, 385), (1247, 497), (1221, 497), (1221, 385), (1180, 385)]],
         "clip": [SHADE, [(1216, 376), (1250, 376), (1250, 500), (1216, 500)]], "exclude": [POT_TOP], "add": [SHADE]},
        {"name": "pot-plant", "key": True, "env": [[(1200, 474), (1293, 474), (1293, 574), (1220, 574), (1220, 517), (1215, 509), (1200, 504)]],
         "exclude": [POT_TOP]},
        {"name": "right-table", "key": True, "env": [[(1219, 558), (1318, 558), (1318, SKIRT_TOP), (1219, SKIRT_TOP)]], "below": LEGS_RIGHT, "clip": CLIP_RIGHT},
        {"name": "sofa-legs", "polys": [[(465, 679), (491, 679), (491, 698), (465, 698)], [(1176, 679), (1202, 679), (1202, 698), (1176, 698)]]},
        {"name": "flowers", "polys": [FLOWERS]},
        {"name": "tray", "polys": TRAY},
    ],
}
WINDOW_BOX = (719, 73, 957, 428)

photo8 = cv2.imread(SRC)
H, W = photo8.shape[:2]
assert (W, H) == (1672, 941), (W, H)
photo = photo8.astype(np.float32)
P2 = cv2.resize(photo8, (W * S, H * S), interpolation=cv2.INTER_LANCZOS4)
disk = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * r + 1, 2 * r + 1))
dil = lambda m, r: cv2.dilate(m.astype(np.uint8), disk(r)) > 0 if r > 0 else m.astype(bool)
ero = lambda m, r: cv2.erode(m.astype(np.uint8), disk(r)) > 0 if r > 0 else m.astype(bool)

# Curtain seeds against panels.mjs.
panels = [list(map(float, m)) for m in re.findall(r"\[\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+)\s*\]", open("scripts/room/panels.mjs").read())]
for (x0, y0, x1, y1), (name, poly) in zip(panels, CURTAINS.items()):
    px = [round(x0 * W / 1280), round(y0 * H / 720), round(x1 * W / 1280), round(y1 * H / 720)]
    print(f"curtain {name}: panels.mjs scaled {px}, traced {poly[0][0]:.0f}-{poly[1][0]:.0f} x {poly[0][1]:.0f}-{poly[2][1]:.0f}")

# The key: the photo with only the wallpaper magenta, aligned to the photo by ECC translation on the rest.
key = cv2.resize(cv2.imread(KEY), (W, H), interpolation=cv2.INTER_LANCZOS4).astype(np.float32)
mag = lambda im: np.sqrt(((im - np.float32([255, 0, 255])) ** 2).sum(2))  # BGR, magenta is symmetric
grey = lambda im: cv2.GaussianBlur(cv2.cvtColor(im.astype(np.float32), cv2.COLOR_BGR2GRAY), (0, 0), 1.0)
win = (ero(mag(key) >= MAGENTA, 6) & (np.arange(H)[:, None] < SKIRT_TOP)).astype(np.uint8) * 255
warp = np.eye(2, 3, dtype=np.float32)
_, warp = cv2.findTransformECC(grey(photo), grey(key), warp, cv2.MOTION_TRANSLATION, (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 200, 1e-6), win, 1)
print(f"key-wall shift (photo px): {warp[0, 2]:+.2f}, {warp[1, 2]:+.2f}")
key = cv2.warpAffine(key, warp, (W, H), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderMode=cv2.BORDER_REPLICATE)
keyfg2 = mag(cv2.resize(key, (W * S, H * S), interpolation=cv2.INTER_LINEAR)) >= MAGENTA
print(f"key: {100 * (mag(key) < MAGENTA)[:SKIRT_TOP].mean():.1f}% of the rows above the skirting read as wallpaper")


def fill_polys(polys, box):
    x0, y0, x1, y1 = box
    m = np.zeros(((y1 - y0) * S, (x1 - x0) * S), np.uint8)
    for p in polys:
        cv2.fillPoly(m, [np.array([((x - x0) * S, (y - y0) * S) for x, y in p]).round().astype(np.int32)], 1, cv2.LINE_8)
    return m > 0


def bbox_of(polys, pad):
    pts = np.array([q for p in polys for q in p], np.float32)
    return (max(0, int(pts[:, 0].min()) - pad), max(0, int(pts[:, 1].min()) - pad), min(W, int(np.ceil(pts[:, 0].max())) + pad), min(H, int(np.ceil(pts[:, 1].max())) + pad))


def grabcut(crop, gc):
    bgd, fgd = np.zeros((1, 65), np.float64), np.zeros((1, 65), np.float64)
    cv2.grabCut(crop, gc, None, bgd, fgd, 8, cv2.GC_INIT_WITH_MASK)
    return (gc == cv2.GC_FGD) | (gc == cv2.GC_PR_FGD)


def keep_traced(fg, trace):
    """The components of fg that lie mostly on the trace (drops specks GrabCut takes from the surroundings)."""
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg.astype(np.uint8), connectivity=8)
    keep = np.zeros(n, bool)
    for i in range(1, n):
        comp = lab == i
        keep[i] = stats[i, cv2.CC_STAT_AREA] >= 8 and (comp & trace).sum() >= 0.3 * stats[i, cv2.CC_STAT_AREA]
    return keep[lab]


def fill_holes(m):
    """m with every region it encloses filled (flood fill of the background from the border)."""
    pad = np.pad(~m, 1, constant_values=True).astype(np.uint8)
    ff = np.zeros((pad.shape[0] + 2, pad.shape[1] + 2), np.uint8)
    cv2.floodFill(pad, ff, (0, 0), 2)
    return m | (pad[1:-1, 1:-1] == 1)


def cut_part(part):
    """The part's mask at 2x over the whole photo."""
    if part.get("key"):
        polys = part["env"] + part.get("below", [])
        box = bbox_of(polys, KEY_BAND + 8)
        x0, y0, x1, y1 = box
        env = fill_polys(part["env"], box)
        below = fill_polys(part.get("below", []), box) if part.get("below") else np.zeros_like(env)
        above = (np.arange(y0 * S, y1 * S) < SKIRT_TOP * S)[:, None] & np.ones_like(env)
        kf = keyfg2[y0 * S:y1 * S, x0 * S:x1 * S]
        trace = ((env & kf & above) | (below & ~above))
        trace = cv2.morphologyEx(trace.astype(np.uint8), cv2.MORPH_OPEN, disk(1)) > 0
        outer = np.where(above, dil(trace, KEY_BAND * S), dil(trace, GC_BAND * S))
        inner = np.where(above, ero(trace, KEY_BAND * S), ero(trace, GC_BAND * S))
        seed = np.where(above, kf & env, below)
        gc = np.full(env.shape, cv2.GC_BGD, np.uint8)
        gc[outer] = cv2.GC_PR_BGD
        gc[outer & seed] = cv2.GC_PR_FGD
        gc[inner] = cv2.GC_FGD
        fg = grabcut(P2[y0 * S:y1 * S, x0 * S:x1 * S], gc)
        # Above the skirting the edge stays within KEY_TOL of the key's edge.
        fg = np.where(above, (fg & dil(trace, KEY_TOL * S)) | ero(trace, KEY_TOL * S), fg)
    else:
        polys = part["polys"]
        box = bbox_of(polys, GC_BAND + 8)
        x0, y0, x1, y1 = box
        trace = fill_polys(polys, box)
        if part.get("nogc"):
            fg = trace.copy()
        else:
            gc = np.full(trace.shape, cv2.GC_BGD, np.uint8)
            gc[dil(trace, GC_BAND * S)] = cv2.GC_PR_BGD
            gc[trace] = cv2.GC_PR_FGD
            gc[ero(trace, GC_BAND * S)] = cv2.GC_FGD
            fg = grabcut(P2[y0 * S:y1 * S, x0 * S:x1 * S], gc)
    fg = keep_traced(fg, trace)
    if part.get("dark"):
        fg = fill_holes(fg & (P2[y0 * S:y1 * S, x0 * S:x1 * S].max(2) < DARK))
        fg = keep_traced(fg, trace)
    if part.get("neutral_above"):
        # Above the fitted line only near-neutral dark pixels stay (max channel < DARK, R - G < 25).
        line = part["neutral_above"]
        xs2 = (np.arange(x0 * S, x1 * S) + 0.5) / S
        ys2 = (np.arange(y0 * S, y1 * S) + 0.5) / S
        top = np.interp(xs2, [q[0] for q in line], [q[1] for q in line])
        zone = (ys2[:, None] < top[None, :]) & ((xs2 >= line[0][0]) & (xs2 <= line[-1][0]))[None, :]
        c = P2[y0 * S:y1 * S, x0 * S:x1 * S].astype(np.int16)
        neutral = (c.max(2) < DARK) & (c[..., 2] - c[..., 1] < 25)
        fg &= ~(zone & ~neutral)
        fg = keep_traced(fg, trace)
    if part.get("clip"):
        fg &= fill_polys(part["clip"], box)
    if part.get("exclude"):
        fg &= ~fill_polys(part["exclude"], box)
    if part.get("not_red"):
        # The print's red and pink flowers, its peach ground and its red-brown stems, which the key kept between
        # the plant's leaves and stems: hue within 36 degrees of red (OpenCV 0-18, 160-180) at saturation >= 60
        # and value >= 40. The plant itself is green to yellow (hue 25 and up).
        # Only above NOT_RED_TO: lower down it took the left table's orange rim (y 569-570).
        hsv = cv2.cvtColor(P2[y0 * S:y1 * S, x0 * S:x1 * S], cv2.COLOR_BGR2HSV)
        rows = (np.arange(y0 * S, y1 * S) < part.get("not_red_to", H) * S)[:, None]
        fg &= ~(((hsv[..., 0] <= 18) | (hsv[..., 0] >= 160)) & (hsv[..., 1] >= 60) & (hsv[..., 2] >= 40) & rows)
        fg = keep_traced(fg, trace)
    if part.get("add"):
        fg |= fill_polys(part["add"], box)
    moved = int((fg ^ trace).sum() / S / S)
    print(f"  {part['name']:12} {int(fg.sum() / S / S):7d} px, {moved} px moved from the trace")
    full = np.zeros((H * S, W * S), bool)
    full[y0 * S:y1 * S, x0 * S:x1 * S] = fg
    return full


# Labels at 2x: wall above the middle of the skirting, floor below; then the objects in depth order.
# --reuse <names>: keep the earlier cut (.stock/room/stack/L2.png) of every part except the named ones.
CACHE = f"{CHECK}/L2.png"
redo = set(sys.argv[sys.argv.index("--reuse") + 1:]) if "--reuse" in sys.argv else None
cached = cv2.imread(CACHE, cv2.IMREAD_GRAYSCALE) if redo is not None else None
L2 = np.full((H * S, W * S), IDX["floor"], np.uint8)
L2[: round(649 * S)] = IDX["wall"]
for name, _ in DEPTH:
    if name == "cushions":
        cm = cv2.resize(cv2.imread(CUSHION_MASK, cv2.IMREAD_GRAYSCALE), (W * S, H * S), interpolation=cv2.INTER_LINEAR) > 127
        cm &= ~fill_polys([BRANCH_TIP], (0, 0, W, H))
        L2[cm] = IDX["cushions"]
    elif name in PARTS:
        print(name)
        for part in PARTS[name]:
            if cached is not None and part["name"] not in redo:
                mask = np.unpackbits(np.load(f"{CHECK}/part-{part['name']}.npy"))[: H * S * W * S].reshape(H * S, W * S) > 0
                if part.get("exclude"):
                    # An exclude added after the cut applies to the kept cut too: re-cutting a GrabCut part on its own
                    # does not reproduce its earlier cut (the sofa's moved 883 px at 2x, room-fix 20 Dec).
                    mask &= ~fill_polys(part["exclude"], (0, 0, W, H))
            else:
                mask = cut_part(part)
                np.save(f"{CHECK}/part-{part['name']}.npy", np.packbits(mask))
            L2[mask] = IDX[name]


def drop_specks(L, min_area):
    """Every 4-connected piece of a label under min_area px takes the label of the nearest pixel outside such pieces."""
    unknown = np.zeros(L.shape, bool)
    for k in range(N):
        _, lab, stats, _ = cv2.connectedComponentsWithStats((L == k).astype(np.uint8), connectivity=4)
        small = np.nonzero(stats[:, cv2.CC_STAT_AREA] < min_area)[0]
        small = small[small > 0]
        if len(small):
            unknown |= np.isin(lab, small)
    if not unknown.any():
        return L, 0
    _, near = cv2.distanceTransformWithLabels(unknown.astype(np.uint8), cv2.DIST_L2, 5, labelType=cv2.DIST_LABEL_PIXEL)
    val = np.zeros(near.max() + 1, np.uint8)
    val[near[~unknown]] = L[~unknown]
    return val[near], int(unknown.sum())


L2, specks = drop_specks(L2, 6 * S * S)
print(f"specks under 6 px given to their surroundings: {specks / S / S:.0f} px")
cv2.imwrite(CACHE, L2)

# Labels at 1x: the majority of each 2x2 block (ties go to the object further forward).
blocks = L2.reshape(H, S, W, S)
counts = np.stack([(blocks == k).sum((1, 3)) for k in range(N)], 0).astype(np.float32)
labels = np.argmax(counts + np.arange(N, dtype=np.float32)[:, None, None] * 1e-3, 0).astype(np.uint8)

# Bands: each pixel's nearest other label within BAND px, if the pair has an item in it.
dist = np.stack([cv2.distanceTransform((labels != k).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) for k in range(N)], 0)
own = labels[None] == np.arange(N)[:, None, None]
eligible = ITEM[:, None, None] | ITEM[labels][None]
d = np.where(own | ~eligible, np.inf, dist) - np.arange(N, dtype=np.float32)[:, None, None] * 1e-3
other = np.argmin(d, 0).astype(np.uint8)
band = np.take_along_axis(d, other[None].astype(np.int64), 0)[0] <= BAND + 0.01
front = np.where(band, np.maximum(labels, other), 255).astype(np.uint8)
back = np.where(band, np.minimum(labels, other), 255).astype(np.uint8)


def boxf(x, r):
    return cv2.boxFilter(x, -1, (2 * r + 1, 2 * r + 1), normalize=True, borderType=cv2.BORDER_REFLECT)


def guided(I, p, r=4, eps=1e-3):
    mI, mp = boxf(I, r), boxf(p, r)
    a = (boxf(I * p, r) - mI * mp) / (boxf(I * I, r) - mI * mI + eps)
    b = mp - a * mI
    return boxf(a, r) * I + boxf(b, r)


guide = cv2.cvtColor(P2, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255
alpha = np.ones((H, W), np.float32)
for f in np.unique(front[band]):
    q = guided(guide, (L2 == f).astype(np.float32))
    q = np.clip(cv2.resize(q, (W, H), interpolation=cv2.INTER_AREA), 0, 1)
    sel = band & (front == f)
    alpha[sel] = q[sel]
# The curtains' outer edges: alpha from the fitted edge instead of the guided filter. Where the curtain meets the print's
# peach ground the guide has no contrast, so the filter made a 4-5 px soft band there (1093-1099 at the right hem); that
# laid the curtain's colour 2-3 px out over a new wallpaper, a light line beside the dark palms, and darkened the hem's
# last columns. A linear ramp of HEM_RAMP px across the line, as the photo's own edge where the print's leaves touch it.
gy, gx = np.mgrid[0:H, 0:W].astype(np.float32) + 0.5
for side, zone in (("left", gx < 600), ("right", gx > 1075)):
    e = np.interp(gy[:, 0], [q[0] for q in HEM_PTS[side]], [q[1] for q in HEM_PTS[side]]).astype(np.float32)[:, None]
    sd = (gx - e) if side == "left" else (e - gx)  # + into the curtain
    sel = band & (front == IDX["curtains"]) & (back == IDX["wall"]) & zone & (gy >= HEM_RAMP_TOP) & (gy <= 447) & (np.abs(sd) <= 3)
    alpha[sel] = np.clip(0.5 + sd / HEM_RAMP, 0, 1)[sel]
    print(f"curtains {side} outer edge: {int(sel.sum())} band px with alpha from the fitted edge")
# The rod's top and bottom edges and the blind's top: alpha is the pixel's coverage of the fitted line (a 1 px ramp,
# as the photo's edge there). Not under the rings' tops above the rod (columns with rod pixels in rows <= 27).
bump = np.zeros(W, bool)
bump[598:1069] = (labels[:28, 598:1069] == IDX["front"]).any(0)
bump = cv2.dilate(bump.astype(np.uint8)[None], np.ones((1, 5), np.uint8))[0] > 0
rod_top = np.interp(gx[0], [q[0] for q in ROD_TOP], [q[1] for q in ROD_TOP]).astype(np.float32)[None, :]
for name, sd, zone, f_, b_ in (
        ("rod top", gy - rod_top, (gx >= 598) & (gx <= 1069) & (gy < 34) & ~bump[None, :], "front", "wall"),
        ("rod bottom", ROD_BOTTOM - gy, (gx >= 724) & (gx <= 953) & (gy > 32) & (gy < 42), "front", "wall"),
        ("blind top", gy - BLIND_TOP, (gx >= 719) & (gx <= 957) & (gy < 90), "back", "wall")):
    sel = band & (front == IDX[f_]) & (back == IDX[b_]) & zone & (np.abs(sd) <= 2.5)
    alpha[sel] = np.clip(0.5 + sd, 0, 1)[sel]
    print(f"{name}: {int(sel.sum())} band px with alpha from the fitted line")
a8 = np.where(band, np.round(alpha * 255), 255).astype(np.uint8)
a = a8.astype(np.float32) / 255


def fill_from(clean, target, sigmas=(2.5, 5, 10, 20)):
    """Normalized Gaussian convolution of the photo over `clean`, at the `target` pixels (widened where thin)."""
    ys, xs = np.nonzero(target)
    m = int(3 * sigmas[-1])
    y0, y1, x0, x1 = max(0, ys.min() - m), min(H, ys.max() + m + 1), max(0, xs.min() - m), min(W, xs.max() + m + 1)
    w = clean[y0:y1, x0:x1].astype(np.float32)
    im = photo[y0:y1, x0:x1]
    out = np.zeros(im.shape, np.float32)
    done = np.zeros(w.shape, bool)
    for s in sigmas:
        num = cv2.GaussianBlur(im * w[..., None], (0, 0), s)
        den = cv2.GaussianBlur(w, (0, 0), s)
        ok = ~done & (den >= (0.05 if s != sigmas[-1] else 1e-6))
        out[ok] = num[ok] / den[ok, None]
        done |= ok
    full = np.zeros((H, W, 3), np.float32)
    full[y0:y1, x0:x1] = out
    return full


# B and F per band pixel.
Bf = np.zeros((H, W, 3), np.float32)
Ff = np.zeros((H, W, 3), np.float32)
for k in range(N):
    clean = (labels == k) & (dist[k] == 0) & (cv2.distanceTransform((labels == k).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) >= 3)
    for role, out in ((back, Bf), (front, Ff)):
        sel = band & (role == k)
        if sel.any():
            out[sel] = fill_from(clean, sel)[sel]
# The ottoman's outline over the sofa and the rug (FEAT-005): the guided filter's alpha was a 0/1 step on the 1x label,
# whose rows step every 10-20 columns along the shallow rim, so every new ottoman look showed stair steps there. alpha is
# the pixel's coverage of the label's outline smoothed at 2x (Gaussian OTT_SMOOTH 2x px over its signed distance), a
# OTT_RAMP px ramp, moved out by OTT_OFFSET.
OTT_SMOOTH, OTT_RAMP, OTT_OFFSET, OTT_SMOOTH_TO = 3.0, 1.0, 0.0, H
def outline_coverage(k):
    """Each pixel's coverage (0-1) of label k's outline at 2x, smoothed (Gaussian OTT_SMOOTH over the signed distance)."""
    m2 = (L2 == k).astype(np.uint8)
    sdf2 = cv2.distanceTransform(m2, cv2.DIST_L2, cv2.DIST_MASK_PRECISE) - cv2.distanceTransform(1 - m2, cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
    sdf2 = np.where(m2 > 0, sdf2 - 0.5, sdf2 + 0.5)  # distance to the boundary between pixels, + inside
    sdf = cv2.resize(cv2.GaussianBlur(sdf2.astype(np.float32), (0, 0), OTT_SMOOTH), (W, H), interpolation=cv2.INTER_AREA) / S
    return np.clip(0.5 + (sdf + OTT_OFFSET) / OTT_RAMP, 0, 1)


# The right table's legs over the print, under its top (x 1225-1310, y 590-634): the guided filter put alpha 0.3-0.6 on
# the print's pink flowers beside the back leg, so the legs' edge layer carried a pink fringe over every new wallpaper.
for name, sel, k in (("ottoman outline", band & (front == IDX["ottoman"]) & np.isin(back, [IDX["sofa"], IDX["rug"]]) & (gy < OTT_SMOOTH_TO), IDX["ottoman"]),
                     ("right table legs", band & (front == IDX["front"]) & (back == IDX["wall"]) & (gx >= 1225) & (gx <= 1310) & (gy >= 590) & (gy <= 634), IDX["front"])):
    alpha[sel] = outline_coverage(k)[sel]
    print(f"{name}: {int(sel.sum())} band px with alpha from the smoothed outline")
a8 = np.where(band, np.round(alpha * 255), 255).astype(np.uint8)
a = a8.astype(np.float32) / 255
# The fills are estimates; I = alpha F + (1 - alpha) B must hold exactly. The residual is split between them by
# least squares (each moves in proportion to its weight in the blend, so at low alpha mostly B, at high alpha
# mostly F), then whatever a clip at 0 or 255 leaves over goes to the other one.
A = a[..., None]
r = photo - (A * Ff + (1 - A) * Bf)
nrm = A * A + (1 - A) * (1 - A)
# F's share is held within F_TOL of the front's own fill (FEAT-005): where the photo is lighter than both fills (the light
# halo round the finials, the rod's lit top) the least-squares share drove F to 255 at alpha 0.05-0.3, and that white,
# laid over a new wallpaper (and smeared further when a phone scales the layer down), drew light rings round the finials
# and light lines along the rod. The rest goes to B, which a new look of the back object replaces anyway.
F_TOL = 24
F = np.clip(Ff + np.clip(r * A / nrm, -F_TOL, F_TOL), 0, 255)
B = np.clip(np.where(A < 1, (photo - A * F) / np.maximum(1 - A, 1e-6), Bf + r * (1 - A) / nrm), 0, 255)
F = np.where(A > 0, np.clip((photo - (1 - A) * B) / np.maximum(A, 1e-6), 0, 255), Ff)
F8, B8 = np.round(F).astype(np.uint8), np.round(B).astype(np.uint8)

os.makedirs(OUT, exist_ok=True)
os.makedirs(EDGES, exist_ok=True)
cv2.imwrite(f"{OUT}/labels.png", labels)
cv2.imwrite(f"{OUT}/alpha.png", a8)
cv2.imwrite(f"{OUT}/back.png", back)
cv2.imwrite(f"{OUT}/front.png", front)


def resize_rgba(rgb, al, size):
    """Premultiplied resize (as build-layers.py does), so soft edges keep their colour."""
    pre = cv2.resize(rgb * al[..., None], size, interpolation=cv2.INTER_AREA)
    al = cv2.resize(al, size, interpolation=cv2.INTER_AREA)
    rgb = np.where(al[..., None] > 1e-4, pre / np.maximum(al[..., None], 1e-4), 0)
    return rgb, al


def bbox(m):
    ys, xs = np.nonzero(m)
    return [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]


# Edge layers.
# Where an object is the front, its edge layer also covers its own pixels within EDGE_PAD px inside its bands, opaque, in the
# photo's colour (FEAT-005). The back's layer ends 2 px inside the front object, where the front's band ended too; every
# image is resampled on its own (here for the smaller widths, and again by the browser, which on a phone scales the 1672
# files down), so at that shared boundary each kept a partial coverage c and the back's new colour leaked through at
# c (1 - c): a dark line 2 px inside the peach curtain's hems over the palms, light lines on the rod and rings round the
# finials over a pale paper. With the pad the front stays opaque across the back layer's end; at the pad's own end the
# photo lies over the photo.
EDGE_PAD = 4
edge_box = {}
for k, (name, _) in enumerate(DEPTH):
    isb, isf = band & (back == k), band & (front == k)
    if not (isb | isf).any():
        edge_box[name] = None
        continue
    pad = np.zeros_like(isf)
    if isf.any():
        pad = (cv2.distanceTransform((~isf).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE) <= EDGE_PAD) & (labels == k) & ~band
    x0, y0, x1, y1 = edge_box[name] = bbox(isb | isf | pad)
    rgb = np.where(isb[..., None], B8, np.where(isf[..., None], F8, np.where(pad[..., None], photo8, 0)))[y0:y1, x0:x1].astype(np.float32)
    al = np.where(isb | pad, 255, np.where(isf, a8, 0))[y0:y1, x0:x1].astype(np.float32) / 255
    for w in WIDTHS:
        if w == W:
            r, l = rgb, al
        else:
            s = w / W
            r, l = resize_rgba(rgb, al, (max(1, round((x1 - x0) * s)), max(1, round((y1 - y0) * s))))
        rgba = np.dstack([np.clip(r, 0, 255)[..., ::-1], l * 255]).round().astype(np.uint8)
        path = f"{EDGES}/{name}-{w}.webp"
        Image.fromarray(rgba, "RGBA").save(path, "WEBP", lossless=True, exact=True, quality=100, method=6)
    print(f"edge {name:9} box {edge_box[name]}, {int(isb.sum())} px as back, {int(isf.sum())} px as front, 1672: {os.path.getsize(f'{EDGES}/{name}-1672.webp') / 1024:.1f} KB, 640: {os.path.getsize(f'{EDGES}/{name}-640.webp') / 1024:.1f} KB")


# layers.json: objects with z, edge box, item box and tap polygons; item pairs with their band pixel counts.
def taps(k, name):
    m = (labels == k).astype(np.uint8)
    if name == "wall":
        x0, y0, x1, y1 = WINDOW_BOX
        m[y0:y1, x0:x1] = 0
    area = m.sum()
    cs, _ = cv2.findContours(m, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
    out = []
    for c in sorted(cs, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(c) < 0.02 * area:
            continue
        eps = 0.5
        p = cv2.approxPolyDP(c, eps, True)
        while len(p) > 40:
            eps *= 1.25
            p = cv2.approxPolyDP(c, eps, True)
        p = p[:, 0, :]
        bx0, by0 = int(p[:, 0].min()), int(p[:, 1].min())
        bx1, by1 = int(p[:, 0].max()) + 1, int(p[:, 1].max()) + 1
        pts = ", ".join(f"{100 * (x - bx0) / (bx1 - bx0):.1f}% {100 * (y - by0) / (by1 - by0):.1f}%" for x, y in p)
        out.append({"box": [bx0, by0, bx1, by1], "clipPath": f"polygon({pts})"})
    return out


objects = []
for k, (name, kind) in enumerate(DEPTH):
    o = {"id": name, "kind": kind, "z": k, "edge": edge_box[name]}
    if kind == "item":
        mine = (labels == k) | (band & ((back == k) | (front == k)))
        x0, y0, x1, y1 = bbox(mine)
        o["box"] = [max(0, x0 - 2), max(0, y0 - 2), min(W, x1 + 2), min(H, y1 + 2)]
        o["taps"] = taps(k, name)
    objects.append(o)
pairs = []
for f in range(N):
    for b in range(f):
        n = int((band & (front == f) & (back == b)).sum())
        if n and ITEM[f] and ITEM[b]:
            pairs.append({"front": DEPTH[f][0], "back": DEPTH[b][0], "px": n})
with open(JSON_OUT, "w") as fh:
    json.dump({"photo": [W, H], "widths": WIDTHS, "objects": objects, "pairs": pairs}, fh, indent=1)
    fh.write("\n")

# Overview of the labels.
COL = np.array([[60, 90, 140], [120, 160, 230], [200, 200, 200], [80, 200, 80], [220, 120, 220], [90, 90, 90], [40, 220, 220], [0, 200, 255], [255, 80, 80]], np.float32)
view = (photo * 0.45 + COL[labels] * 0.55)
view[band] = [255, 0, 255]
cv2.imwrite(f"{CHECK}/labels-view.png", view.clip(0, 255).astype(np.uint8))

# Matte sheets: 3x crops along each object's boundaries.
FRONT_BOXES = [(300, 300), (350, 282), (420, 288), (462, 330), (330, 380), (452, 420), (305, 470), (440, 480), (400, 540), (440, 565), (340, 600), (430, 620),
               (1192, 340), (1276, 350), (1233, 400), (1233, 470), (1218, 492), (1272, 500), (1222, 560), (1306, 600), (578, 32), (1090, 32), (840, 32), (650, 40),
               (742, 690), (930, 690), (836, 664), (760, 610), (862, 616), (800, 582), (880, 644), (470, 690), (1198, 690)]


def pick(m, n):
    ys, xs = np.nonzero(m)
    if not len(xs):
        return []
    pts = np.stack([xs, ys], 1).astype(np.float32)
    chosen = [pts[len(pts) // 2]]
    dmin = np.linalg.norm(pts - chosen[0], axis=1)
    for _ in range(n - 1):
        i = int(dmin.argmax())
        chosen.append(pts[i])
        dmin = np.minimum(dmin, np.linalg.norm(pts - pts[i], axis=1))
    return [(int(x), int(y)) for x, y in chosen]


def matte_sheet(k, name):
    edge = band & ((back == k) | (front == k)) & (labels == k)
    centres = pick(edge, 12) + (FRONT_BOXES if name == "front" else [])
    cov = np.where(labels == k, 1.0, 0.0)
    cov = np.where(band & (front == k), a, np.where(band & (back == k), 1 - a, cov))
    lab = (labels == k).astype(np.uint8)
    tiles = []
    for cx, cy in centres:
        x0, y0 = int(np.clip(cx - 24, 0, W - 48)), int(np.clip(cy - 18, 0, H - 36))
        x1, y1 = x0 + 48, y0 + 36
        p = cv2.resize(photo8[y0:y1, x0:x1], (144, 108), interpolation=cv2.INTER_LANCZOS4)
        m3 = cv2.resize(lab[y0:y1, x0:x1], (144, 108), interpolation=cv2.INTER_NEAREST)
        e = p.copy()
        e[(m3 > 0) & (cv2.erode(m3, np.ones((3, 3), np.uint8)) == 0)] = (255, 0, 255)
        c = cv2.cvtColor(cv2.resize((cov[y0:y1, x0:x1] * 255).astype(np.uint8), (144, 108), interpolation=cv2.INTER_NEAREST), cv2.COLOR_GRAY2BGR)
        g = np.full((108, 4, 3), 40, np.uint8)
        t = np.hstack([p, g, e, g, c])
        cv2.putText(t, f"{x0},{y0}", (3, 12), cv2.FONT_HERSHEY_SIMPLEX, 0.38, (0, 255, 255), 1, cv2.LINE_AA)
        tiles.append(t)
    per = 3
    blank = np.full_like(tiles[0], 40)
    while len(tiles) % per:
        tiles.append(blank)
    rows = [np.hstack(sum([[t, np.full((108, 10, 3), 40, np.uint8)] for t in tiles[i:i + per]], [])[:-1]) for i in range(0, len(tiles), per)]
    sheet = np.vstack(sum([[r, np.full((6, rows[0].shape[1], 3), 40, np.uint8)] for r in rows], [])[:-1])
    cv2.imwrite(f"{CHECK}/matte-{name}.png", sheet)


for k, (name, _) in enumerate(DEPTH):
    if edge_box[name]:
        matte_sheet(k, name)

# Exactness: every 1672 edge layer laid over the photo in depth order (straight alpha) rebuilds the photo.
comp = photo.copy()
for name, _ in DEPTH:
    if not edge_box[name]:
        continue
    x0, y0, x1, y1 = edge_box[name]
    lay = np.asarray(Image.open(f"{EDGES}/{name}-1672.webp").convert("RGBA")).astype(np.float32)
    al = lay[..., 3:] / 255
    comp[y0:y1, x0:x1] = lay[..., 2::-1] * al + comp[y0:y1, x0:x1] * (1 - al)
diff = np.abs(comp - photo).max(2)
print(f"exactness: edge layers over the photo vs the photo: max {diff.max():.1f}, p99.99 {np.percentile(diff, 99.99):.2f}, band px {int(band.sum())}, over 3: {int((diff > 3).sum())} px")
print("pairs:", ", ".join(f"{p['front']} over {p['back']} {p['px']}" for p in pairs))
for o in objects:
    if o["kind"] == "item":
        print(f"  {o['id']:9} box {o['box']}, {len(o['taps'])} tap area(s), {int((labels == o['z']).sum())} px")
