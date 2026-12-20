from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[2]
source = root / 'Assets' / 'Images' / 'opening-street-daylight.png'
target = root / 'Project' / 'assets' / 'opening-street-daylight.webp'
with Image.open(source) as image:
    image = image.convert('RGB')
    image.save(target, 'WEBP', quality=90, method=6)
    print(f'Opening artwork: {image.width}x{image.height}; {target.stat().st_size:,} bytes')
