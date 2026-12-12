"""Matte refinement helpers: guided-filter edge snapping, background colour
estimation by diffusion, and edge colour decontamination.

Everything is plain numpy + PIL so the pipeline stays reproducible.
"""
from __future__ import annotations

import numpy as np


def _box_sum(a: np.ndarray, r: int) -> np.ndarray:
    """Sum over a (2r+1)x(2r+1) window using an integral image (edge-clamped)."""
    h, w = a.shape[:2]
    tail = a.shape[2:]
    pad = ((r + 1, r), (r + 1, r)) + ((0, 0),) * len(tail)
    ii = np.pad(a, pad, mode="edge").cumsum(0).cumsum(1)
    k = 2 * r + 1
    out = ii[k:, k:] - ii[:-k, k:] - ii[k:, :-k] + ii[:-k, :-k]
    return out[:h, :w]


def _box_mean(a: np.ndarray, r: int) -> np.ndarray:
    return _box_sum(a, r) / float((2 * r + 1) ** 2)


def guided_filter(guide: np.ndarray, src: np.ndarray, radius: int = 8, eps: float = 1e-4) -> np.ndarray:
    """He et al. guided filter. guide: (h,w) or (h,w,c); src: (h,w) float."""
    p = src[..., None] if guide.ndim == 3 else src
    mean_i = _box_mean(guide, radius)
    mean_p = _box_mean(p, radius)
    corr_ip = _box_mean(guide * p, radius)
    corr_ii = _box_mean(guide * guide, radius)
    var_i = corr_ii - mean_i * mean_i
    cov_ip = corr_ip - mean_i * mean_p
    a = cov_ip / (var_i + eps)
    b = mean_p - a * mean_i
    mean_a = _box_mean(a, radius)
    mean_b = _box_mean(b, radius)
    return (mean_a * guide + mean_b)[..., 0]


def diffuse_fill(rgb: np.ndarray, known: np.ndarray, iterations: int = 9) -> np.ndarray:
    """Estimate a smooth colour field over unknown pixels by repeated blurring.

    `known` is a boolean mask of reliably background pixels. Blurring a
    premultiplied image and dividing by the blurred mask spreads the known
    colours into the unknown area while keeping local colour trends.
    """
    w = known.astype(np.float32)
    # multi-scale: start wide, shrink so fine colour trends are preserved
    radii = [64, 48, 32, 24, 16, 12, 8, 5, 3, 2, 1][:iterations]
    num = rgb * w[..., None]
    den = w.copy()
    out = rgb.copy()
    for r in radii:
        num = _box_mean(num, r)
        den = _box_mean(den, r)
    den = np.maximum(den, 1e-6)
    out = num / den[..., None]
    return out


def unpremultiply(rgb: np.ndarray, alpha: np.ndarray, bg: np.ndarray) -> np.ndarray:
    """Recover foreground colour from C = a*F + (1-a)*B."""
    a = np.clip(alpha, 1e-3, 1.0)[..., None]
    fg = (rgb - (1.0 - a) * bg) / a
    return np.clip(fg, 0.0, 1.0)


def clean_alpha(alpha: np.ndarray, floor: float = 0.02) -> np.ndarray:
    """Drop sub-threshold haze and rescale so the ramp starts at `floor`."""
    a = alpha.astype(np.float32).copy()
    solid = a >= 0.995
    a = np.where(a < floor, 0.0, a)
    # stretch the low end so faint JPEG/watercolour haze does not read as grey
    low = a < 0.55
    a[low] = np.clip((a[low] - floor) / (0.55 - floor), 0.0, 1.0) * 0.55
    a[solid] = 1.0
    return a


def grow_alpha_edges(alpha: np.ndarray, radius: int = 1) -> np.ndarray:
    """Small max-filter on the alpha ramp, used to close 1px gaps in line art."""
    out = alpha.copy()
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            out = np.maximum(out, np.roll(np.roll(alpha, dy, 0), dx, 1))
    return out
