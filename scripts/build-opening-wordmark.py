"""Build the game's sage/lime title as SVG outlines from ZCOOL QingKe HuangYou (OFL)."""
from pathlib import Path
from math import cos, sin, radians
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from xml.sax.saxutils import escape
from urllib.request import urlopen
from copy import deepcopy
import json
import xml.etree.ElementTree as ET

project = Path(__file__).resolve().parents[1]
font_path = project / '.tmp' / 'ZCOOLQingKeHuangYou-Regular.ttf'
if not font_path.exists():
    font_path.parent.mkdir(parents=True, exist_ok=True)
    with urlopen('https://raw.githubusercontent.com/google/fonts/main/ofl/zcoolqingkehuangyou/ZCOOLQingKeHuangYou-Regular.ttf', timeout=30) as response:
        font_path.write_bytes(response.read())
font = TTFont(font_path)
glyphs = font.getGlyphSet()
cmap = font.getBestCmap()
scale = 180 / font['head'].unitsPerEm
placements = [(20, 193), (193, 187), (366, 193), (539, 187)]
paths = []
for char, (x, y) in zip('昨日星河', placements):
    pen = SVGPathPen(glyphs)
    glyphs[cmap[ord(char)]].draw(pen)
    paths.append(f'<path transform="translate({x} {y}) skewX(-7) scale({scale:.8f} {-scale:.8f})" d="{escape(pen.getCommands())}"/>')
all_paths = ''.join(paths)
ticks = []
for index, degrees in enumerate(range(-160, 181, 20)):
    angle = radians(degrees)
    inner = .84 if index % 3 == 0 else .91
    x1, y1 = 194 + 94 * cos(angle) * inner, 86 + 84 * sin(angle) * inner
    x2, y2 = 194 + 94 * cos(angle), 86 + 84 * sin(angle)
    ticks.append(f'<path d="M{x1:.2f} {y1:.2f}L{x2:.2f} {y2:.2f}" stroke-width="{2.8 if index % 3 == 0 else 2}"/>')
stars = [(352,105,1.6),(373,82,2.4),(393,60,3),(413,47,1.8),(435,31,2.6),
         (459,20,1.5),(482,10,3.3),(507,5,1.8),(537,2,3.4),(564,2,1.6),
         (593,5,2.8),(619,10,1.7),(645,17,3),(670,25,1.5),(696,36,2.4),
         (716,45,1.6),(423,71,1.4),(470,42,1.7),(581,30,1.5),(658,42,1.6)]
star_dots = ''.join(f'<circle cx="{x}" cy="{y}" r="{radius}"/>' for x, y, radius in stars)
svg = '''<svg xmlns="http://www.w3.org/2000/svg" width="740" height="260" viewBox="0 -22 740 260" fill="none" role="img" aria-labelledby="title">
<title id="title">昨日星河</title>
<metadata>Lettering outlined from ZCOOL QingKe HuangYou. Copyright 2018 The ZCOOL QingKe HuangYou Project Authors. SIL Open Font License 1.1. https://github.com/googlefonts/zcool-qingke-huangyou. See ZCOOLQingKeHuangYou-OFL.txt.</metadata>
<defs>
  <linearGradient id="ivory" x1="280" y1="35" x2="300" y2="210" gradientUnits="userSpaceOnUse"><stop stop-color="#f9fbed"/><stop offset=".6" stop-color="#edf1df"/><stop offset="1" stop-color="#b6cbb6"/></linearGradient>
  <linearGradient id="lime" x1="520" y1="35" x2="540" y2="210" gradientUnits="userSpaceOnUse"><stop stop-color="#edffc6"/><stop offset=".55" stop-color="#dbf49c"/><stop offset="1" stop-color="#a1c684"/></linearGradient>
  <linearGradient id="track" x1="20" y1="210" x2="722" y2="210" gradientUnits="userSpaceOnUse"><stop stop-color="#a4c598" stop-opacity=".25"/><stop offset=".48" stop-color="#dbf49c"/><stop offset="1" stop-color="#9cbfa4" stop-opacity=".6"/></linearGradient>
  <linearGradient id="memory" x1="100" y1="86" x2="298" y2="70" gradientUnits="userSpaceOnUse"><stop stop-color="#b9dbbe" stop-opacity=".48"/><stop offset=".62" stop-color="#e4fac9" stop-opacity=".95"/><stop offset="1" stop-color="#c2e0bd" stop-opacity=".6"/></linearGradient>
  <linearGradient id="river" x1="330" y1="122" x2="730" y2="29" gradientUnits="userSpaceOnUse"><stop stop-color="#c1e3c5" stop-opacity=".35"/><stop offset=".38" stop-color="#efffda"/><stop offset=".75" stop-color="#dbf6c2" stop-opacity=".9"/><stop offset="1" stop-color="#a8d3b9" stop-opacity=".45"/></linearGradient>
  <filter id="accent-glow" x="-25%" y="-50%" width="150%" height="200%"><feDropShadow dx="0" dy="0" stdDeviation="1.4" flood-color="#d0edb5" flood-opacity=".55"/></filter>
</defs>
<!-- The dial and star stream extend above the lettering instead of hiding behind it. -->
<g id="memory-dial" stroke="url(#memory)" stroke-width="2.8" fill="none" stroke-linecap="round">
  <path d="M250 19A94 84 -8 1 0 281 134"/>
  <path d="M242 31A81 71 -8 1 0 267 130" stroke-width="1.4" opacity=".75"/>
''' + ''.join(ticks) + '''
  <path d="m194 86-28-19m28 19 36-11" stroke-width="2.2"/>
</g>
<g id="star-river" stroke="url(#river)" fill="none" stroke-linecap="round" filter="url(#accent-glow)">
  <path d="M330 125C425 7 598-25 730 39" stroke-width="3.2"/>
  <path d="M346 136C455 31 609-4 732 55" stroke-width="1.8"/>
  <path d="M362 145C470 59 621 20 727 73" stroke-width="1.2" stroke-dasharray="2 10"/>
</g>
<g id="river-stars" fill="#eaf9db" opacity=".95" filter="url(#accent-glow)">''' + star_dots + '''</g>
<g id="title-lettering">
<g transform="translate(-6 1)" fill="none" stroke="#bad6b3" stroke-width=".7" opacity=".13">''' + all_paths + '''</g>
<g transform="translate(2.5 4)" fill="#163c35" stroke="#93b19b" stroke-width=".45">''' + all_paths + '''</g>
<g fill="url(#ivory)">''' + ''.join(paths[:2]) + '''</g>
<g fill="url(#lime)">''' + ''.join(paths[2:]) + '''</g>
</g>
<!-- Exposed upper accents remain legible at the opening screen's displayed size. -->
<g id="memory-highlight" stroke="#e6f9cf" fill="none" stroke-linecap="round" filter="url(#accent-glow)">
  <path d="M111 46A94 84 -8 0 1 250 9" stroke-width="2.8"/>
  <path d="m239 2 15 5-10 13" stroke-width="3.2"/>
</g>
<g id="title-tracks">
<path d="M27 215H284L303 204H712" stroke="url(#track)" stroke-width="2.2" stroke-linecap="round"/>
<path d="M32 222H173M637 214H696" stroke="#a6c7aa" stroke-width="1.1" opacity=".8"/>
</g>
<g id="river-sparks" fill="#edffda" filter="url(#accent-glow)">
  <path d="m436 22 3 10 9 3-9 3-3 10-3-10-9-3 9-3Z"/>
  <path d="m538-9 2.8 9 8 2.5-8 2.5-2.8 9-2.8-9-8-2.5 8-2.5Z"/>
  <path d="m646 5 2.5 8 7 2.5-7 2.5-2.5 8-2.5-8-7-2.5 7-2.5Z"/>
</g>
<path id="track-end" d="m704 209 5-5 5 5-5 5Z" fill="#dbf49c"/>
<path id="title-slashes" d="m29 208 8-12m3 12 8-12" stroke="#b0d19d" stroke-width="2" opacity=".8"/>
</svg>'''
output = project / 'assets' / 'opening-wordmark.svg'
output.write_text(svg, encoding='utf-8')
ET.register_namespace('', 'http://www.w3.org/2000/svg')
root = ET.fromstring(svg)
base = deepcopy(root)
for child in list(base):
    local_name = child.tag.rsplit('}', 1)[-1]
    if local_name not in ('defs', 'title', 'metadata') and child.get('id') != 'title-lettering':
        base.remove(child)
base_path = project / 'assets' / 'opening-wordmark-base.svg'
base_path.write_text(ET.tostring(base, encoding='unicode'), encoding='utf-8')
accents = deepcopy(root)
for child in list(accents):
    if child.get('id') == 'title-lettering':
        accents.remove(child)
accents.set('aria-hidden', 'true')
accents.attrib.pop('aria-labelledby', None)
accents.set('role', 'presentation')
accent_markup = ET.tostring(accents, encoding='unicode')
(project / 'opening-logo-art.js').write_text('// Generated by scripts/build-opening-wordmark.py. The topbar uses the separate static SVG.\nexport const OPENING_LOGO_ACCENTS = ' + json.dumps(accent_markup, ensure_ascii=False) + ';\n', encoding='utf-8')
print(f'Outlined title: {output.stat().st_size:,} bytes; opening text base: {base_path.stat().st_size:,} bytes')
