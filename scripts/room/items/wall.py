# The wallpaper, edited in the whole photo.
REQUEST = "photo"
SRC_DIR = ".stock/room/wall"
ORIG = "floral-peach"
LOOKS = ["palms-green", "texture-greige", "marble-cream", "tropical-sage", "texture-silver", "floral-gold"]
# Window and lamp light, picked from previews at 0-0.8: palms 0.6 brings the glow beside the curtains and
# around the lamp without greying the dark ground; the pale papers 0.6 too (0.8 washes the lamp's side).
LIGHT = {"palms-green": 0.6, "texture-greige": 0.6, "marble-cream": 0.6, "tropical-sage": 0.6, "texture-silver": 0.6, "floral-gold": 0.6}
BROAD = "fit2"
SHARPEN = 0.45
# "lum": exposure only. Per channel, the ring (on the curtains, sofa, plant and lamp in front of the wall) moved the pale
# papers 3-5 b and +1-3 a off the client's photo (greige, marble, silver: mean dE(ab) 4.0, 4.8, 3.2 against 1.5, 2.5,
# 1.9; tropical 2.3, floral-gold 3.1; .stock/room/fidcolour.py). The light pass stays per channel (the window light).
RING = "lum"
# q95: the palms at q92 were p99 9-10 on the largest channel; q95 p99 8 at 369 KB (1672), near-lossless 40 p99 4
# at 544 KB. A print that passes 8 at q95 needs {"nearLossless": True, "quality": 40} (cushions.py).
ENCODE = {"quality": 95, "smartSubsample": True}
# Per look (build-layers.py ENCODE_LOOK): palms-green after its colour match is p99 9 at q95 and q97, 8 at q99
# (483 KB at 1672); near-lossless 40 p99 4 at 585 KB.
ENCODE_LOOK = {"palms-green": {"quality": 99, "smartSubsample": True}}
# deghost-wall.py's colour match, per look (strength): palms-green's model raws drew the fronds golden in all five
# requests (b +10 to +16 on the lightest third against the client's photo); the match moves the wall's colour per
# lightness towards the client's paper in this room's light, keeping the model's pattern and lightness. floral-gold:
# the gold heads came out yellower and richer than the client's (b +8 on the lightest third, the charcoal ground +4).
MATCH = {"palms-green": 0.85, "floral-gold": 0.85}
# deghost-wall.py: the plain strip under the sill is smoothed along its rows for these looks, whose raws drew faint
# ghosts of the back cushions' tops in it (room-fix, 20 Dec).
APRON_CLEAN = ["texture-silver", "floral-gold"]
# deghost-wall.py: wall boxes (photo px) refilled from the wallpaper beside them, per look. texture-greige: the raw drew
# the left back cushion's top corner up to 7 px wider (photo x 506-512 at y 465, narrowing to the sofa at y 489), a
# peach wedge on the grey paper beside every cushion look; the ghost test leaves it as a closed strip (room-fix, 20 Dec).
REFILL = {"texture-greige": [(503, 459, 524, 492)]}
SWATCH = (1420, 120, 1560, 260)  # right of the lamp, high up
# Columns left and right of the curtains; rows across the sofa's shadow on the wall.
PROFILE = {"cols": [(0, 0, 548, 630), (1126, 0, 1672, 630)], "rows": [(447, 380, 1218, 440)]}
# The plant's leaves, the lamp shade, the pot plant, the rod's end, the skirting, a cushion corner, the window.
EDGES = [(300, 285, 360, 335), (420, 320, 480, 370), (1170, 320, 1230, 370), (1250, 470, 1310, 520), (550, 10, 610, 60), (100, 610, 160, 660),
         (500, 450, 560, 500), (690, 60, 750, 110)]
# look: (folder/file under image_genaration/png, crop box in its own pixels[, (neutral box, strength)]) for material-refs.py.
# Neutral boxes: the sample book's white label (IMG_6476), the showroom wall (IMG_6492), the floor tile (IMG_6498) and a white
# box on the shelf (IMG_6507); strength 0 only reports the neutral.
REFS = {
    "palms-green": ("Wallpaper/IMG_6476", (300, 450, 2650, 3900), ((2800, 485, 2850, 520), 0.7)),
    "texture-greige": ("Wallpaper/IMG_6486", (300, 400, 2400, 2800)),
    "marble-cream": ("Wallpaper/IMG_6492", (100, 700, 2900, 3900), ((30, 30, 230, 200), 0)),
    "tropical-sage": ("Wallpaper/IMG_6498", (150, 450, 2600, 3200), ((1820, 30, 1950, 200), 0)),
    "texture-silver": ("Wallpaper/IMG_6500", (300, 100, 2650, 1800)),
    "floral-gold": ("Wallpaper/IMG_6507", (500, 250, 2600, 2100), ((2643, 672, 2912, 1120), 0)),
}
