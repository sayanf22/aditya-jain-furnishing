# The fabric reference for each curtain look, from the client's curtain fabric photos
# (image_genaration/png/Curtains fabric/, made by convert-textures.py). Each reference is cropped from a
# flat, evenly lit part of one fabric only: no sample-book edge, no label, no other fabric beside it,
# so there is nothing else for the model to copy. Large crops, so the size of the weave or pattern shows.
#
#   python scripts/room/curtain-refs.py [look ...]  -> .stock/room/curtains/ref-<look>.png
#                                                     .stock/room/curtains/refs-sheet.jpg (review)
#
# A photo taken under the showroom's warm light can be white-balanced on a white part of the sample
# book: (box, strength) removes that share of the white's colour cast from the crop.
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageStat

SRC = Path("image_genaration/png/Curtains fabric")
OUT = Path(".stock/room/curtains")
# look: photo, (left, top, right, bottom) in the PNG's own pixels[, white balance]
REFS = {
    # Below the roll at the top of the sample, above the book's bottom edge.
    "weave-beige": ("Bocule (1)", (600, 1600, 3400, 4400)),
    # The book's white edge at the top left reads R119 G107 B104, so the crop (R119 G117 B113) looks
    # neutral grey, while beside the warm edge the fabric reads sea-green grey.
    "weave-green": ("Bocule", (300, 1300, 2700, 3700), ((60, 100, 300, 500), 0.7)),
    # Right of the darker fabric along the left edge. The photo has no white or neutral part; the crop
    # (R151 G144 B138) and the whole photo (R142 G137 B131) both read a near-neutral, faintly warm grey ground
    # (its least coloured 40%: R145 G142 B139), so it is not balanced and its prompt says grey, not blue.
    "jacquard-blue": ("Jacquard (1)", (800, 400, 2900, 3800)),
    # Right of the fabric along the left edge, above the label at the bottom left. The label's white reads
    # cool (R220 G224 B235); balanced at 0.7 the crop goes from R167 G158 B151 to R170 G159 B147.
    "jacquard-taupe": ("Jacquard", (500, 400, 2900, 3400), ((10, 3780, 120, 3930), 0.7)),
    # No neutral (only the black background at the bottom left, R4 G2 B3): not balanced.
    "crosshatch-grey": ("Polyester (1)", (300, 400, 2600, 3200)),
    # No neutral in the photo: not balanced.
    "arcs-beige": ("Polyester", (100, 200, 2900, 3800)),
    # The fuchsia velvet in the middle, between the lilac on the left and the pink on the right. The only
    # white (the background at the top) is clipped: not balanced.
    "velvet-fuchsia": ("Velvet (1)", (1300, 1500, 2900, 4500)),
    # The green velvet, below and right of the mustard one. The label's white reads pink (R255 G237 B251, red
    # clipped), so the photo has a magenta cast; balanced at 0.7 the crop goes from R148 G164 B145 to
    # R145 G169 B144. With red clipped this removes less of the cast than there is, never more.
    "velvet-green": ("Velvet", (1500, 1700, 3200, 3900), ((0, 400, 150, 520), 0.7)),
}
looks = sys.argv[1:] or list(REFS)
OUT.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("arial.ttf", 20)
tiles = []
for look in looks:
    photo, box, *balance = REFS[look]
    with Image.open(SRC / f"{photo}.png") as im:
        full = im.convert("RGB")
    ref = full.crop(box)
    if balance:
        white, strength = balance[0]
        m = np.array(ImageStat.Stat(full.crop(white)).mean)
        gain = 1 + strength * (m.mean() / m - 1)
        ref = Image.fromarray(np.clip(np.asarray(ref).astype(float) * gain, 0, 255).round().astype("uint8"))
    ref.thumbnail((1024, 1024), Image.LANCZOS)
    ref.save(OUT / f"ref-{look}.png")
    # Review tile: the whole photo with the crop marked, then the crop.
    marked = full.copy()
    ImageDraw.Draw(marked).rectangle(box, outline=(255, 0, 0), width=max(4, full.size[0] // 150))
    marked.thumbnail((380, 520))
    c = ref.copy()
    c.thumbnail((480, 520))
    tile = Image.new("RGB", (900, 560), (32, 32, 32))
    tile.paste(marked, (0, 0))
    tile.paste(c, (400, 0))
    ImageDraw.Draw(tile).text((4, 530), f"{look}  ({photo})  {ref.size[0]}x{ref.size[1]}", fill=(255, 255, 255), font=font)
    tiles.append(tile)
cols = 2
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new("RGB", (900 * cols, 560 * rows), (32, 32, 32))
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * 900, (i // cols) * 560))
sheet.save(OUT / "refs-sheet.jpg", quality=88)
print("ok", sheet.size)
