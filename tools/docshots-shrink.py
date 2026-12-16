"""Shrink the docs screenshots: 1200 px wide, 256 colours. Usage: python docshots-shrink.py <in dir> <out dir>"""
import glob
import os
import sys

from PIL import Image

src, out = sys.argv[1], sys.argv[2]
for f in sorted(glob.glob(os.path.join(src, '*.png'))):
    im = Image.open(f).convert('RGB')
    im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
    im = im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
    name = os.path.join(out, os.path.basename(f))
    im.save(name, optimize=True)
    print(os.path.basename(f), im.size, os.path.getsize(name) // 1024, 'KB')
