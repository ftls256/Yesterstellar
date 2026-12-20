"""Verify browser-sampled impact centers and complete ripple footprints against the original road mask."""
from pathlib import Path
import json
from math import cos, sin, tau, isfinite
from PIL import Image
import numpy as np

root = Path(__file__).resolve().parents[2]
samples = json.loads((root / 'Project' / '.tmp' / 'opening-road-samples.json').read_text(encoding='utf-8'))
with Image.open(root / 'Assets' / 'Images' / 'opening-street-road-mask.png') as image:
    mask = np.asarray(image.convert('L')) > 191
height, width = mask.shape
failures = []
checks = 0
for index, sample in enumerate(samples):
    if not all(isfinite(sample[name]) for name in ['x', 'y', 'rx', 'ry']):
        raise AssertionError(f'Invalid road sample: {sample}')
    points = [(sample['x'], sample['y'])]
    points += [(sample['x'] + sample['rx'] * cos(tau * step / 48),
                sample['y'] + sample['ry'] * sin(tau * step / 48)) for step in range(48)]
    for x, y in points:
        pixel_x, pixel_y = int(x * width), int(y * height)
        checks += 1
        if not (0 <= pixel_x < width and 0 <= pixel_y < height and mask[pixel_y, pixel_x]):
            failures.append((index, pixel_x, pixel_y))
if failures:
    raise AssertionError(f'{len(failures)} points crossed actual road boundaries; first failures: {failures[:8]}')
print(f'Passed: {len(samples)} browser impact samples and {checks:,} center/ripple-boundary checks stay inside the actual road mask.')
