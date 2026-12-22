#!/bin/bash
# usage: joewo_hq.sh SEG_START "hook1" "hook2" out.mp4
set -e
G="$HOME/Desktop/hypecuts"; SRC="$G/исходники/joewo/hq2/seg_$1.mp4"; SS=$5; LEN=$6; F="$G/_work/fonts"; L="$G/_work/logo_anim"; O="$G/клипы/joewo"
T=$(mktemp -d); printf '%s' "$2" > $T/h1; printf '%s' "$3" > $T/h2
DUR=$LEN; FO=$(python3 -c "print($DUR-0.4)")
ffmpeg -v error -y -ss $SS -t $LEN -i "$SRC" -loop 1 -t "$DUR" -i "$L/h_crisp.png" -loop 1 -t "$DUR" -i "$L/h_glow.png" -filter_complex "
[0:v]fps=30,split=3[a][b][c];
[a]scale=-2:1920,crop=1080:1920,gblur=sigma=30,eq=brightness=-0.25[bg];
[b]crop=483:231:1437:354,scale=900:430:flags=lanczos,unsharp=5:5:0.8:5:5:0.0,pad=912:442:6:6:color=0xc8ff2e[cam];
[c]scale=1080:608:flags=lanczos,unsharp=3:3:0.5[gp];
[bg][cam]overlay=84:330[v1];[v1][gp]overlay=0:840,setsar=1,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/h1:fontsize=68:fontcolor=white:borderw=6:bordercolor=black:x=(w-tw)/2:y=110,
drawtext=fontfile=$F/InterDisplay-Black.otf:textfile=$T/h2:fontsize=68:fontcolor=0xc8ff2e:borderw=6:bordercolor=black:x=(w-tw)/2:y=195,
drawtext=fontfile=$F/InterDisplay-Black.otf:text='JoeWo  |  twitch.tv/joewo':fontsize=44:fontcolor=white:box=1:boxcolor=0x9146FF:boxborderw=16:x=(w-tw)/2:y=1530,
drawtext=fontfile=$F/InterDisplay-Bold.otf:text='@hypecutsgg':fontsize=34:fontcolor=white@0.8:x=(w-tw)/2:y=1640,
fade=t=out:st=$FO:d=0.4[vt];
[2:v]format=rgba,scale=120:120,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='alpha(X,Y)*(0.45+0.45*sin(2*PI*T/1.8))'[gl];
[1:v]format=rgba,scale=120:120[hl];
[vt][gl]overlay=900:850:shortest=1[v2];[v2][hl]overlay=900:850:shortest=1[out]" \
-map "[out]" -map 0:a -af "afade=t=out:st=$FO:d=0.4" -t $DUR -c:v libx264 -preset veryfast -crf 18 -pix_fmt yuv420p -c:a aac -b:a 192k -movflags +faststart "$O/$4"
rm -rf $T; echo "ok $4"
