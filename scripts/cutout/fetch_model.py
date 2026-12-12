"""Download the isnet-anime matting model used by make_cutout.py.

The file is ~176 MB and lives in models/ (git-ignored); fetching it once is
enough. Re-run is safe: an existing file is kept.
"""
from __future__ import annotations

import pathlib
import urllib.request

URL = "https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-anime.onnx"
DEST = pathlib.Path("models/isnet-anime.onnx")


def main() -> int:
    if DEST.exists() and DEST.stat().st_size > 100_000_000:
        print(f"already present: {DEST} ({DEST.stat().st_size / 1e6:.0f} MB)")
        return 0
    DEST.parent.mkdir(parents=True, exist_ok=True)
    tmp = DEST.with_suffix(".part")
    print(f"downloading {URL}")
    with urllib.request.urlopen(URL) as r, open(tmp, "wb") as f:
        total = int(r.headers.get("Content-Length", 0))
        done = 0
        while chunk := r.read(1 << 20):
            f.write(chunk)
            done += len(chunk)
            if total:
                print(f"\r{done / total * 100:5.1f}%", end="", flush=True)
    tmp.replace(DEST)
    print(f"\nwrote {DEST} ({DEST.stat().st_size / 1e6:.0f} MB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
