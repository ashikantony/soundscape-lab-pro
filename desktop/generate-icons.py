"""Render the Soundscape Lab wave mark. Requires Pillow."""
from pathlib import Path
import math
from PIL import Image, ImageDraw

root=Path(__file__).resolve().parents[1]
size=1024
base=Image.new("RGB",(size,size))
pixels=base.load()
for y in range(size):
    for x in range(size):
        t=(x*.7+y*.3)/size
        glow=max(0,1-math.hypot(x-730,y-220)/750)*.35
        pixels[x,y]=(int(19+12*t+14*glow),int(30+25*t+43*glow),int(58+25*t+58*glow))
draw=ImageDraw.Draw(base,"RGBA")
scale=size/64
def curve(points, steps=100):
    a,b,c,d=points
    return [(scale*((1-t)**3*a[0]+3*(1-t)**2*t*b[0]+3*(1-t)*t*t*c[0]+t**3*d[0]),
             scale*((1-t)**3*a[1]+3*(1-t)**2*t*b[1]+3*(1-t)*t*t*c[1]+t**3*d[1]))
            for t in (i/steps for i in range(steps+1))]
def mark(offset):
    first=curve([(12,35+offset),(22,35+offset),(22,16+offset),(32,23+offset)])
    second=curve([(32,23+offset),(42,30+offset),(41,48+offset),(52,29+offset)])
    return first+second[1:]
def stroke_mask(width):
    result=Image.new("L",(size,size))
    pen=ImageDraw.Draw(result)
    radius=width/2
    for offset in (-6,0,6):
        pts=mark(offset)
        for x,y in pts:
            pen.ellipse((x-radius,y-radius,x+radius,y+radius),fill=255)
    return result

halo=stroke_mask(5.5*scale).point(lambda p: round(p*.18))
base.paste((74,201,220),(0,0,size,size),halo)
gradient=Image.new("RGB",(size,1))
for x in range(size):
    t=max(0,min(1,(x/scale-12)/40))
    gradient.putpixel((x,0),(int(158-63*t),int(145+97*t),int(255-53*t)))
base.paste(gradient.resize((size,size)),(0,0),stroke_mask(2.7*scale))
mask=Image.new("L",(size,size))
ImageDraw.Draw(mask).rounded_rectangle((0,0,size-1,size-1),radius=int(size*17/64),fill=255)
rounded=base.convert("RGBA");rounded.putalpha(mask)
for n in (192,512):
    rounded.resize((n,n),Image.Resampling.LANCZOS).save(root/"web"/f"icon-{n}.png")
base.resize((512,512),Image.Resampling.LANCZOS).convert("RGBA").save(root/"store-listing/store-icon-512.png")

