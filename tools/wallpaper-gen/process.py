import sys,glob,os,re
from PIL import Image,ImageFilter
import pathlib
HERE=pathlib.Path(__file__).resolve().parent
SRC=str(HERE/'out')
THEMES=HERE.parent.parent.parent/'ondara-themes'/'themes'   # the shared theme repo
RENAMED={'tmac2k':'neon'}
STY={1:'geometric',2:'pixel-art',3:'anime-landscape',4:'retro-poster',5:'painterly',6:'cinematic-scifi'}
W,H=3840,2160
for theme in sys.argv[1:]:
    files=sorted(glob.glob(f'{SRC}/{theme}-0[1-6].*'))
    for f in files:
        n=int(re.search(r'-0(\d)\.',f).group(1))
        im=Image.open(f).convert('RGB')
        w,h=im.size; r=W/H
        if w/h>r: nw=round(h*r); im=im.crop(((w-nw)//2,0,(w-nw)//2+nw,h))
        elif w/h<r: nh=round(w/r); im=im.crop((0,(h-nh)//2,w,(h-nh)//2+nh))
        im=im.resize((W,H),Image.LANCZOS).filter(ImageFilter.UnsharpMask(radius=2,percent=40,threshold=2))
        tid=RENAMED.get(theme,theme)
        out=f'{THEMES}/{tid}/backgrounds/{tid}-0{n}-{STY[n]}.jpg'
        im.save(out,quality=92,optimize=True,progressive=True)
        print(out,os.path.getsize(out)//1024,'KB')
