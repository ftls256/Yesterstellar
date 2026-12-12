"""Cut the duo illustration out of its paper background for in-game use.

Kept
  * both characters, opaque, with a matte solved from the paint edges
  * the earthen mound / grass they stand on
  * the lavender smoke, but as translucent alpha so it works on any UI colour

Removed
  * the plain watercolour paper (alpha 0)

The isnet-anime mask gives the silhouette. Alpha inside the band is solved from
C = a*F + (1-a)*B with colour fields propagated from the definite foreground and
definite background, which keeps painted edges crisp and leaves no white fringe.
"""
from __future__ import annotations

import argparse
import pathlib
import sys
from collections import deque

import numpy as np
from PIL import Image, ImageFilter

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from matte import _box_mean, clean_alpha, guided_filter  # noqa: E402

Image.MAX_IMAGE_PIXELS = None
PAPER = np.array([0.969, 0.930, 0.935], dtype=np.float32)


# --------------------------------------------------------------------------- #
# small helpers
# --------------------------------------------------------------------------- #
def smoothstep(x: np.ndarray, e0: float, e1: float) -> np.ndarray:
    t = np.clip((x - e0) / max(e1 - e0, 1e-6), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def box_mean(a: np.ndarray, r: int) -> np.ndarray:
    return _box_mean(a, r)


def fill_from_known(rgb: np.ndarray, known: np.ndarray, iters: int = 40) -> np.ndarray:
    val = np.where(known[..., None], rgb, 0.0).astype(np.float32)
    w = known.astype(np.float32)
    for _ in range(iters):
        vb = box_mean(val, 1)
        wb = box_mean(w, 1)
        newly = (~known) & (wb > 0.05)
        if not newly.any():
            break
        val[newly] = vb[newly] / wb[newly][:, None]
        w[newly] = 1.0
        known = known | newly
    return val / np.maximum(w, 1e-6)[..., None]


def label(mask: np.ndarray):
    h, w = mask.shape
    lab = np.zeros((h, w), np.int32)
    comps = []
    cur = 0
    ys, xs = np.nonzero(mask)
    for y0, x0 in zip(ys, xs):
        if lab[y0, x0]:
            continue
        cur += 1
        q = deque([(y0, x0)])
        lab[y0, x0] = cur
        pix = []
        while q:
            y, x = q.popleft()
            pix.append((y, x))
            for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                ny, nx = y + dy, x + dx
                if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                    lab[ny, nx] = cur
                    q.append((ny, nx))
        comps.append(pix)
    return lab, comps


def fill_holes(mask: np.ndarray, verbose: bool = False) -> np.ndarray:
    inv = ~mask
    _, comps = label(inv)
    h, w = mask.shape
    out = mask.copy()
    filled = 0
    for pix in comps:
        ys = [p[0] for p in pix]
        xs = [p[1] for p in pix]
        if min(ys) == 0 or min(xs) == 0 or max(ys) == h - 1 or max(xs) == w - 1:
            continue
        out[ys, xs] = True
        filled += 1
    if verbose:
        print(f"  hole fill: {filled}")
    return out


def keep_big(mask: np.ndarray, min_area: int) -> np.ndarray:
    _, comps = label(mask)
    out = np.zeros_like(mask)
    kept = 0
    for pix in comps:
        if len(pix) < min_area:
            continue
        ys = np.fromiter((p[0] for p in pix), dtype=np.int32, count=len(pix))
        xs = np.fromiter((p[1] for p in pix), dtype=np.int32, count=len(pix))
        out[ys, xs] = True
        kept += 1
    print(f"  components kept {kept} / {len(comps)}")
    return out


def drop_specks(alpha: np.ndarray, min_area: int = 220, thresh: float = 0.5) -> np.ndarray:
    _, comps = label(alpha > thresh)
    out = alpha.copy()
    for pix in comps:
        if len(pix) < min_area:
            ys = [p[0] for p in pix]
            xs = [p[1] for p in pix]
            out[ys, xs] = 0.0
    return out


def erode(mask: np.ndarray, r: int) -> np.ndarray:
    m = mask.astype(np.float32)
    for _ in range(r):
        m = (box_mean(m, 1) > 0.999).astype(np.float32)
    return m > 0.5


def median3(a: np.ndarray) -> np.ndarray:
    stack = np.stack([np.roll(np.roll(a, dy, 0), dx, 1)
                      for dy in (-1, 0, 1) for dx in (-1, 0, 1)], axis=0)
    return np.median(stack, axis=0).astype(np.float32)


def band_region(base: np.ndarray, inner: int = 3, outer: int = 7) -> np.ndarray:
    m = (base > 0.5).astype(np.float32)
    er = box_mean(m, inner) > 0.999
    di = box_mean(m, outer) > 0.002
    return di & ~er


# --------------------------------------------------------------------------- #
# layers
# --------------------------------------------------------------------------- #
def character_layer(rgb, raw, *, radius=3, eps=2e-4, haze=0.03, core_t=0.86,
                    bg_t=0.06, mix=0.9, stretch=(0.40, 0.93), mask_t=0.42,
                    solid_r=6, min_speck=220):
    a0 = clean_alpha(raw, haze)
    base = np.clip(guided_filter(rgb, a0 * 255.0, radius, eps * 255 * 255) / 255.0, 0, 1)

    F = fill_from_known(rgb, base > core_t, iters=40)
    B = fill_from_known(rgb, base < bg_t, iters=40)
    d = F - B
    den = (d * d).sum(axis=2)
    solve = np.clip(((rgb - B) * d).sum(axis=2) / np.maximum(den, 1e-6), 0.0, 1.0)
    conf = smoothstep(np.sqrt(den), 0.06, 0.22)

    band = band_region(base)
    solved = np.clip((conf * (mix * solve + (1 - mix) * base) + (1 - conf) * base
                      - stretch[0]) / (stretch[1] - stretch[0]), 0, 1)
    plain = np.clip((base - stretch[0]) / (stretch[1] - stretch[0]), 0, 1)
    a = np.where(band, solved, plain)
    a[a < 0.012] = 0.0
    a = median3(a)
    a = box_mean(a, 1)

    M = fill_holes(base > mask_t, verbose=True)
    solid = erode(M, solid_r)
    a = np.where(solid, 1.0, a)

    near_solid = box_mean((a > 0.85).astype(np.float32), 2) > 0.02
    a = np.where((a < 0.55) & ~near_solid, 0.0, a)
    a = np.clip(a, 0, 1)
    a = drop_specks(a, min_speck)

    w = smoothstep(a, 0.55, 0.95)[..., None]
    fg = F * (1 - w) + rgb * w
    fg[solid] = rgb[solid]
    return fg, a


def ground_layer(rgb, y_min=1380, lo=0.055, hi=0.22, feather=24, decon_min=0.15):
    """Paint coverage of the dirt mound.

    The mound is loose watercolour: dense soil is opaque, the gaps between the
    brush strokes are bare paper. Keying on the distance from paper keeps that
    lacy edge instead of sealing the whole blob into a solid sticker. The edge
    colour is un-premultiplied against the paper so the crumbs do not keep a
    pale rim when they sit on a dark UI.
    """
    d = np.linalg.norm(rgb - PAPER, axis=2)
    # no pre-blur here: blurring coverage lifts the pale paper rims between the
    # soil strokes up to opaque white specks
    cov = smoothstep(d, lo, hi)

    h = rgb.shape[0]
    yy = np.arange(h, dtype=np.float32)[:, None]
    ramp = np.clip((yy - (y_min - feather)) / float(feather), 0.0, 1.0)
    a = cov * ramp
    a = np.where(a < 0.05, 0.0, a)

    aa = np.clip(a, decon_min, 1.0)[..., None]
    dec = np.clip((rgb - (1.0 - aa) * PAPER) / aa, 0.0, 1.0)
    w = smoothstep(a, 0.08, 0.22)[..., None]
    fg = dec * w + rgb * (1 - w)
    return a, fg


def smoke_layer(rgb, paper=PAPER, lo=0.05, hi=0.45, gain=0.55, fade=70):
    d = np.linalg.norm(rgb - paper, axis=2)
    ds = box_mean(d, 3)
    a = smoothstep(ds, lo, hi) ** 0.9 * gain
    # let the haze dissolve before the canvas border so the PNG never shows a
    # hard rectangular edge of fog when it is dropped into a scene
    h, w = a.shape
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    edge = np.minimum(np.minimum(xx, w - 1 - xx), np.minimum(yy, h - 1 - yy))
    a = a * smoothstep(edge, 0.0, fade)
    return a


# --------------------------------------------------------------------------- #
def trim(fg, a, pad: int, thresh: float = 0.004):
    ys, xs = np.where(a > thresh)
    y0, y1 = max(int(ys.min()) - pad, 0), min(int(ys.max()) + 1 + pad, a.shape[0])
    x0, x1 = max(int(xs.min()) - pad, 0), min(int(xs.max()) + 1 + pad, a.shape[1])
    return fg[y0:y1, x0:x1], a[y0:y1, x0:x1], (x0, y0, x1, y1)


def to_image(fg: np.ndarray, a: np.ndarray) -> Image.Image:
    rgba = np.dstack([np.clip(fg, 0, 1) * 255.0, np.clip(a, 0, 1) * 255.0])
    return Image.fromarray(np.round(rgba).astype(np.uint8), mode="RGBA")


def add_shadow(rgba: Image.Image, spread: int = 28, strength: float = 0.40) -> Image.Image:
    a = np.asarray(rgba.getchannel("A"))
    ys = np.nonzero(a.max(axis=1) > 0.05)[0]
    y_bottom = int(ys.max())
    band = np.zeros_like(a)
    band[max(y_bottom - 120, 0): y_bottom + 1] = a[max(y_bottom - 120, 0): y_bottom + 1]
    sh = Image.fromarray(band).filter(ImageFilter.GaussianBlur(spread))
    sh = sh.point(lambda v: int(v * strength))
    shadow = Image.new("RGBA", rgba.size, (8, 6, 16, 0))
    shadow.putalpha(sh)
    out = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    out.alpha_composite(shadow)
    out.alpha_composite(rgba)
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default=".work/duo-original.jpg")
    ap.add_argument("--alpha", default=".work/masks/isnet-anime.npy")
    ap.add_argument("--out", default="assets/characters/duo-partners.png")
    ap.add_argument("--clean-out", default="")
    ap.add_argument("--pad", type=int, default=14)
    ap.add_argument("--no-ground", action="store_true")
    ap.add_argument("--no-smoke", action="store_true")
    ap.add_argument("--smoke-gain", type=float, default=0.55)
    ap.add_argument("--smoke-lo", type=float, default=0.05)
    ap.add_argument("--smoke-hi", type=float, default=0.45)
    ap.add_argument("--y-min", type=int, default=1380)
    ap.add_argument("--no-trim", action="store_true")
    ap.add_argument("--shadow", action="store_true")
    args = ap.parse_args()

    rgb = np.asarray(Image.open(args.src).convert("RGB")).astype(np.float32) / 255.0
    raw = np.load(args.alpha)

    fg, a_char = character_layer(rgb, raw)
    if args.no_ground:
        a_ground, ground_rgb = np.zeros_like(a_char), rgb
    else:
        a_ground, ground_rgb = ground_layer(rgb, y_min=args.y_min)

    subj = np.maximum(a_char, a_ground)
    subj_rgb = np.where((a_ground > a_char)[..., None], ground_rgb, fg)

    a_smoke = np.zeros_like(a_char) if args.no_smoke else smoke_layer(
        rgb, lo=args.smoke_lo, hi=args.smoke_hi, gain=args.smoke_gain)

    # smoke sits behind the opaque subject
    w_sub = subj
    w_smoke = a_smoke * (1.0 - subj)
    total = np.maximum(w_sub + w_smoke, 1e-6)
    a = np.clip(total, 0, 1)
    fg_out = (subj_rgb * w_sub[..., None] + rgb * w_smoke[..., None]) / total[..., None]
    fg_out[a <= 0.004] = 0

    if not args.no_trim:
        fg_out, a, box = trim(fg_out, a, args.pad)
        print(f"  trim {box}")

    img = to_image(fg_out, a)
    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    img.save(out, optimize=True)
    print(f"{img.size}  {out.stat().st_size / 1e6:.2f} MB  {out}")

    if args.clean_out:
        a_only = np.maximum(a_char, a_ground)
        fg_only = np.where((a_ground > a_char)[..., None], ground_rgb, fg)
        if not args.no_trim:
            fg_only, a_only, _ = trim(fg_only, a_only, args.pad)
        to_image(fg_only, np.clip(a_only, 0, 1)).save(args.clean_out, optimize=True)
        print("clean variant ->", args.clean_out)

    if args.shadow:
        p = out.with_name(out.stem + "-shadow" + out.suffix)
        add_shadow(img).save(p, optimize=True)
        print("shadow variant ->", p)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
