"""Render QA previews for a cutout PNG: checkerboard, dark UI, warm UI cards."""
from __future__ import annotations

import argparse
import pathlib

import numpy as np
from PIL import Image

Image.MAX_IMAGE_PIXELS = None


def checker(w: int, h: int, s: int = 28) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w]
    c = (((xx // s) + (yy // s)) % 2).astype(np.uint8)
    v = np.where(c == 1, 226, 197).astype(np.uint8)
    return np.dstack([v, v, v])


def over(rgba: Image.Image, bg: np.ndarray) -> Image.Image:
    rgb = np.asarray(rgba.convert("RGB")).astype(np.float32)
    a = np.asarray(rgba.getchannel("A")).astype(np.float32)[..., None] / 255.0
    out = rgb * a + bg.astype(np.float32) * (1 - a)
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))


def flat(w: int, h: int, color: tuple[int, int, int]) -> np.ndarray:
    return np.tile(np.array(color, dtype=np.uint8), (h, w, 1))


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("png")
    ap.add_argument("--outdir", default=".work/preview")
    ap.add_argument("--crops", default="")
    args = ap.parse_args()

    img = Image.open(args.png).convert("RGBA")
    w, h = img.size
    outdir = pathlib.Path(args.outdir)
    outdir.mkdir(parents=True, exist_ok=True)
    stem = pathlib.Path(args.png).stem

    bgs = {
        "checker": checker(w, h),
        "dark": flat(w, h, (17, 19, 28)),
        "light": flat(w, h, (242, 240, 246)),
        "green": flat(w, h, (0, 255, 60)),
        "card": flat(w, h, (58, 46, 74)),
    }
    for name, bg in bgs.items():
        over(img, bg).save(outdir / f"{stem}-{name}.png")

    # contact sheet at half size
    thumbs = []
    for name in ("checker", "dark", "light", "card"):
        t = over(img, bgs[name]).resize((w // 2, h // 2), Image.Resampling.LANCZOS)
        thumbs.append(t)
    tw, th = thumbs[0].size
    sheet = Image.new("RGB", (tw * 2 + 24, th * 2 + 24), (24, 24, 28))
    for i, t in enumerate(thumbs):
        sheet.paste(t, ((i % 2) * (tw + 24), (i // 2) * (th + 24)))
    sheet.save(outdir / f"{stem}-sheet.png")
    print("previews ->", outdir, "size", (tw, th))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
