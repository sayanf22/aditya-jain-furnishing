# The rug, edited in the whole photo.
REQUEST = "photo"
SRC_DIR = ".stock/room/rug"
ORIG = "geometric-grey"
# stones-blue (fidelity check, 19 Dec 2026): the first raw (raw-stones-blue-v1.png) drew the stones 1.6-1.9 times
# the client's size (ivory outline crossings per metre along the front rows 2.8-3.5 against 4.8-5.8 on IMG_6575);
# the second request, with the stones' size measured on the flattened photo, draws them 1.04-1.20 times.
LOOKS = ["stones-blue", "floral-charcoal", "lines-copper", "blocks-brown", "plush-plum", "streaks-grey"]
# The original's light (brighter towards the front, the sofa's shadow along the back), picked from previews at
# 0-0.8: stones 0.6 lifts the front as the original's without greying the ivory lines; floral, lines and blocks
# 0.6 the same (0.8 washes the front of the light grounds); plush and streaks 0.6 too (0.8 turns the plush's
# front pink-grey and washes the streaks' ivory).
LIGHT = {"stones-blue": 0.6, "floral-charcoal": 0.6, "lines-copper": 0.6, "blocks-brown": 0.6, "plush-plum": 0.6,
         "streaks-grey": 0.6}
BROAD = "fit2"
# The front edge (layerlib.front_face, fill_from own): stones, blocks and floral raws draw the rug 3.5-5 px lower at
# its front, so the outline cut off their face's dark bottom rows and left its lit top right above the floor shadow;
# each column's face is moved onto the photo's (0.75-1 px for lines and streaks, 0 for the plush). The band where
# the rug lies over the floor keeps those pixels; the default fill from the interior lifted the face's bottom row
# into a 1 px light line in every look.
FRONT_FACE = "floor"
BAND_OWN = "front"
SHARPEN = 0.45
RING = True
ENCODE = {"quality": 92, "smartSubsample": True}  # a print needs {"nearLossless": True, "quality": 40} (cushions.py)
SWATCH = (200, 740, 360, 900)  # the left part, clear of the furniture
PROFILE = {"cols": [(20, 700, 1650, 900)], "rows": [(20, 690, 1650, 910)]}
# The back edge behind the side tables and the sofa, both front corners, the front edge, the ottoman's foot.
EDGES = [(330, 660, 390, 710), (1230, 660, 1290, 710), (560, 660, 620, 710), (0, 880, 60, 930), (1610, 880, 1670, 930), (800, 890, 860, 940),
         (900, 840, 960, 890)]
# look: (file under image_genaration/png, crop box in its own pixels[, (neutral box, strength)]) for material-refs.py.
# The patterned rugs are cropped from their photos seen from straight above (scripts/room/rug-flat.py writes them
# to .stock/room/rug/flat/. There the floor tiles come out square, their grout lines about 490 px apart for a rug
# 1000 px wide, so each rug is about 2.05 tiles wide and 1.38-1.44 times as long: about 1.2 x 1.7 m with 60 cm tiles,
# which the white trainers in IMG_6572, about 10 cm across, agree with), inside the rug's edge and border, so no
# fringe or folded end is in the crop. The plain plush
# (IMG_6559) is cropped from its photo as it is, from the near half of the big rug, left of the runner.
# Neutral: the light floor tile beside each rug. The tile itself is a warm beige: in IMG_6572, where the white
# trainers read R/B 0.98 (neutral), it reads R/B 1.064, G/B 1.045. So each strength removes only the cast over
# that colour (IMG_6549 R/B 1.09-1.11, IMG_6575 1.18, IMG_6579 1.10); strength 0 where the tile reads as it does
# in IMG_6572 already.
FLAT = "../../.stock/room/rug/flat"
REFS = {
    "floral-charcoal": (f"{FLAT}/IMG_6549", (300, 230, 2700, 3850), ((300, 20, 1300, 130), 0.4)),
    "plush-plum": ("Rugs/IMG_6559", (700, 1900, 2250, 3550), ((60, 300, 360, 1200), 0)),
    "lines-copper": (f"{FLAT}/IMG_6569", (215, 215, 2680, 3825), ((300, 20, 1200, 120), 0)),
    "blocks-brown": (f"{FLAT}/IMG_6572", (230, 300, 2540, 3570), ((300, 20, 1200, 120), 0)),
    "stones-blue": (f"{FLAT}/IMG_6575", (221, 221, 2967, 4044), ((3060, 400, 3170, 1800), 0.6)),
    "streaks-grey": (f"{FLAT}/IMG_6579", (241, 241, 3316, 2320), ((300, 30, 1800, 160), 0.4)),
}
