"""Verify the new air curtain is visibly rendered outside the road, without streaks on asphalt."""
from pathlib import Path
import json
import numpy as np
from PIL import Image

project = Path(__file__).resolve().parents[1]
with Image.open(project / '.tmp' / 'air-rain-visible.png') as image:
    visible = np.asarray(image.convert('RGB'), dtype=np.int16)
with Image.open(project / '.tmp' / 'air-rain-hidden.png') as image:
    hidden = np.asarray(image.convert('RGB'), dtype=np.int16)
assert visible.shape == hidden.shape
height, width, _ = visible.shape
changed = np.max(np.abs(visible - hidden), axis=2) >= 3
left = int(np.count_nonzero(changed[:int(height * .45), :int(width * .45)]))
right = int(np.count_nonzero(changed[:int(height * .45), int(width * .55):]))
assert left >= 20 and right >= 20, f'Air rain must be visible on both sides: left={left}, right={right}'

projection = json.loads((project / '.tmp' / 'air-rain-projection.json').read_text(encoding='utf-8'))
with Image.open(project.parent / 'Assets' / 'Images' / 'opening-street-road-mask.png') as image:
    mask = np.asarray(image.convert('L')) > 191
mask_height, mask_width = mask.shape
yy, xx = np.indices((height, width), dtype=float)
u = ((xx + .5 - projection['left']) / projection['scaleX'] - projection['offsetX']) / projection['drawWidth']
v = ((yy + .5 - projection['top']) / projection['scaleY'] - projection['offsetY']) / projection['drawHeight']
valid = (u >= 0) & (u < 1) & (v >= 0) & (v < 1)
source_x = np.clip((u * mask_width).astype(int), 0, mask_width - 1)
source_y = np.clip((v * mask_height).astype(int), 0, mask_height - 1)
road = valid & mask[source_y, source_x]
leaks = int(np.count_nonzero(changed & road))
allowed = max(5, int(np.count_nonzero(road) * .0001))
assert leaks <= allowed, f'Air rain must stop before asphalt: {leaks} changed road pixels (allowed {allowed})'
print(f'Passed: visible air-rain pixels left={left}, right={right}; changed asphalt pixels={leaks}. Full-screen curtain and ground impacts stay separate.')
