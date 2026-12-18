# The material reference for each look of an item (a generalization of curtain-refs.py), from the client's
# fabric and material photos under image_genaration/png/ (made by convert-textures.py). REFS in
# scripts/room/items/<item>.py: {look: (folder/file, crop box in the PNG's own pixels[, (white box, strength)])}.
# Each crop takes a flat, evenly lit part of one material only (no sample-book edge, no label, no other
# material beside it), large enough that the size of the weave or pattern shows. A photo taken under warm
# showroom light is white-balanced on a neutral part of the photo (the sample book's white edge, a label, a
# floor tile or paper): (white box, strength) removes that share of the neutral's colour cast from the crop.
#
#   python scripts/room/material-refs.py <item> [look ...]   (default: every look in REFS)
#   -> .stock/room/<item>/ref-<look>.png (thumbnail to 1024), refs-sheet.jpg (the photo with the crop marked,
#      then the crop). Printed: the crop's mean RGB, the neutral box's mean RGB, the crop's mean after balance.
import sys
import layerlib as ll
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageStat

item = sys.argv[1]
cfg = ll.config(item)
SRC = Path("image_genaration/png")
OUT = Path(f".stock/room/{item}")
looks = sys.argv[2:] or list(cfg.REFS)
assert looks, f"{item} has no REFS"
OUT.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("arial.ttf", 20)
mean = lambda im: np.array(ImageStat.Stat(im).mean)
tiles = []
for look in looks:
    photo, box, *balance = cfg.REFS[look]
    with Image.open(SRC / f"{photo}.png") as im:
        full = im.convert("RGB")
    ref = full.crop(box)
    line = f"{item} {look} ({photo}, {box}): crop mean RGB {mean(ref).round(1).tolist()}"
    if balance:
        white, strength = balance[0]
        m = mean(full.crop(white))
        gain = 1 + strength * (m.mean() / m - 1)
        ref = Image.fromarray(np.clip(np.asarray(ref).astype(float) * gain, 0, 255).round().astype("uint8"))
        line += f"; neutral {white} mean RGB {m.round(1).tolist()}, strength {strength}; after balance {mean(ref).round(1).tolist()}"
    print(line)
    ref.thumbnail((1024, 1024), Image.LANCZOS)
    ref.save(OUT / f"ref-{look}.png")
    marked = full.copy()
    draw = ImageDraw.Draw(marked)
    draw.rectangle(box, outline=(255, 0, 0), width=max(4, full.size[0] // 150))
    if balance:
        draw.rectangle(balance[0][0], outline=(0, 255, 255), width=max(4, full.size[0] // 150))
    marked.thumbnail((380, 520))
    c = ref.copy()
    c.thumbnail((480, 520))
    tile = Image.new("RGB", (900, 560), (32, 32, 32))
    tile.paste(marked, (0, 0))
    tile.paste(c, (400, 0))
    ImageDraw.Draw(tile).text((4, 530), f"{look}  ({photo})  {ref.size[0]}x{ref.size[1]}", fill=(255, 255, 255), font=font)
    tiles.append(tile)
cols = min(2, len(tiles))
rows = (len(tiles) + cols - 1) // cols
sheet = Image.new("RGB", (900 * cols, 560 * rows), (32, 32, 32))
for i, t in enumerate(tiles):
    sheet.paste(t, ((i % cols) * 900, (i // cols) * 560))
sheet.save(OUT / "refs-sheet.jpg", quality=88)
print("sheet", OUT / "refs-sheet.jpg", sheet.size)
