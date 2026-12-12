"""Run the isnet-anime matting model (rembg's isnet-anime.onnx) directly on CPU.

Pre/post-processing mirrors rembg's DisSession (see rembg/sessions/dis_anime.py):
  resize to 1024x1024 LANCZOS, x = v/255, (x - mean) / std with
  mean=(0.485,0.456,0.406), std=(1,1,1); output is min-max normalised per image
  and resized back to the source size with LANCZOS.
"""
from __future__ import annotations

import argparse
import pathlib
import sys
import time

import numpy as np
import onnxruntime as ort
from PIL import Image

Image.MAX_IMAGE_PIXELS = None

MEAN = (0.485, 0.456, 0.406)
STD = (1.0, 1.0, 1.0)


def preprocess(img: Image.Image, size: int = 1024) -> np.ndarray:
    im = img.convert("RGB").resize((size, size), Image.Resampling.LANCZOS)
    pixels = np.asarray(im).astype(np.float32)
    levels = np.arange(256, dtype=np.float32) / 255.0
    tensor = np.empty((1, 3, size, size), dtype=np.float32)
    for c in range(3):
        lut = (levels - MEAN[c]) / STD[c]
        tensor[0, c] = lut[pixels[:, :, c].astype(np.uint8)]
    return tensor


def predict(sess: ort.InferenceSession, img: Image.Image, size: int = 1024) -> np.ndarray:
    name = sess.get_inputs()[0].name
    out = sess.run(None, {name: preprocess(img, size)})[0][:, 0, :, :]
    out = np.squeeze(out, axis=0).astype(np.float32)
    out = (out - out.min()) / max(out.max() - out.min(), 1e-8)
    mask = Image.fromarray((out.clip(0, 1) * 255).astype(np.uint8), mode="L")
    mask = mask.resize(img.size, Image.Resampling.LANCZOS)
    return np.asarray(mask).astype(np.float32) / 255.0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("image")
    ap.add_argument("--model", default="models/isnet-anime.onnx")
    ap.add_argument("--out", default=".work/masks/isnet-anime.png")
    ap.add_argument("--size", type=int, default=1024)
    args = ap.parse_args()

    img = Image.open(args.image)
    t0 = time.time()
    so = ort.SessionOptions()
    so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
    so.intra_op_num_threads = 0
    sess = ort.InferenceSession(args.model, sess_options=so, providers=["CPUExecutionProvider"])
    alpha = predict(sess, img, args.size)
    print(f"inference {time.time() - t0:.1f}s  alpha range {alpha.min():.3f}-{alpha.max():.3f}")

    out = pathlib.Path(args.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray((alpha * 255).astype(np.uint8), mode="L").save(out)
    np.save(out.with_suffix(".npy"), alpha)
    print("wrote", out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
