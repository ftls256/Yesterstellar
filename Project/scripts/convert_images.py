from pathlib import Path
from PIL import Image

root = Path(r"D:\6.7\杂七杂八的文件\Important Files\YesterStellar")
proj = root / "Project"
assets = proj / "assets"
backup = root / "Assets" / "Images"

def to_rgb(im):
    if im.mode in ("RGBA", "LA", "P"):
        im = im.convert("RGBA")
        bg = Image.new("RGB", im.size, (255, 255, 255))
        bg.paste(im, mask=im.split()[-1])
        return bg
    return im.convert("RGB")

for src in sorted(assets.rglob("*")):
    if not src.is_file() or src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
        continue
    rel = src.relative_to(assets)
    target = src if src.suffix.lower() == ".webp" else src.with_suffix(".webp")
    im = Image.open(src)
    im.load()
    if src.suffix.lower() != ".webp":
        im.save(target, "WEBP", quality=85, method=6)
    # JPG backup with the original structure under Assets/Images
    jpg = backup / rel.with_suffix(".jpg")
    jpg.parent.mkdir(parents=True, exist_ok=True)
    to_rgb(im).save(jpg, "JPEG", quality=90, subsampling=0, optimize=True)
    print(f"{rel} -> {target.name} ({target.stat().st_size} bytes), backup {jpg.relative_to(root)} ({jpg.stat().st_size} bytes)")
    if src.suffix.lower() != ".webp":
        src.unlink()
