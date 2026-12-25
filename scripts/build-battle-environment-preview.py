from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont
import numpy as np

root=Path(__file__).resolve().parents[1]
folder=root/'.tmp'/'battle-environments'
ids=['normal-1','normal-2','elite-1','elite-2','elite-3','boss-1']
labels=['城郊巡游 · 午后街角','哨卡高压 · 雨后蓝调','重盾突破 · 玻璃回廊','咒术查封 · 暮色长廊','群虫召集 · 银杏中庭','星校督学 · 夜钟广场']
try:font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',24)
except OSError:font=ImageFont.load_default()
thumb_w=800;thumb_h=500;gutter=16;label_h=48
sheet=Image.new('RGB',(gutter+2*(thumb_w+gutter),gutter+3*(thumb_h+label_h+gutter)),(17,32,32))
draw=ImageDraw.Draw(sheet)
stats=[]
for index,(stage,label) in enumerate(zip(ids,labels)):
 with Image.open(folder/f'{stage}.png') as source:
  source=source.convert('RGB')
  # The scene's center area must contain visible geometry/material variation,
  # not a failed black canvas or a uniform fallback background.
  pixels=np.asarray(source,dtype=float)
  region=pixels[int(source.height*.18):int(source.height*.76),int(source.width*.16):int(source.width*.84)]
  brightness=region.mean(axis=2)
  deviation=float(brightness.std())
  edges=float(np.abs(np.diff(brightness,axis=0)).mean()+np.abs(np.diff(brightness,axis=1)).mean())
  assert deviation>12 and edges>2, f'{stage}: scene appears blank or lacks rendered geometry: std={deviation}, edges={edges}'
  stats.append({'stage':stage,'brightnessStd':deviation,'edgeVariation':edges})
  preview=source.resize((thumb_w,thumb_h),Image.Resampling.LANCZOS)
  x=gutter+(index%2)*(thumb_w+gutter);y=gutter+(index//2)*(thumb_h+label_h+gutter)
  draw.rounded_rectangle((x,y,x+thumb_w,y+label_h+thumb_h),radius=8,fill=(29,49,46))
  draw.text((x+15,y+8),label,font=font,fill=(223,239,202))
  sheet.paste(preview,(x,y+label_h))
sheet.save(folder/'overview.jpg',quality=92)
(folder/'pixel-checks.json').write_text(json.dumps(stats,indent=2),encoding='utf-8')
print('Passed: six scenes have visible model/material structure; exported labeled overview.')
