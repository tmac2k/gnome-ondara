#!/bin/bash
# finish.sh THEME — report, contact sheet (sheet.jpg), and if all 6 arrived: upscale into backgrounds/ and archive raw PNGs
D="$(dirname "$(readlink -f "$0")")"; T=$1; cd "$D"
grep "theme=$T " out/_log.txt | tail -1 | cut -c1-400
python3 -c "
from PIL import Image;import glob
fs=sorted(glob.glob('out/$T-0*'));ims=[Image.open(f).convert('RGB').resize((320,180)) for f in fs]
c=Image.new('RGB',(320*3,180*2))
for i,im in enumerate(ims): c.paste(im,((i%3)*320,(i//3)*180))
c.save('sheet.jpg',quality=70);print('files',len(fs))"
n=$(ls out/$T-0[1-6].* 2>/dev/null | wc -l)
if [ "$n" = 6 ]; then python3 process.py $T | awk '{print $(NF-1)"KB"}' | tr '\n' ' '; mv out/$T-0* raw/; echo; echo PROCESSED; fi
