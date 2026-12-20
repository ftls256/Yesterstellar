"""Preserve true alpha or key a magenta portrait without green edge fringes."""
from pathlib import Path
import argparse
import numpy as np
from PIL import Image, ImageFilter, ImageOps


def recover(rgb, floor):
    key=np.array([255.,0.,255.],dtype=np.float32)
    raw=np.clip(1-(np.minimum(rgb[...,0],rgb[...,2])-rgb[...,1])/255.,0,1)
    coverage=np.clip((raw-floor)/(1-floor),0,1)
    # Unmix with physical coverage, never with the thresholded/rescaled matte.
    # Using the latter over-subtracts R/B and turns neutral edges green.
    safe=np.where(raw<.01,1,raw)[...,None]
    foreground=(rgb-(1-raw[...,None])*key)/safe
    foreground=np.clip(foreground,0,255)
    coverage=np.where(coverage<.04,0,coverage)
    foreground=np.where(coverage[...,None]>0,foreground,0)
    return foreground,coverage

parser=argparse.ArgumentParser()
parser.add_argument('input');parser.add_argument('output');parser.add_argument('--alpha-floor',type=float,default=.18)
args=parser.parse_args()
if not 0<=args.alpha_floor<1:raise ValueError('Invalid alpha floor')
# Regression check: a neutral antialiased edge must stay neutral after cleanup.
samples=np.array([100*np.ones(3)*a+np.array([255,0,255])*(1-a) for a in [.25,.5,.75,.95]],dtype=np.float32)[None,:,:]
neutral,_=recover(samples,args.alpha_floor)
assert np.ptp(neutral,axis=2).max()<1,'Matting introduces a false color fringe'
with Image.open(args.input) as image:
    input_alpha=np.asarray(image.convert('RGBA'),dtype=np.float32)[...,3]/255 if 'A' in image.getbands() or 'transparency' in image.info else None
    rgb=np.asarray(image.convert('RGB'),dtype=np.float32)
opaque_key=(np.minimum(rgb[...,0],rgb[...,2])-rgb[...,1])>150
if input_alpha is not None and float((opaque_key & (input_alpha>.98)).mean())<.02:
    foreground=rgb.copy();alpha=input_alpha.copy()
    foreground=np.where(alpha[...,None]>0,foreground,0)
    print('Preserving the source image real alpha channel.')
else:
    foreground,alpha=recover(rgb,args.alpha_floor)
    if input_alpha is not None:alpha*=input_alpha
a8=np.uint8(np.round(alpha*255))
near_clear=np.asarray(ImageOps.expand(Image.fromarray(a8),border=2,fill=0).filter(ImageFilter.MinFilter(5)).crop((2,2,a8.shape[1]+2,a8.shape[0]+2)))<32
rim=(alpha>0)&near_clear
# Keep interior glass colors; only neutralize chroma spill on the outer 2px rim.
green=foreground[...,1]-np.maximum(foreground[...,0],foreground[...,2])
bad_green=rim&(green>6)
foreground[...,1]=np.where(bad_green,np.maximum(foreground[...,0],foreground[...,2])+2,foreground[...,1])
pink=np.maximum(0,np.minimum(foreground[...,0],foreground[...,2])-foreground[...,1])
spill=np.where(rim,pink,0)
foreground[...,0]-=spill;foreground[...,2]-=spill
rgba=np.dstack([np.clip(foreground,0,255),alpha*255]).round().astype(np.uint8)
remaining=rim&(rgba[...,1].astype(int)-np.maximum(rgba[...,0],rgba[...,2]).astype(int)>6)
assert not np.any(remaining),'Green rim remains after despill'
target=Path(args.output);target.parent.mkdir(parents=True,exist_ok=True)
Image.fromarray(rgba,'RGBA').save(target)
print(f'Clean matte: neutral-edge check passed; corrected green rim pixels={int(bad_green.sum())}, remaining=0; {target}')
