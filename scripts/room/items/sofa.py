# The sofa's upholstery (no legs, no throw cushions), edited in the cushions' crop at 1.51x.
REQUEST = (409, 281, 1257, 758)
SRC_DIR = ".stock/room/sofa"
ORIG = "grey"
LOOKS = ["boucle-beige", "boucle-grey", "chenille-green", "chenille-leaf", "jacquard-red", "jacquard-paisley", "jute-beige", "jute-taupe", "linen-cream", "print-chevron", "print-paisley", "suede-floral", "tweed-pink", "tweed-sage", "velvet-rust", "velvet-grey"]
# Window light on the back cushions' tops, picked from previews at 0-0.8: beige boucle 0.6, as 0.8 turns the
# back cushions' tops pale; every other look the same.
LIGHT = {"boucle-beige": 0.6, "boucle-grey": 0.6, "chenille-green": 0.6, "chenille-leaf": 0.6, "jacquard-red": 0.6, "jacquard-paisley": 0.6,
         "jute-beige": 0.6, "jute-taupe": 0.6, "linen-cream": 0.6, "print-chevron": 0.6,
         "print-paisley": 0.6, "suede-floral": 0.6, "tweed-pink": 0.6, "tweed-sage": 0.6, "velvet-rust": 0.6, "velvet-grey": 0.6}
BROAD = "blur16"
SHARPEN = 0
# "lum": exposure only, as the wall. Per channel, the ring (on the wallpaper, cushions and rug around the sofa) moved
# 11 of the 16 looks further from the client's photo than the raw had them (mean dE(ab) 3.9 against 3.3; print-paisley
# 8.0 against 4.9, the ring cutting blue by 8.5%; .stock/room/fidcolour.py).
RING = "lum"
# Near-lossless: lossy q92 left the leaf chenille at p99 9 and the boucles at 8 on the largest channel; near-lossless
# 40 keeps them within 4 at 77-92 KB (1672), about 1.3x q92.
ENCODE = {"nearLossless": True, "quality": 40}
# match-colour.py, per look (strength): the looks whose model raws stayed warmer or richer than the client's photo after
# stricter requests (raw mean dE(ab) 3.3-5.5, mostly b +2 to +5; .stock/room/fidcolour.py). The match moves the
# upholstery's colour per lightness towards the client's fabric in this room's light, keeping the model's weave,
# pattern and lightness.
MATCH = {"chenille-leaf": 0.85, "jacquard-red": 0.85, "jute-beige": 0.85, "jute-taupe": 0.85, "print-chevron": 0.85,
         "print-paisley": 0.85, "tweed-pink": 0.85, "velvet-rust": 0.85}
SWATCH = (752, 468, 826, 542)  # the left back cushion's face, between the left pair and the seam at x 834
PROFILE = {"cols": [(450, 445, 1215, 560), (450, 600, 1215, 680)]}
# Arm tops over the wall, the back's top under the curtains, the bottom over the rug, the ottoman's rim.
EDGES = [(447, 440, 507, 490), (1160, 440, 1220, 490), (640, 420, 700, 470), (900, 420, 960, 470), (450, 645, 510, 695), (1160, 645, 1220, 695),
         (660, 640, 720, 690), (950, 640, 1010, 690)]
# look: (folder/file under image_genaration/png, crop box in its own pixels[, (neutral box, strength)]) for material-refs.py.
# Neutral boxes: white sample-book paper (Boucle (1), Jute, Tweed), the white roll above the sheet (Print (1), Print) or the
# off-white sample beside the sheet (Chenile); strength 0 only reports the neutral, where it reads neutral already.
REFS = {
    "boucle-beige": ("Sofa fabric/Boucle (1)", (200, 700, 2800, 3900), ((2560, 80, 2940, 240), 0.7)),
    "boucle-grey": ("Sofa fabric/Boucle", (150, 600, 2700, 3250)),
    "chenille-green": ("Sofa fabric/Chenile (1)", (500, 2800, 3700, 4150)),
    "chenille-leaf": ("Sofa fabric/Chenile", (1300, 200, 4700, 3500), ((150, 1000, 800, 2600), 0)),
    "jacquard-red": ("Sofa fabric/Jacquard (1)", (250, 200, 2950, 3650)),
    "jacquard-paisley": ("Sofa fabric/Jacquard", (350, 200, 4000, 2900)),
    "jute-beige": ("Sofa fabric/Jute (1)", (300, 300, 4000, 5400)),
    "jute-taupe": ("Sofa fabric/Jute", (400, 1500, 3600, 5100), ((150, 400, 550, 1000), 0.7)),
    "linen-cream": ("Sofa fabric/Lenin", (1000, 800, 2050, 3600)),
    "print-chevron": ("Sofa fabric/Print (1)", (380, 950, 2850, 3900), ((450, 100, 850, 450), 0)),
    "print-paisley": ("Sofa fabric/Print", (320, 650, 2900, 3650), ((700, 100, 2400, 400), 0.7)),
    "suede-floral": ("Sofa fabric/Suede", (100, 350, 2950, 3800)),
    "tweed-pink": ("Sofa fabric/Tweed (1)", (500, 700, 4000, 5300)),
    "tweed-sage": ("Sofa fabric/Tweed", (500, 900, 4000, 5300), ((500, 330, 760, 600), 0.7)),
    "velvet-rust": ("Sofa fabric/Velvet", (750, 200, 2550, 3600)),
    "velvet-grey": ("Sofa fabric/Velvet (1)", (100, 1200, 1900, 2950)),
}
