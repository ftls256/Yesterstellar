"""Compile the aligned road mask into conservative, image-space road intervals."""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parents[2]
source = root / 'Assets' / 'Images' / 'opening-street-daylight.png'
mask_path = root / 'Assets' / 'Images' / 'opening-street-road-mask.png'
with Image.open(source) as image:
    artwork = image.convert('RGB')
with Image.open(mask_path) as image:
    if image.size != artwork.size:
        raise ValueError('Road mask must have the exact same dimensions as the background.')
    gray = np.asarray(image.convert('L'))
height, width = gray.shape
binary_ratio = float(np.mean((gray < 32) | (gray > 223)))
if binary_ratio < .93:
    raise ValueError(f'Expected a binary road mask, received only {binary_ratio:.1%} black/white pixels.')
white = gray > 191
if not .03 < float(white.mean()) < .7:
    raise ValueError('Road mask coverage is implausible.')
# A three-row vote removes isolated pixels without shifting the curb appreciably.
white = (np.vstack([white[:1], white[:-1]]).astype(int) + white.astype(int) + np.vstack([white[1:], white[-1:]]).astype(int)) >= 2
rows = []
previous = None
missing = 0
for y in range(height - 1, -1, -1):
    edges = np.diff(np.r_[False, white[y], False].astype(np.int8))
    starts = np.flatnonzero(edges == 1)
    ends = np.flatnonzero(edges == -1) - 1
    runs = [(int(left), int(right)) for left, right in zip(starts, ends) if right - left >= 3]
    if previous is not None:
        connected = [(left, right) for left, right in runs if left <= previous[1] + 3 and right >= previous[0] - 3]
        runs = connected
    if not runs:
        if previous is not None:
            missing += 1
            if missing > 3:
                break
        continue
    missing = 0
    if previous is None:
        left, right = max(runs, key=lambda run: run[1] - run[0])
    else:
        left, right = max(runs, key=lambda run: (run[1] - run[0]) + 3 * max(0, min(run[1], previous[1]) - max(run[0], previous[0])))
    previous = (left, right)
    margin = min(18, max(1, (right - left) * .075))
    safe_left, safe_right = left + margin, right - margin
    if safe_right > safe_left:
        rows.append((y, safe_left, safe_right))
rows.reverse()
if len(rows) < height * .15:
    raise ValueError('The road region is too short to cover the foreground and distance.')
# Keep every image row: the small data module preserves the true irregular curbs.
data = {'width': width, 'height': height,
        'rows': [[round(y / height, 7), round(left / width, 7), round(right / width, 7)] for y, left, right in rows]}
target = root / 'Project' / 'opening-road.data.js'
target.write_text('// Generated from the aligned road mask; regenerate with scripts/prepare-opening-road.py.\nexport const OPENING_ROAD = ' + json.dumps(data, separators=(',', ':')) + ';\n', encoding='utf-8')
# This overlay is a review artifact, not a runtime asset.
overlay = Image.new('RGBA', artwork.size)
draw = ImageDraw.Draw(overlay)
for y, left, right in rows:
    draw.line((left, y, right, y), fill=(150, 238, 181, 60))
    draw.point((left, y), fill=(192, 255, 177, 220))
    draw.point((right, y), fill=(192, 255, 177, 220))
preview = Image.alpha_composite(artwork.convert('RGBA'), overlay)
preview.save(root / 'Project' / '.tmp' / 'opening-road-surface-overlay.png')
print(f'Road mask compiled: {len(rows)} rows, y={rows[0][0]}..{rows[-1][0]}, binary={binary_ratio:.1%}, data={target.stat().st_size:,} bytes')
