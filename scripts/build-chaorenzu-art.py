"""Export Chaorenzu portraits; the default portrait keeps transparent headroom for card cover crops."""
from pathlib import Path
import argparse
import json
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('--top-padding', type=int, default=192)
parser.add_argument('--awakened-top-padding', type=int, default=0)
args = parser.parse_args()
if args.top_padding < 0 or args.awakened_top_padding < 0:
    raise ValueError('Top padding must not be negative')
project = Path(__file__).resolve().parents[1]
masters = project.parent / 'Assets' / 'Images' / 'characters'
metadata = []
for stem, top_padding in [('chaorenzu', args.top_padding), ('chaorenzu_awakened', args.awakened_top_padding)]:
    with Image.open(masters / f'{stem}.png') as source:
        art = source.convert('RGBA')
    if top_padding:
        canvas = Image.new('RGBA', (art.width, art.height + top_padding), (0, 0, 0, 0))
        canvas.alpha_composite(art, (0, top_padding))
    else:
        canvas = art.copy()
    target = project / 'assets' / 'characters' / f'{stem}.webp'
    # Read the previous output before replacing it; source PNGs are unchanged.
    if target.exists():
        with Image.open(target) as previous:
            previous.load()
    if stem == 'chaorenzu_awakened':
        canvas.save(target, quality=95, method=6)
    else:
        canvas.save(target, quality=92, method=6)
    strong = canvas.getchannel('A').point(lambda value: 255 if value > 32 else 0).getbbox()
    metadata.append({'name': stem, 'size': list(canvas.size), 'topPadding': top_padding,
                     'strongBounds': list(strong) if strong else None})
    print(f'{stem}: {canvas.width}x{canvas.height}, transparent headroom={top_padding}px')
folder = project / '.tmp' / 'chaorenzu-art'
folder.mkdir(parents=True, exist_ok=True)
(folder / 'headroom.json').write_text(json.dumps(metadata, indent=2), encoding='utf-8')
