#!/bin/bash
# usage: render_clip.sh START END "line1" "line2" out.mp4
set -e
W="$HOME/Desktop/hypecuts"
SRC="$W/исходники/MW4_S1_WARZONE_TRAILER_FULL_COD_Channel_ESRB_16x9_4K_REV01.mp4"
F="$W/_work/fonts"
OUTDIR="$W/клипы/warzone_s1"; mkdir -p "$OUTDIR"
T=$(mktemp -d); printf '%s' "$3" > $T/l1.txt; printf '%s' "$4" > $T/l2.txt; printf 'SEASON 1 OUT NOW' > $T/tag.txt
DUR=$(echo "$2 - $1" | bc)
FO=$(echo "$DUR - 0.4" | bc)
L="$W/_work/logo_anim"
ffmpeg -v error -y -ss "$1" -t "$DUR" -i "$SRC" -loop 1 -t "$DUR" -i "$L/h_crisp.png" -loop 1 -t "$DUR" -i "$L/h_glow.png" -loop 1 -t "$DUR" -i "$W/лого/warzone/COD_WZ_Stacked_WHT.png" -filter_complex "
[0:v]fps=30,split[a][b];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=30,eq=brightness=-0.22[bg];
[b]crop=ih*4/3:ih,scale=1080:810:flags=lanczos[fg];
[bg][fg]overlay=0:555[v];
[v]drawbox=x=60:y=300:w=960:h=200:color=black@0.55:t=fill,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/l1.txt:fontsize=70:fontcolor=white:x=(w-text_w)/2:y=322,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/l2.txt:fontsize=70:fontcolor=white:x=(w-text_w)/2:y=408,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/tag.txt:fontsize=54:fontcolor=0x0b0b0f:x=(w-text_w)/2:y=1440:box=1:boxcolor=0xc8ff2e:boxborderw=20,
drawtext=fontfile=$F/InterDisplay-Bold.otf:text='@hypecutsgg':fontsize=34:fontcolor=white@0.75:x=(w-text_w)/2:y=1600,
fade=t=out:st=$FO:d=0.4[vt];
[2:v]format=rgba,scale=170:170,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(0.45+0.45*sin(2*PI*T/1.8))'[gl];
[1:v]format=rgba,scale=170:170[hl];
[vt][gl]overlay=900:565:shortest=1[v2];[v2][hl]overlay=900:565:shortest=1[v3];[3:v]format=rgba,scale=380:-1[wz];[v3][wz]overlay=(W-w)/2:165:shortest=1[out];
[0:a]afade=t=in:st=0:d=0.05,afade=t=out:st=$FO:d=0.4[aout]" \
-map "[out]" -map "[aout]" -c:v libx264 -preset veryfast -crf 19 -pix_fmt yuv420p -profile:v high -c:a aac -b:a 192k -movflags +faststart "$OUTDIR/$5"
rm -rf $T
ls -la "$OUTDIR/$5"
