# Converts the client's room material photos (image_genaration/<download>/<Category>/*) to PNG:
# HEIC/HEIF (iPhone), PNG and JPG all come out as upright, 8-bit sRGB PNGs, so every tool and the
# image API reads them the same way.
#   - orientation: the HEIC transform (or the EXIF tag) is applied, so the pixels are upright
#   - colour: the embedded profile (iPhone photos are Display P3) is converted to sRGB
#   - transparency is flattened on white (the API gets a plain photo)
# Output: image_genaration/png/<Category>/<Name>.png (names trimmed; a repeated name gets " (n)"),
# a manifest (image_genaration/png/manifest.json) and labelled contact sheets for review
# (.stock/textures/sheet-<category>.jpg).
#
#   python scripts/room/convert-textures.py        (needs pillow-heif: pip install --target .stock/pylib pillow-heif)
import io, json, re, sys
from pathlib import Path

sys.path.insert(0, ".stock/pylib")
import pillow_heif
from PIL import Image, ImageCms, ImageDraw, ImageFont, ImageOps

pillow_heif.register_heif_opener()

ROOT = Path("image_genaration")
SRC = next(p for p in ROOT.iterdir() if p.is_dir() and p.name.startswith("drive-download"))
OUT = ROOT / "png"
SHEETS = Path(".stock/textures")
SRGB = ImageCms.createProfile("sRGB")
FONT = ImageFont.truetype("arial.ttf", 22)


def to_srgb(img: Image.Image) -> tuple[Image.Image, str]:
    icc = img.info.get("icc_profile")
    if img.mode in ("RGBA", "LA", "P"):
        img = img.convert("RGBA")
        flat = Image.new("RGB", img.size, (255, 255, 255))
        flat.paste(img, mask=img.split()[-1])
        img = flat
    elif img.mode != "RGB":
        img = img.convert("RGB")
    if not icc:
        return img, "none (taken as sRGB)"
    src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
    name = ImageCms.getProfileDescription(src).strip()
    if "srgb" in name.lower():
        return img, name
    return ImageCms.profileToProfile(img, src, SRGB, renderingIntent=ImageCms.Intent.RELATIVE_COLORIMETRIC, outputMode="RGB"), name


def split(stem: str) -> tuple[str, int]:
    """'Jacquard (1)' -> ('Jacquard', 1); 'Velvet ' -> ('Velvet', 0)."""
    m = re.search(r"\s*\((\d+)\)\s*$", stem)
    base = re.sub(r"\s+", " ", stem[: m.start()] if m else stem).strip()
    return base, int(m.group(1)) if m else 0


def names_for(files: list[Path]) -> dict[Path, str]:
    """Each PNG keeps its file's own name and number ('Jacquard (1).heic' -> 'Jacquard (1)'). When two
    files share one (Velvet.heic and Velvet.png), the camera original keeps it and the other gets the
    next number no file uses."""
    label = lambda b, n: b if n == 0 else f"{b} ({n})"
    natural = {f: split(f.stem) for f in files}
    rank = lambda f: (f.suffix.lower() not in (".heic", ".heif"), f.name)
    out: dict[Path, str] = {}
    for f in sorted(files, key=rank):
        if label(*natural[f]) not in out.values():
            out[f] = label(*natural[f])
    for f in sorted(files, key=rank):
        if f not in out:
            b, n = natural[f]
            while label(b, n) in out.values() or (b, n) in natural.values():
                n += 1
            out[f] = label(b, n)
    return out


manifest = []
for cat in sorted(p for p in SRC.iterdir() if p.is_dir()):
    files = sorted(p for p in cat.iterdir() if p.is_file())
    names = names_for(files)
    for f in files:
        with Image.open(f) as im:
            fmt = im.format
            before = im.size
            exif_orient = im.getexif().get(0x0112, 1)
            img = ImageOps.exif_transpose(im) if exif_orient not in (0, 1) and fmt != "HEIF" else im.copy()
            img.info = dict(im.info)
        img, profile = to_srgb(img)
        name = names[f]
        dest = OUT / cat.name / f"{name}.png"
        dest.parent.mkdir(parents=True, exist_ok=True)
        img.save(dest, optimize=False, icc_profile=ImageCms.ImageCmsProfile(SRGB).tobytes())
        manifest.append({"category": cat.name, "source": f.name, "png": str(dest.relative_to(ROOT)).replace("\\", "/"), "format": fmt, "size": list(img.size), "source_size": list(before), "exif_orientation": exif_orient, "profile": profile})
        print(f"{cat.name:15} {f.name:44} -> {name}.png  {img.size[0]}x{img.size[1]}  {fmt}  {profile}")

(OUT / "manifest.json").write_text(json.dumps(manifest, indent=1), encoding="utf-8")

# Contact sheets: one per category, 4 across, each tile labelled with its PNG name.
SHEETS.mkdir(parents=True, exist_ok=True)
TILE, LABEL, COLS = 440, 34, 4
for cat in sorted({m["category"] for m in manifest}):
    items = [m for m in manifest if m["category"] == cat]
    rows = (len(items) + COLS - 1) // COLS
    sheet = Image.new("RGB", (COLS * TILE, rows * (TILE + LABEL)), (32, 32, 32))
    draw = ImageDraw.Draw(sheet)
    for i, m in enumerate(items):
        with Image.open(ROOT / m["png"]) as im:
            im.thumbnail((TILE - 10, TILE - 10))
            x = (i % COLS) * TILE + (TILE - im.size[0]) // 2
            y = (i // COLS) * (TILE + LABEL) + (TILE - im.size[1]) // 2
            sheet.paste(im, (x, y))
        draw.text(((i % COLS) * TILE + 8, (i // COLS) * (TILE + LABEL) + TILE + 4), Path(m["png"]).stem, fill=(255, 255, 255), font=FONT)
    out = SHEETS / f"sheet-{cat.lower().replace(' ', '-')}.jpg"
    sheet.save(out, quality=88)
    print("sheet", out, sheet.size)
