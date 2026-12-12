from pathlib import Path
from PIL import Image

proj = Path(__file__).resolve().parent.parent
root = proj.parent / "YesterStellar-Backups"
assets = proj / "assets"
backup = root / "Assets" / "Images"


def backup_png(im, target: Path):
    target.parent.mkdir(parents=True, exist_ok=True)
    im.save(target, "PNG", optimize=True)


# 资源目录：PNG/JPG 转 WebP，所有 WebP 统一备份 PNG
for src in sorted(assets.rglob("*")):
    if not src.is_file() or src.suffix.lower() not in (".png", ".jpg", ".jpeg", ".webp"):
        continue
    rel = src.relative_to(assets)
    target = src if src.suffix.lower() == ".webp" else src.with_suffix(".webp")
    im = Image.open(src)
    im.load()
    if src.suffix.lower() != ".webp":
        im.save(target, "WEBP", quality=85, method=6)
    backup_png(im, backup / rel.with_suffix(".png"))
    print(f"{rel} -> {target.name} ({target.stat().st_size} bytes), backup {rel.with_suffix('.png')}")
    if src.suffix.lower() != ".webp":
        src.unlink()

# 根目录默认立绘同样备份 PNG
for name in ("character.webp", "java-character.webp"):
    src = proj / name
    if not src.exists():
        continue
    im = Image.open(src)
    im.load()
    backup_png(im, backup / (src.stem + ".png"))
    print(f"{name} backup {src.stem}.png")

# 备份目录只保留 PNG
for junk in list(backup.rglob("*.jpg")) + list(backup.rglob("*.jpeg")):
    junk.unlink()
    print(f"removed {junk.relative_to(root)}")
