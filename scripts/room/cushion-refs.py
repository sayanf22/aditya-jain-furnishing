# The fabric references for each cushion look, from the client's cushion photos (image_genaration/png/
# Cushions/, made by convert-textures.py). The room has two kinds of cushion at each end of the sofa:
# a printed one in front and a plain one standing behind it. The client's photos used here pair the
# same way (a printed cushion in front of a plain navy one), so a look re-covers both, as the photo
# pairs them: the front cushions in the print, the ones behind in the plain fabric.
# Each reference is cropped from inside one cushion's face only: no edge, no other cushion, no room,
# nothing else for the model to copy. The edge finish (piping) is described in the prompt instead.
#
#   python scripts/room/cushion-refs.py   -> .stock/room/cushions/ref-<look>-print.png, ref-<look>-plain.png
#                                            .stock/room/cushions/refs-sheet.jpg (review)
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

SRC = Path("image_genaration/png/Cushions")
OUT = Path(".stock/room/cushions")
# look: photo, and per cushion (left, top, right, bottom) inside its face, in the PNG's own pixels
REFS = {
    "abstract": ("8C0C0A96-D76C-4A75-B133-8100F37725FB", {
        # Left of the printed cushion's right side, which curves away against the window.
        "print": (190, 620, 800, 1200),
        # The navy velvet cushion behind it: the strip between its left piping and the printed cushion.
        "plain": (52, 600, 112, 1000),
    }),
    "jacobean": ("IMG_7566", {
        # Below the dip in the printed cushion's top edge, where the navy cushion behind shows through.
        "print": (300, 460, 765, 830),
        # The navy cushion behind it, between its left piping and the printed cushion.
        "plain": (72, 310, 240, 740),
    }),
    "floral": ("B4224631-8DB1-41E0-98F7-3E02306F9C68", {
        # The middle floral cushion, left of the plain grey cushion in front of it.
        "print": (280, 560, 540, 860),
        # The plain grey linen cushion in front, right-hand one, inside its face.
        "plain": (600, 720, 860, 1000),
    }),
    "kilim": ("E3528B83-2726-4CED-8143-19030D7F9709", {
        # The front right cushion of the row; every cushion in the photo is this print, so no plain one.
        "print": (660, 720, 960, 980),
    }),
    "lines": ("IMG_6508", {
        # The line-print cushion in front, inside its face (most of it, so the size of the shapes shows).
        "print": (400, 1400, 2600, 3500),
        # The kilim cushion behind it at the top of the photo, inside its face.
        "plain": (1000, 20, 2800, 820),
    }),
    "botanical": ("IMG_6532", {
        # Inside the cushion's face, most of it, so the size of the flowers shows. The photo shows this
        # cushion on its own, so the plain beige cushions behind stay as they are.
        "print": (269, 1075, 2688, 3405),
    }),
}
looks = sys.argv[1:] or list(REFS)
OUT.mkdir(parents=True, exist_ok=True)
font = ImageFont.truetype("arial.ttf", 20)
tiles = []
for look in looks:
    photo, boxes = REFS[look]
    with Image.open(SRC / f"{photo}.png") as im:
        full = im.convert("RGB")
    crops = {}
    for part, box in boxes.items():
        ref = full.crop(box)
        ref.thumbnail((1024, 1024), Image.LANCZOS)
        ref.save(OUT / f"ref-{look}-{part}.png")
        crops[part] = ref
    # Review tile: the whole photo with the crops marked, then each crop.
    marked = full.copy()
    d = ImageDraw.Draw(marked)
    for part, box in boxes.items():
        d.rectangle(box, outline=(255, 0, 0) if part == "print" else (0, 200, 255), width=max(4, full.size[0] // 150))
    marked.thumbnail((380, 520))
    tile = Image.new("RGB", (900, 560), (32, 32, 32))
    tile.paste(marked, (0, 0))
    x = 400
    for part in crops:
        c = crops[part].copy()
        c.thumbnail((300 if part == "print" else 160, 520))
        tile.paste(c, (x, 0))
        x += c.size[0] + 20
    label = "  ".join(f"{p} {crops[p].size[0]}x{crops[p].size[1]}" for p in crops)
    ImageDraw.Draw(tile).text((4, 530), f"{look}  ({photo[:8]})  {label}", fill=(255, 255, 255), font=font)
    tiles.append(tile)
sheet = Image.new("RGB", (900, 560 * len(tiles)), (32, 32, 32))
for i, t in enumerate(tiles):
    sheet.paste(t, (0, i * 560))
sheet.save(OUT / "refs-sheet.jpg", quality=88)
print("ok", sheet.size)
